"""RackBoard – Touch-Dashboard für das Homelab-Rack.

Holt Daten von Proxmox, TrueNAS, Pi-hole, Home Assistant, GitHub und
einfachen Netzwerk-Checks, hält sie kurz im Cache und liefert sie an die
Wisch-Oberfläche aus. Zugangsdaten bleiben im Container, der Browser
bekommt nur die Anzeigedaten.
"""

import logging
import os
import threading
import time

import requests
from flask import Flask, jsonify, send_from_directory

from sources import github, homeassistant, network, pihole, proxmox, truenas

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("rackboard")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
app = Flask(__name__, static_folder=None)

SOURCES = {
    "proxmox": proxmox,
    "truenas": truenas,
    "pihole": pihole,
    "homeassistant": homeassistant,
    "github": github,
    "network": network,
}

TITLES = {
    "overview": "Übersicht",
    "proxmox": "Proxmox",
    "truenas": "TrueNAS",
    "pihole": "Pi-hole",
    "homeassistant": "Home Assistant",
    "github": "GitHub",
    "network": "Netzwerk",
    "trainstation": "TrainStation",
}

DEFAULT_PAGES = "overview,proxmox,truenas,pihole,homeassistant,github,network,trainstation"

_cache = {}
_locks = {name: threading.Lock() for name in SOURCES}


def _env_int(name, default):
    try:
        return int(os.getenv(name, default))
    except ValueError:
        return default


def enabled_pages():
    wanted = [p.strip().lower() for p in os.getenv("PAGES", DEFAULT_PAGES).split(",") if p.strip()]
    pages = []
    for page in wanted:
        if page == "overview":
            pages.append(page)
        elif page == "trainstation":
            if os.getenv("TRAINSTATION_URL"):
                pages.append(page)
        elif page in SOURCES and SOURCES[page].configured():
            pages.append(page)
        elif page not in TITLES:
            log.warning("Unbekannte Seite in PAGES ignoriert: %s", page)
    return pages


def _friendly_error(exc):
    """Kurze, verständliche Fehlermeldung für die Anzeige."""
    if isinstance(exc, requests.HTTPError) and exc.response is not None:
        code = exc.response.status_code
        if code in (401, 403):
            return f"Zugang abgelehnt (HTTP {code}) – Token oder Rechte prüfen"
        return f"Dienst antwortet mit HTTP {code}"
    if isinstance(exc, requests.Timeout):
        return "Zeitüberschreitung – Dienst antwortet nicht"
    if isinstance(exc, requests.ConnectionError):
        return "Nicht erreichbar – Adresse und Port prüfen"
    text = str(exc).splitlines()[0] if str(exc) else exc.__class__.__name__
    return text[:160]


def get_source(name):
    """Liefert die Daten einer Quelle, höchstens alle TTL Sekunden neu geholt."""
    module = SOURCES[name]
    entry = _cache.get(name)
    if entry and time.time() - entry["fetched"] < module.TTL:
        return entry
    with _locks[name]:
        entry = _cache.get(name)
        if entry and time.time() - entry["fetched"] < module.TTL:
            return entry
        try:
            data = module.fetch()
            entry = {"ok": True, "data": data, "summary": module.summarize(data)}
        except Exception as exc:  # Anzeige soll weiterlaufen, auch wenn eine Quelle hängt
            log.warning("Quelle %s fehlgeschlagen: %s", name, exc)
            message = _friendly_error(exc)
            entry = {"ok": False, "error": message, "summary": {"state": "error", "text": "Keine Verbindung"}}
        entry["fetched"] = time.time()
        _cache[name] = entry
        return entry


@app.get("/")
def index():
    return send_from_directory(os.path.join(BASE_DIR, "static"), "index.html")


@app.get("/static/<path:filename>")
def static_files(filename):
    return send_from_directory(os.path.join(BASE_DIR, "static"), filename)


@app.get("/healthz")
def healthz():
    return {"ok": True}


@app.get("/api/config")
def api_config():
    pages = enabled_pages()
    start = os.getenv("START_PAGE", "overview").strip().lower()
    if start not in pages:
        start = pages[0] if pages else "overview"
    return jsonify(
        {
            "title": os.getenv("BOARD_TITLE", "RackBoard"),
            "pages": [{"id": p, "title": TITLES[p], "code": f"RB{i + 1:02d}"} for i, p in enumerate(pages)],
            "start": start,
            "idle_seconds": _env_int("IDLE_SECONDS", 90),
            "refresh_seconds": _env_int("REFRESH_SECONDS", 15),
            "trainstation_url": os.getenv("TRAINSTATION_URL", ""),
            "trainstation_keep_loaded": os.getenv("TRAINSTATION_KEEP_LOADED", "false").lower() in ("1", "true", "yes"),
        }
    )


@app.get("/api/source/<name>")
def api_source(name):
    if name not in SOURCES or not SOURCES[name].configured():
        return jsonify({"ok": False, "error": "Quelle nicht eingerichtet"}), 404
    return jsonify(get_source(name))


@app.get("/api/overview")
def api_overview():
    tiles = []
    for page in enabled_pages():
        if page in SOURCES:
            entry = get_source(page)
            tiles.append({"id": page, "title": TITLES[page], **entry["summary"]})
    return jsonify({"ok": True, "tiles": tiles})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=_env_int("PORT", 8080), debug=False)
