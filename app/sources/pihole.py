"""Pi-hole v6: Anfragen, Blockquote, Verlauf und meistgeblockte Domains.

Nutzt die v6-API mit einem App-Passwort (Settings → Web interface / API →
App password). Die Sitzung wird wiederverwendet, damit Pi-hole nicht bei
jedem Abruf eine neue Sitzung anlegt.
"""

import os
import threading
import time

import requests
import urllib3

from . import env_bool

TTL = 15

URL = os.getenv("PIHOLE_URL", "").rstrip("/")
PASSWORD = os.getenv("PIHOLE_PASSWORD", "")
VERIFY = env_bool("PIHOLE_VERIFY_SSL", False)

if not VERIFY:
    urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

_session = {"sid": None, "valid_until": 0}
_lock = threading.Lock()


def configured():
    return bool(URL)


def _login():
    response = requests.post(f"{URL}/api/auth", json={"password": PASSWORD}, verify=VERIFY, timeout=6)
    response.raise_for_status()
    session = response.json().get("session", {})
    if not session.get("valid"):
        raise RuntimeError("Pi-hole hat das Passwort abgelehnt")
    _session["sid"] = session.get("sid")
    _session["valid_until"] = time.time() + max(int(session.get("validity", 300)) - 30, 30)


def _get(path):
    with _lock:
        if PASSWORD and (not _session["sid"] or time.time() > _session["valid_until"]):
            _login()
        headers = {"X-FTL-SID": _session["sid"]} if _session["sid"] else {}
    response = requests.get(f"{URL}{path}", headers=headers, verify=VERIFY, timeout=6)
    if response.status_code == 401 and PASSWORD:
        with _lock:
            _login()
            headers = {"X-FTL-SID": _session["sid"]}
        response = requests.get(f"{URL}{path}", headers=headers, verify=VERIFY, timeout=6)
    response.raise_for_status()
    return response.json()


def fetch():
    summary = _get("/api/stats/summary")
    queries = summary.get("queries", {})
    data = {
        "total": queries.get("total", 0),
        "blocked": queries.get("blocked", 0),
        "percent": queries.get("percent_blocked", 0) or 0,
        "clients": (summary.get("clients") or {}).get("active", 0),
        "gravity": (summary.get("gravity") or {}).get("domains_being_blocked", 0),
        "blocking": "unknown",
        "top_blocked": [],
        "history": [],
    }
    try:
        data["blocking"] = _get("/api/dns/blocking").get("blocking", "unknown")
    except Exception:
        pass
    try:
        top = _get("/api/stats/top_domains?blocked=true&count=5").get("domains", [])
        data["top_blocked"] = [{"domain": d.get("domain"), "count": d.get("count", 0)} for d in top]
    except Exception:
        pass
    try:
        history = _get("/api/history").get("history", [])
        data["history"] = [{"t": h.get("timestamp"), "total": h.get("total", 0), "blocked": h.get("blocked", 0)} for h in history]
    except Exception:
        pass
    return data


def summarize(data):
    if data["blocking"] == "disabled":
        return {"state": "warn", "text": "Blocken ist AUS"}
    return {"state": "ok", "text": f"{data['total']:,} Anfragen".replace(",", ".") + f" · {data['percent']:.1f} % geblockt".replace(".", ",")}
