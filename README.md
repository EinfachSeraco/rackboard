# RackBoard

Touch-Dashboard für das Homelab-Rack. Zeigt Proxmox, TrueNAS, Pi-hole, Home Assistant, GitHub und Netzwerk-Checks auf eigenen Seiten. Mit einem Wisch geht es von Seite zu Seite. Die letzte Station ist die TrainStation.

Gestaltet für das GeeekPi-Display mit 1280 × 400 im DeskPi RackMate. Die Oberfläche passt sich aber auch an andere Bildschirme an, zum Beispiel 800 × 480 oder Full HD.

## Bedienung

- **Wischen** nach links oder rechts wechselt die Seite.
- **Haltestelle antippen** auf dem Linienplan unten springt direkt dorthin.
- **Kachel antippen** in der Übersicht öffnet die passende Seite.
- **Leerlauf:** Nach `IDLE_SECONDS` ohne Berührung springt die Anzeige zur Startseite zurück.
- **Am PC:** Pfeiltasten oder mit der Maus ziehen.

Alles ist nur zum Ansehen, RackBoard schaltet nichts. Die Zugangsdaten bleiben im Container, der Browser bekommt nur die fertigen Anzeigedaten.

## Installation

```bash
cp .env.example .env
nano .env                 # Adressen und Zugangsdaten eintragen
docker compose up -d --build
```

Danach erreichst du RackBoard unter `http://<host>:8080`.

Eine Seite erscheint nur, wenn ihre Zugangsdaten in der `.env` stehen. Du kannst also klein anfangen und Quellen nach und nach dazunehmen.

## Zugänge anlegen (alle nur lesend)

| Quelle | So legst du den Zugang an |
|---|---|
| **Proxmox** | Datacenter → Permissions → API Tokens → Add. Wenn „Privilege Separation“ aktiv ist, gibst du dem Token unter Permissions → Add → API Token Permission die Rolle **PVEAuditor** auf Pfad `/`. Token-ID im Format `benutzer@realm!name`, z. B. `root@pam!rackboard`. |
| **TrueNAS** | Benutzer oben rechts → API Keys → Add. RackBoard nutzt die WebSocket-API (`/api/current`), weil die REST-API seit 25.04 abgekündigt und in TrueNAS 26 entfernt ist. |
| **Pi-hole v6** | Settings → Web interface / API → App-Passwort erzeugen. Hat Pi-hole kein Passwort, bleibt `PIHOLE_PASSWORD` leer. |
| **Home Assistant** | Profil → Sicherheit → Langlebiges Zugriffstoken. Die Entitäten, die angezeigt werden sollen, kommen in `HA_ENTITIES`. |
| **GitHub** | Ohne Token siehst du deine öffentlichen Repos. Mit einem Fine-grained Token (Contents und Metadata nur lesen) erscheinen auch die privaten. |
| **Netzwerk** | `NETWORK_CHECKS=Name=Host:Port,...`. Geprüft wird per TCP-Verbindung mit Laufzeit, deshalb braucht der Container kein Ping-Recht. |

## TrainStation als letzte Station

`TRAINSTATION_URL` wird als eingebettete Seite angezeigt. Darüber liegt eine unsichtbare Schicht, damit du aus der TrainStation wieder herauswischen kannst. Antippen innerhalb der TrainStation geht deshalb nicht.

Mit `TRAINSTATION_KEEP_LOADED=false` (Standard) startet die TrainStation, sobald du in ihre Nähe wischst, und stoppt beim Wegwischen. So laufen die Ansagen nicht im Hintergrund. Mit `true` läuft sie dauerhaft weiter.

## Raspberry Pi als Anzeige

1. Raspberry Pi OS mit Desktop installieren und das Display per HDMI (Bild) und USB (Touch) anschließen.
   Falls das Bild nicht passt: In `/boot/firmware/cmdline.txt` am Zeilenende ` video=HDMI-A-1:1280x400@60` ergänzen.
2. RackBoard läuft entweder per Docker direkt auf dem Pi oder auf einem anderen Rechner im Netz.
3. Das Kiosk-Skript kopieren und beim Anmelden starten lassen (labwc, Standard ab Bookworm):

```bash
mkdir -p ~/.local/bin ~/.config/labwc
cp kiosk/start-kiosk.sh ~/.local/bin/ && chmod +x ~/.local/bin/start-kiosk.sh
echo "~/.local/bin/start-kiosk.sh http://localhost:8080 &" >> ~/.config/labwc/autostart
```

Zeigt der Pi bisher direkt die TrainStation an, ersetzt du diesen Autostart-Eintrag durch den obigen.

Das Skript startet Chromium im Vollbild und schaltet dabei zwei Dinge ab: das Zoomen mit zwei Fingern und das „Zurück“ beim Wischen am Rand.

## Aufbau

```
app/server.py          Flask: Seitenliste, Cache, API für die Oberfläche
app/sources/*.py       eine Datei je Datenquelle (fetch + summarize)
app/static/            Oberfläche (HTML, CSS, JavaScript, ohne externe Abhängigkeiten)
kiosk/start-kiosk.sh   Chromium-Kiosk für den Pi
```

Eine neue Seite fügst du so hinzu:

1. Neue Datei in `app/sources/` mit `TTL`, `configured()`, `fetch()` und `summarize()` anlegen.
2. Die Quelle in `server.py` unter `SOURCES` und `TITLES` eintragen.
3. In `app.js` unter `renderers` festlegen, wie die Seite aussieht.
