"""Datenquellen für RackBoard.

Jede Quelle stellt bereit:
  TTL           – Sekunden, die ein Ergebnis im Cache bleibt
  configured()  – True, wenn alle nötigen Umgebungsvariablen gesetzt sind
  fetch()       – holt die Daten (wirft bei Fehlern eine Exception)
  summarize(d)  – {"state": "ok|warn|error", "text": "..."} für die Übersicht
"""

import os


def env_bool(name, default=False):
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in ("1", "true", "yes", "on")


def env_list(name, default=""):
    return [item.strip() for item in os.getenv(name, default).split(",") if item.strip()]


def human_bytes(value):
    value = float(value or 0)
    for unit in ("B", "KB", "MB", "GB", "TB", "PB"):
        if value < 1024 or unit == "PB":
            return f"{value:.0f} {unit}" if unit in ("B", "KB") else f"{value:.1f} {unit}"
        value /= 1024
    return f"{value:.1f} PB"
