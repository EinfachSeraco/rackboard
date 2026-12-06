"""Netzwerk: einfache Erreichbarkeits-Checks per TCP-Verbindung mit Laufzeit.

NETWORK_CHECKS="Router=192.168.178.1:80,Proxmox=192.168.178.10:8006,Internet=1.1.1.1:53"
TCP statt Ping, damit der Container keine Sonderrechte braucht.
"""

import os
import socket
import time
from concurrent.futures import ThreadPoolExecutor

from i18n import num, t

from . import env_list

TTL = 15

CHECKS = []
for entry in env_list("NETWORK_CHECKS"):
    if "=" in entry and ":" in entry.split("=", 1)[1]:
        label, target = entry.split("=", 1)
        host, port = target.rsplit(":", 1)
        if port.isdigit():
            CHECKS.append((label.strip(), host.strip(), int(port)))


def configured():
    return bool(CHECKS)


def _check(item):
    label, host, port = item
    start = time.perf_counter()
    try:
        with socket.create_connection((host, port), timeout=2):
            ms = (time.perf_counter() - start) * 1000
        return {"label": label, "host": host, "port": port, "up": True, "ms": round(ms, 1)}
    except OSError as exc:
        return {"label": label, "host": host, "port": port, "up": False, "ms": None, "error": exc.__class__.__name__}


def fetch():
    with ThreadPoolExecutor(max_workers=min(len(CHECKS), 8)) as pool:
        return {"checks": list(pool.map(_check, CHECKS))}


def summarize(data):
    down = [c["label"] for c in data["checks"] if not c["up"]]
    if down:
        return {"state": "error", "text": t("network.down", names=", ".join(down[:3]))}
    slowest = max((c["ms"] for c in data["checks"]), default=0)
    return {"state": "ok", "text": t("network.ok", ms=num(slowest))}
