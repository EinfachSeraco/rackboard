"""Texte des Servers in Deutsch und Englisch (LANGUAGE=de|en).

Server texts in German and English (LANGUAGE=de|en).
"""

import os

LANG = "en" if os.getenv("LANGUAGE", "de").strip().lower().startswith("en") else "de"

TEXTS = {
    "de": {
        "page.overview": "Übersicht",
        "page.network": "Netzwerk",
        "err.no_connection": "Keine Verbindung",
        "err.not_configured": "Quelle nicht eingerichtet",
        "err.denied": "Zugang abgelehnt (HTTP {code}) – Token oder Rechte prüfen",
        "err.http": "Dienst antwortet mit HTTP {code}",
        "err.timeout": "Zeitüberschreitung – Dienst antwortet nicht",
        "err.unreachable": "Nicht erreichbar – Adresse und Port prüfen",
        "err.pihole_password": "Pi-hole hat das Passwort abgelehnt",
        "err.truenas_login": "Anmeldung mit API-Key abgelehnt",
        "err.no_answer": "keine Antwort",
        "proxmox.node_offline": "Knoten offline",
        "proxmox.summary": "{running}/{total} laufen · CPU {cpu} %",
        "truenas.unhealthy": "Pool nicht gesund",
        "truenas.pools": "{count} Pool|{count} Pools",
        "truenas.used": " · {pct} % belegt",
        "truenas.warnings": " · {count} Warnung| · {count} Warnungen",
        "pihole.off": "Blocken ist AUS",
        "pihole.summary": "{total} Anfragen · {pct} % geblockt",
        "ha.unavailable": "{count} nicht erreichbar",
        "ha.values": "{count} Werte",
        "ha.not_found": "nicht gefunden",
        "github.none": "Keine Repos",
        "github.latest": "Zuletzt: {name}",
        "network.down": "Weg: {names}",
        "network.ok": "Alles erreichbar · max {ms} ms",
    },
    "en": {
        "page.overview": "Overview",
        "page.network": "Network",
        "err.no_connection": "No connection",
        "err.not_configured": "Source not configured",
        "err.denied": "Access denied (HTTP {code}) – check token or permissions",
        "err.http": "Service answered with HTTP {code}",
        "err.timeout": "Timeout – service does not respond",
        "err.unreachable": "Unreachable – check address and port",
        "err.pihole_password": "Pi-hole rejected the password",
        "err.truenas_login": "Login with API key rejected",
        "err.no_answer": "no answer",
        "proxmox.node_offline": "Node offline",
        "proxmox.summary": "{running}/{total} running · CPU {cpu} %",
        "truenas.unhealthy": "Pool not healthy",
        "truenas.pools": "{count} pool|{count} pools",
        "truenas.used": " · {pct} % used",
        "truenas.warnings": " · {count} warning| · {count} warnings",
        "pihole.off": "Blocking is OFF",
        "pihole.summary": "{total} queries · {pct} % blocked",
        "ha.unavailable": "{count} unavailable",
        "ha.values": "{count} values",
        "ha.not_found": "not found",
        "github.none": "No repos",
        "github.latest": "Latest: {name}",
        "network.down": "Down: {names}",
        "network.ok": "All reachable · max {ms} ms",
    },
}


def t(key, count=None, **values):
    """Text holen; 'einzahl|mehrzahl' wird über count ausgewählt."""
    text = TEXTS[LANG].get(key) or TEXTS["de"].get(key, key)
    if "|" in text:
        singular, plural = text.split("|", 1)
        text = singular if count == 1 else plural
    return text.format(count=count, **values)


def num(value, decimals=0):
    """Zahl im Format der Sprache: de 1.234,5 · en 1,234.5"""
    formatted = f"{value:,.{decimals}f}"
    if LANG == "de":
        formatted = formatted.replace(",", "\x00").replace(".", ",").replace("\x00", ".")
    return formatted
