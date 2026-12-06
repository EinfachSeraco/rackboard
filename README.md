# RackBoard

**[English](#english) · [Deutsch](#deutsch)**

---

## English

A touch dashboard for the homelab rack. It shows Proxmox, TrueNAS, Pi-hole, Home Assistant, GitHub and network checks on separate pages. Swipe to move from page to page. The last stop is the TrainStation.

Designed for the 1280 × 400 GeeekPi display in the DeskPi RackMate. The interface also adapts to other screens, for example 800 × 480 or Full HD.

### Usage

- **Swipe** left or right to change pages.
- **Tap a stop** on the line map at the bottom to jump straight to it.
- **Tap a tile** on the overview to open its page.
- **Idle:** after `IDLE_SECONDS` without a touch, the display returns to the start page.
- **On a PC:** use the arrow keys or drag with the mouse.

The display language is set with `LANGUAGE=de` or `LANGUAGE=en` in `.env`.

Everything is view-only: RackBoard never switches anything. Credentials stay inside the container, and the browser only receives the finished display data.

### Installation

```bash
git clone https://github.com/EinfachSeraco/rackboard.git
cd rackboard
cp .env.example .env
nano .env                 # enter addresses and credentials
docker compose up -d --build
```

RackBoard is then available at `http://<host>:8080`.

A page only appears once its credentials are set in `.env`, so you can start small and add sources one at a time.

To update: `git pull && docker compose up -d --build`

### Setting up access (all read-only)

| Source | How to create access |
|---|---|
| **Proxmox** | Datacenter → Permissions → API Tokens → Add. If "Privilege Separation" is enabled, give the token the **PVEAuditor** role on path `/` under Permissions → Add → API Token Permission. Token ID format: `user@realm!name`, e.g. `root@pam!rackboard`. |
| **TrueNAS** | User menu (top right) → API Keys → Add. RackBoard uses the WebSocket API (`/api/current`), because the REST API has been deprecated since 25.04 and is removed in TrueNAS 26. |
| **Pi-hole v6** | Settings → Web interface / API → create an app password. If Pi-hole has no password, leave `PIHOLE_PASSWORD` empty. |
| **Home Assistant** | Profile → Security → Long-lived access token. List the entities to display in `HA_ENTITIES`. |
| **GitHub** | Without a token you see your public repos. With a fine-grained token (Contents and Metadata, read-only) private repos appear too. |
| **Network** | `NETWORK_CHECKS=Name=Host:Port,...`. Checks use a TCP connection with timing, so the container needs no ping privileges. |

### TrainStation as the last stop

`TRAINSTATION_URL` is shown as an embedded page. An invisible layer sits on top so you can swipe back out of it. Because of that, taps inside the TrainStation don't reach it.

With `TRAINSTATION_KEEP_LOADED=false` (default) the TrainStation starts when you swipe near it and stops when you swipe away, so its announcements don't play in the background. With `true` it keeps running.

### Raspberry Pi as the display

The Pi only needs to show a web page. RackBoard itself can run on any Docker host on your network, or on the Pi itself.

1. Install Raspberry Pi OS with desktop. Connect the display via HDMI (picture) and USB (touch).
   If the picture doesn't fit, add ` video=HDMI-A-1:1280x400@60` to the end of the line in `/boot/firmware/cmdline.txt`.
2. Install the kiosk script and start it at login (labwc, the default since Bookworm). Replace the address with your RackBoard host, or use `http://localhost:8080` if RackBoard runs on the Pi:

```bash
mkdir -p ~/.local/bin ~/.config/labwc
curl -o ~/.local/bin/start-kiosk.sh https://raw.githubusercontent.com/EinfachSeraco/rackboard/main/kiosk/start-kiosk.sh
chmod +x ~/.local/bin/start-kiosk.sh
echo "~/.local/bin/start-kiosk.sh http://192.168.178.83:8080 &" >> ~/.config/labwc/autostart
```

3. Reboot the Pi. It boots straight into RackBoard in full screen.

If the Pi currently shows the TrainStation directly, replace that autostart entry with the one above.

The script starts Chromium in kiosk mode and disables two things: pinch-to-zoom and the "back" navigation when swiping from the edge.

### Project structure

```
app/server.py          Flask: page list, cache, API for the interface
app/i18n.py            server texts in German and English
app/sources/*.py       one file per data source (fetch + summarize)
app/static/            interface (HTML, CSS, JavaScript, no external dependencies)
kiosk/start-kiosk.sh   Chromium kiosk for the Pi
```

To add a new page:

1. Create a file in `app/sources/` with `TTL`, `configured()`, `fetch()` and `summarize()`.
2. Register the source in `server.py` under `SOURCES` and `TITLES`.
3. Define how the page looks in `app.js` under `renderers`, and add its texts to `I18N` (and to `i18n.py`).

---

## Deutsch

Touch-Dashboard für das Homelab-Rack. Zeigt Proxmox, TrueNAS, Pi-hole, Home Assistant, GitHub und Netzwerk-Checks auf eigenen Seiten. Mit einem Wisch geht es von Seite zu Seite. Die letzte Station ist die TrainStation.

Gestaltet für das GeeekPi-Display mit 1280 × 400 im DeskPi RackMate. Die Oberfläche passt sich aber auch an andere Bildschirme an, zum Beispiel 800 × 480 oder Full HD.

### Bedienung

- **Wischen** nach links oder rechts wechselt die Seite.
- **Haltestelle antippen** auf dem Linienplan unten springt direkt dorthin.
- **Kachel antippen** in der Übersicht öffnet die passende Seite.
- **Leerlauf:** Nach `IDLE_SECONDS` ohne Berührung springt die Anzeige zur Startseite zurück.
- **Am PC:** Pfeiltasten oder mit der Maus ziehen.

Die Sprache der Anzeige stellst du in der `.env` mit `LANGUAGE=de` oder `LANGUAGE=en` ein.

Alles ist nur zum Ansehen, RackBoard schaltet nichts. Die Zugangsdaten bleiben im Container, der Browser bekommt nur die fertigen Anzeigedaten.

### Installation

```bash
git clone https://github.com/EinfachSeraco/rackboard.git
cd rackboard
cp .env.example .env
nano .env                 # Adressen und Zugangsdaten eintragen
docker compose up -d --build
```

Danach erreichst du RackBoard unter `http://<host>:8080`.

Eine Seite erscheint nur, wenn ihre Zugangsdaten in der `.env` stehen. Du kannst also klein anfangen und Quellen nach und nach dazunehmen.

Aktualisieren: `git pull && docker compose up -d --build`

### Zugänge anlegen (alle nur lesend)

| Quelle | So legst du den Zugang an |
|---|---|
| **Proxmox** | Datacenter → Permissions → API Tokens → Add. Wenn „Privilege Separation“ aktiv ist, gibst du dem Token unter Permissions → Add → API Token Permission die Rolle **PVEAuditor** auf Pfad `/`. Token-ID im Format `benutzer@realm!name`, z. B. `root@pam!rackboard`. |
| **TrueNAS** | Benutzer oben rechts → API Keys → Add. RackBoard nutzt die WebSocket-API (`/api/current`), weil die REST-API seit 25.04 abgekündigt und in TrueNAS 26 entfernt ist. |
| **Pi-hole v6** | Settings → Web interface / API → App-Passwort erzeugen. Hat Pi-hole kein Passwort, bleibt `PIHOLE_PASSWORD` leer. |
| **Home Assistant** | Profil → Sicherheit → Langlebiges Zugriffstoken. Die Entitäten, die angezeigt werden sollen, kommen in `HA_ENTITIES`. |
| **GitHub** | Ohne Token siehst du deine öffentlichen Repos. Mit einem Fine-grained Token (Contents und Metadata nur lesen) erscheinen auch die privaten. |
| **Netzwerk** | `NETWORK_CHECKS=Name=Host:Port,...`. Geprüft wird per TCP-Verbindung mit Laufzeit, deshalb braucht der Container kein Ping-Recht. |

### TrainStation als letzte Station

`TRAINSTATION_URL` wird als eingebettete Seite angezeigt. Darüber liegt eine unsichtbare Schicht, damit du aus der TrainStation wieder herauswischen kannst. Antippen innerhalb der TrainStation geht deshalb nicht.

Mit `TRAINSTATION_KEEP_LOADED=false` (Standard) startet die TrainStation, sobald du in ihre Nähe wischst, und stoppt beim Wegwischen. So laufen die Ansagen nicht im Hintergrund. Mit `true` läuft sie dauerhaft weiter.

### Raspberry Pi als Anzeige

Der Pi muss nur eine Webseite anzeigen. RackBoard selbst kann auf jedem Docker-Host im Netz laufen oder direkt auf dem Pi.

1. Raspberry Pi OS mit Desktop installieren. Das Display per HDMI (Bild) und USB (Touch) anschließen.
   Falls das Bild nicht passt: In `/boot/firmware/cmdline.txt` am Zeilenende ` video=HDMI-A-1:1280x400@60` ergänzen.
2. Das Kiosk-Skript einrichten und beim Anmelden starten lassen (labwc, Standard ab Bookworm). Die Adresse ersetzt du durch deinen RackBoard-Host. Läuft RackBoard auf dem Pi selbst, nimmst du `http://localhost:8080`:

```bash
mkdir -p ~/.local/bin ~/.config/labwc
curl -o ~/.local/bin/start-kiosk.sh https://raw.githubusercontent.com/EinfachSeraco/rackboard/main/kiosk/start-kiosk.sh
chmod +x ~/.local/bin/start-kiosk.sh
echo "~/.local/bin/start-kiosk.sh http://192.168.178.83:8080 &" >> ~/.config/labwc/autostart
```

3. Pi neu starten. Er startet direkt in RackBoard im Vollbild.

Zeigt der Pi bisher direkt die TrainStation an, ersetzt du diesen Autostart-Eintrag durch den obigen.

Das Skript startet Chromium im Vollbild und schaltet dabei zwei Dinge ab: das Zoomen mit zwei Fingern und das „Zurück“ beim Wischen am Rand.

### Aufbau

```
app/server.py          Flask: Seitenliste, Cache, API für die Oberfläche
app/i18n.py            Texte des Servers auf Deutsch und Englisch
app/sources/*.py       eine Datei je Datenquelle (fetch + summarize)
app/static/            Oberfläche (HTML, CSS, JavaScript, ohne externe Abhängigkeiten)
kiosk/start-kiosk.sh   Chromium-Kiosk für den Pi
```

Eine neue Seite fügst du so hinzu:

1. Neue Datei in `app/sources/` mit `TTL`, `configured()`, `fetch()` und `summarize()` anlegen.
2. Die Quelle in `server.py` unter `SOURCES` und `TITLES` eintragen.
3. In `app.js` unter `renderers` festlegen, wie die Seite aussieht, und die Texte in `I18N` (und in `i18n.py`) ergänzen.

---

*RackBoard is a private hobby project. · RackBoard ist ein privates Hobbyprojekt.*
