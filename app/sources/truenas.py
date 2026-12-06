"""TrueNAS: System, Pools und Warnungen über die JSON-RPC-WebSocket-API.

Die alte REST-API ist seit 25.04 abgekündigt und in TrueNAS 26 entfernt,
deshalb wird hier der WebSocket unter /api/current genutzt.
Benötigt einen API-Key (am besten eines Benutzers mit nur lesenden Rechten).
"""

import json
import os
import ssl
from datetime import datetime, timezone

from . import env_bool

TTL = 30

URL = os.getenv("TRUENAS_URL", "").rstrip("/")
API_KEY = os.getenv("TRUENAS_API_KEY", "")
USERNAME = os.getenv("TRUENAS_USER", "truenas_admin")
VERIFY = env_bool("TRUENAS_VERIFY_SSL", False)


def configured():
    return bool(URL and API_KEY)


class _Client:
    def __init__(self):
        import websocket  # websocket-client

        ws_url = URL.replace("https://", "wss://", 1).replace("http://", "ws://", 1) + "/api/current"
        sslopt = {} if VERIFY else {"cert_reqs": ssl.CERT_NONE, "check_hostname": False}
        self.ws = websocket.create_connection(ws_url, timeout=8, sslopt=sslopt)
        self.next_id = 0

    def call(self, method, params=None):
        self.next_id += 1
        call_id = self.next_id
        self.ws.send(json.dumps({"jsonrpc": "2.0", "id": call_id, "method": method, "params": params or []}))
        for _ in range(200):  # Benachrichtigungen ohne passende id überspringen
            message = json.loads(self.ws.recv())
            if message.get("id") != call_id:
                continue
            if "error" in message:
                error = message["error"]
                detail = (error.get("data") or {}).get("reason") or error.get("message")
                raise RuntimeError(f"{method}: {detail}")
            return message.get("result")
        raise RuntimeError(f"{method}: keine Antwort")

    def login(self):
        try:
            if self.call("auth.login_with_api_key", [API_KEY]):
                return
        except RuntimeError:
            pass
        result = self.call("auth.login_ex", [{"mechanism": "API_KEY_PLAIN", "username": USERNAME, "api_key": API_KEY}])
        if not result or result.get("response_type") != "SUCCESS":
            raise RuntimeError("Anmeldung mit API-Key abgelehnt")

    def close(self):
        try:
            self.ws.close()
        except Exception:
            pass


def _date(value):
    if isinstance(value, dict) and "$date" in value:
        return datetime.fromtimestamp(value["$date"] / 1000, tz=timezone.utc).isoformat()
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(value, tz=timezone.utc).isoformat()
    return value if isinstance(value, str) else None


def fetch():
    client = _Client()
    try:
        client.login()
        info = client.call("system.info") or {}
        pools_raw = client.call("pool.query") or []
        try:
            alerts_raw = client.call("alert.list") or []
        except RuntimeError:
            alerts_raw = []
    finally:
        client.close()

    pools = []
    for pool in pools_raw:
        scan = pool.get("scan") or {}
        size = pool.get("size") or 0
        allocated = pool.get("allocated") or 0
        pools.append(
            {
                "name": pool.get("name"),
                "status": pool.get("status", "UNKNOWN"),
                "healthy": bool(pool.get("healthy")),
                "size": size,
                "allocated": allocated,
                "free": pool.get("free") or max(size - allocated, 0),
                "scan_function": scan.get("function"),
                "scan_state": scan.get("state"),
                "scan_end": _date(scan.get("end_time")),
                "scan_errors": scan.get("errors", 0),
            }
        )

    alerts = [
        {"level": a.get("level", "INFO"), "text": (a.get("formatted") or a.get("klass") or "")[:140]}
        for a in alerts_raw
        if not a.get("dismissed")
    ]

    return {
        "hostname": info.get("hostname"),
        "version": info.get("version"),
        "uptime": info.get("uptime_seconds", 0),
        "loadavg": info.get("loadavg") or [],
        "physmem": info.get("physmem", 0),
        "pools": pools,
        "alerts": alerts,
    }


def summarize(data):
    pools = data["pools"]
    if any(not p["healthy"] or p["status"] != "ONLINE" for p in pools):
        return {"state": "error", "text": "Pool nicht gesund"}
    serious = [a for a in data["alerts"] if a["level"] in ("WARNING", "ERROR", "CRITICAL", "ALERT", "EMERGENCY")]
    full = any(p["size"] and p["allocated"] / p["size"] > 0.85 for p in pools)
    state = "warn" if serious or full else "ok"
    usage = ""
    if pools:
        total = sum(p["size"] for p in pools)
        used = sum(p["allocated"] for p in pools)
        usage = f" · {used / total * 100:.0f} % belegt" if total else ""
    text = f"{len(pools)} Pool{'s' if len(pools) != 1 else ''}{usage}"
    if serious:
        text += f" · {len(serious)} Warnung{'en' if len(serious) != 1 else ''}"
    return {"state": state, "text": text}
