"""Proxmox VE: Knoten, VMs, Container und Speicher über /cluster/resources.

Benötigt ein API-Token mit der Rolle PVEAuditor (nur lesen).
"""

import os

import requests
import urllib3

from i18n import num, t

from . import env_bool

TTL = 10

URL = os.getenv("PROXMOX_URL", "").rstrip("/")
TOKEN_ID = os.getenv("PROXMOX_TOKEN_ID", "")
TOKEN_SECRET = os.getenv("PROXMOX_TOKEN_SECRET", "")
VERIFY = env_bool("PROXMOX_VERIFY_SSL", False)

if not VERIFY:
    urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)


def configured():
    return bool(URL and TOKEN_ID and TOKEN_SECRET)


def fetch():
    response = requests.get(
        f"{URL}/api2/json/cluster/resources",
        headers={"Authorization": f"PVEAPIToken={TOKEN_ID}={TOKEN_SECRET}"},
        verify=VERIFY,
        timeout=6,
    )
    response.raise_for_status()
    items = response.json().get("data", [])

    nodes, guests, storage = [], [], []
    for item in items:
        kind = item.get("type")
        if kind == "node":
            nodes.append(
                {
                    "name": item.get("node"),
                    "status": item.get("status", "unknown"),
                    "cpu": item.get("cpu", 0) or 0,
                    "maxcpu": item.get("maxcpu", 0),
                    "mem": item.get("mem", 0),
                    "maxmem": item.get("maxmem", 0),
                    "disk": item.get("disk", 0),
                    "maxdisk": item.get("maxdisk", 0),
                    "uptime": item.get("uptime", 0),
                }
            )
        elif kind in ("qemu", "lxc") and not item.get("template"):
            guests.append(
                {
                    "vmid": item.get("vmid"),
                    "name": item.get("name") or f"{kind} {item.get('vmid')}",
                    "kind": "VM" if kind == "qemu" else "CT",
                    "status": item.get("status", "unknown"),
                    "cpu": item.get("cpu", 0) or 0,
                    "mem": item.get("mem", 0),
                    "maxmem": item.get("maxmem", 0),
                    "uptime": item.get("uptime", 0),
                }
            )
        elif kind == "storage" and item.get("maxdisk"):
            storage.append(
                {
                    "name": item.get("storage"),
                    "node": item.get("node"),
                    "status": item.get("status", "unknown"),
                    "disk": item.get("disk", 0),
                    "maxdisk": item.get("maxdisk", 0),
                }
            )

    guests.sort(key=lambda g: (g["status"] != "running", g["vmid"] or 0))
    storage.sort(key=lambda s: s["name"] or "")
    return {"nodes": nodes, "guests": guests, "storage": storage}


def summarize(data):
    nodes = data["nodes"]
    running = sum(1 for g in data["guests"] if g["status"] == "running")
    total = len(data["guests"])
    if not nodes or any(n["status"] != "online" for n in nodes):
        return {"state": "error", "text": t("proxmox.node_offline")}
    cpu = max(n["cpu"] for n in nodes)
    mem = max((n["mem"] / n["maxmem"]) if n["maxmem"] else 0 for n in nodes)
    full = any(s["maxdisk"] and s["disk"] / s["maxdisk"] > 0.9 for s in data["storage"])
    state = "warn" if cpu > 0.9 or mem > 0.9 or full else "ok"
    return {"state": state, "text": t("proxmox.summary", running=running, total=total, cpu=num(cpu * 100))}
