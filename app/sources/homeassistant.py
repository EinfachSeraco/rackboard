"""Home Assistant: ausgewählte Entitäten über die REST-API anzeigen (nur lesen)."""

import os

import requests
import urllib3

from i18n import t

from . import env_bool, env_list

TTL = 10

URL = os.getenv("HA_URL", "").rstrip("/")
TOKEN = os.getenv("HA_TOKEN", "")
ENTITIES = env_list("HA_ENTITIES")
VERIFY = env_bool("HA_VERIFY_SSL", True)

if not VERIFY:
    urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)


def configured():
    return bool(URL and TOKEN and ENTITIES)


def fetch():
    session = requests.Session()
    session.headers["Authorization"] = f"Bearer {TOKEN}"
    items = []
    for entity_id in ENTITIES:
        response = session.get(f"{URL}/api/states/{entity_id}", verify=VERIFY, timeout=5)
        if response.status_code == 404:
            items.append({"entity_id": entity_id, "name": entity_id, "state": "not_found", "unit": "", "domain": entity_id.split(".")[0]})
            continue
        response.raise_for_status()
        state = response.json()
        attributes = state.get("attributes", {})
        items.append(
            {
                "entity_id": entity_id,
                "name": attributes.get("friendly_name", entity_id),
                "state": state.get("state"),
                "unit": attributes.get("unit_of_measurement", ""),
                "domain": entity_id.split(".")[0],
                "device_class": attributes.get("device_class"),
            }
        )
    return {"entities": items}


def summarize(data):
    items = data["entities"]
    missing = [i for i in items if i["state"] in ("unavailable", "not_found")]
    if missing:
        return {"state": "warn", "text": t("ha.unavailable", count=len(missing))}
    return {"state": "ok", "text": t("ha.values", count=len(items))}
