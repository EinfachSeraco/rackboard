/* RackBoard – Oberfläche: Seiten bauen, wischen, Daten nachladen. */
(() => {
  "use strict";

  const track = document.getElementById("track");
  const route = document.getElementById("route");

  let config = null;
  let current = 0;
  let idleTimer = null;
  let refreshTimer = null;
  const pageEls = [];

  // ---------- Hilfen ----------
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nf = new Intl.NumberFormat("de-DE");
  const pct = (v, d = 0) => `${(v * 100).toFixed(d).replace(".", ",")} %`;
  const clamp01 = (v) => Math.max(0, Math.min(1, v || 0));

  function bytes(v) {
    let n = Number(v) || 0;
    const units = ["B", "KB", "MB", "GB", "TB", "PB"];
    let i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return `${n.toFixed(i < 2 ? 0 : 1).replace(".", ",")} ${units[i]}`;
  }

  function uptime(seconds) {
    const s = Number(seconds) || 0;
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return `${d} T ${h} Std`;
    if (h > 0) return `${h} Std ${m} Min`;
    return `${m} Min`;
  }

  function ago(iso) {
    if (!iso) return "";
    const diff = (Date.now() - new Date(iso).getTime()) / 1000;
    if (diff < 90) return "gerade eben";
    if (diff < 3600) return `vor ${Math.round(diff / 60)} Min`;
    if (diff < 86400) return `vor ${Math.round(diff / 3600)} Std`;
    const days = Math.round(diff / 86400);
    return days === 1 ? "gestern" : `vor ${days} Tagen`;
  }

  const levelOf = (frac, warn = 0.8, err = 0.92) => (frac >= err ? "error" : frac >= warn ? "warn" : "");
  const bar = (frac, level) => `<div class="bar ${level ?? levelOf(frac)}"><span style="width:${(clamp01(frac) * 100).toFixed(1)}%"></span></div>`;

  async function getJSON(url) {
    const res = await fetch(url, { cache: "no-store" });
    const body = await res.json().catch(() => ({}));
    if (!res.ok && !body.error) body.error = `HTTP ${res.status}`;
    return body;
  }

  function failBox(error) {
    return `<div class="fail"><div class="big">Keine Verbindung</div><div>${esc(error || "Unbekannter Fehler")}</div><div class="small">Es wird automatisch weiter versucht.</div></div>`;
  }

  // ---------- Darstellung je Seite ----------
  const renderers = {
    overview(data) {
      if (!data.tiles || !data.tiles.length) return `<div class="fail">Noch keine Quellen eingerichtet – siehe .env</div>`;
      return `<div class="grid">${data.tiles
        .map(
          (t) => `<div class="card tap ${esc(t.state)}" data-goto="${esc(t.id)}">
            <div class="row"><h3>${esc(t.title)}</h3><span class="lamp ${esc(t.state)}"></span></div>
            <div class="mid">${t.state === "ok" ? "In Betrieb" : t.state === "warn" ? "Achtung" : "Störung"}</div>
            <div class="small">${esc(t.text)}</div>
          </div>`
        )
        .join("")}</div>`;
    },

    proxmox(d) {
      const nodes = d.nodes
        .map((n) => {
          const mem = n.maxmem ? n.mem / n.maxmem : 0;
          const disk = n.maxdisk ? n.disk / n.maxdisk : 0;
          return `<div class="card ${n.status === "online" ? "ok" : "error"}">
            <div class="row"><h3>${esc(n.name)}</h3><span class="small">läuft ${uptime(n.uptime)}</span></div>
            <div class="row"><span class="label">CPU · ${n.maxcpu} Kerne</span><span>${pct(n.cpu)}</span></div>${bar(n.cpu)}
            <div class="row"><span class="label">RAM</span><span>${bytes(n.mem)} / ${bytes(n.maxmem)}</span></div>${bar(mem)}
            <div class="row"><span class="label">System-Disk</span><span>${pct(disk)}</span></div>${bar(disk)}
            ${d.storage
              .filter((s) => s.node === n.name)
              .slice(0, 3)
              .map((s) => `<div class="row"><span class="label">${esc(s.name)}</span><span>${bytes(s.disk)} / ${bytes(s.maxdisk)}</span></div>${bar(s.disk / s.maxdisk)}`)
              .join("")}
          </div>`;
        })
        .join("");
      const running = d.guests.filter((g) => g.status === "running").length;
      const guests = d.guests
        .map(
          (g) => `<div class="chip ${g.status === "running" ? "" : "stopped"}">
            <span class="lamp ${g.status === "running" ? "ok" : ""}"></span>
            <span class="name">${esc(g.vmid)} · ${esc(g.name)}</span>
            <span class="kind">${g.kind}</span>
            <span class="meta">${g.status === "running" ? `CPU ${pct(g.cpu)} · RAM ${bytes(g.mem)} · ${uptime(g.uptime)}` : "gestoppt"}</span>
          </div>`
        )
        .join("");
      return `<div class="split"><div class="grid">${nodes}</div>
        <div class="card" style="gap:.4rem"><div class="row"><h3>VMs &amp; Container</h3><span class="pill">${running} / ${d.guests.length} laufen</span></div>
        <div class="chips">${guests || '<div class="small">Keine Gäste</div>'}</div></div></div>`;
    },

    truenas(d) {
      const pools = d.pools
        .map((p) => {
          const used = p.size ? p.allocated / p.size : 0;
          const ok = p.healthy && p.status === "ONLINE";
          const scan = p.scan_end ? `${p.scan_function === "SCRUB" ? "Scrub" : "Prüfung"} ${ago(p.scan_end)} · ${p.scan_errors || 0} Fehler` : "Noch kein Scrub";
          return `<div class="card ${ok ? "ok" : "error"}">
            <div class="row"><h3>${esc(p.name)}</h3><span class="pill ${ok ? "" : "error"}">${esc(p.status)}</span></div>
            <div class="big">${pct(used)}</div>
            ${bar(used, levelOf(used, 0.8, 0.9))}
            <div class="small">${bytes(p.allocated)} von ${bytes(p.size)} · frei ${bytes(p.free)}</div>
            <div class="small">${esc(scan)}</div>
          </div>`;
        })
        .join("");
      const alerts = d.alerts.length
        ? d.alerts.slice(0, 4).map((a) => `<div class="row"><span>${esc(a.text)}</span><span class="pill ${a.level === "INFO" ? "" : "warn"}">${esc(a.level)}</span></div>`).join("")
        : `<div class="small">Keine Warnungen</div>`;
      const load = (d.loadavg || []).map((v) => Number(v).toFixed(2).replace(".", ",")).join(" · ");
      return `<div class="grid">
        <div class="card ok"><div class="row"><h3>${esc(d.hostname || "TrueNAS")}</h3></div>
          <div class="small">Version ${esc(d.version || "?")}</div>
          <div class="row"><span class="label">Läuft</span><span>${uptime(d.uptime)}</span></div>
          <div class="row"><span class="label">Last</span><span>${esc(load || "–")}</span></div>
          <div class="row"><span class="label">RAM</span><span>${bytes(d.physmem)}</span></div>
        </div>
        ${pools || '<div class="card"><div class="small">Keine Pools gefunden</div></div>'}
        <div class="card ${d.alerts.length ? "warn" : "ok"}"><h3>Warnungen</h3><div class="list">${alerts}</div></div>
      </div>`;
    },

    pihole(d) {
      const on = d.blocking !== "disabled";
      const spark = sparkline(d.history || []);
      const top = d.top_blocked.length
        ? d.top_blocked.map((t) => `<div class="row"><span>${esc(t.domain)}</span><span>${nf.format(t.count)}</span></div>`).join("")
        : `<div class="small">Keine Daten</div>`;
      return `<div class="grid">
        <div class="card ${on ? "ok" : "warn"}"><div class="row"><h3>Status</h3><span class="pill ${on ? "" : "warn"}">${on ? "Blockt" : "Pausiert"}</span></div>
          <div class="label">Anfragen heute</div><div class="big">${nf.format(d.total)}</div>
          <div class="small">${nf.format(d.clients)} aktive Geräte · ${nf.format(d.gravity)} Domains auf der Liste</div></div>
        <div class="card ok"><div class="label">Geblockt</div><div class="big">${nf.format(d.blocked)}</div>
          <div class="mid">${String(Number(d.percent).toFixed(1)).replace(".", ",")} %</div>${bar(d.percent / 100, "")}</div>
        <div class="card"><div class="label">Letzte 24 Stunden</div>${spark}</div>
        <div class="card"><h3>Meist geblockt</h3><div class="list">${top}</div></div>
      </div>`;
    },

    homeassistant(d) {
      return `<div class="grid tight">${d.entities
        .map((e) => {
          const isBinary = ["on", "off", "open", "closed", "home", "not_home"].includes(e.state);
          const active = ["on", "open", "home"].includes(e.state);
          const bad = ["unavailable", "unknown", "nicht gefunden"].includes(e.state);
          const label = { on: "An", off: "Aus", open: "Offen", closed: "Zu", home: "Zuhause", not_home: "Weg", unavailable: "Nicht erreichbar", unknown: "Unbekannt" }[e.state] ?? e.state;
          let value = label;
          if (!isBinary && !bad && e.state !== "" && !isNaN(Number(e.state))) value = `${String(e.state).replace(".", ",")}${e.unit ? ` ${e.unit}` : ""}`;
          return `<div class="card ${bad ? "warn" : active ? "ok" : ""}">
            <div class="row"><h3>${esc(e.name)}</h3>${isBinary ? `<span class="lamp ${active ? "ok" : ""}"></span>` : ""}</div>
            <div class="big" style="font-size:1.6rem">${esc(value)}</div>
            <div class="small">${esc(e.entity_id)}</div>
          </div>`;
        })
        .join("")}</div>`;
    },

    github(d) {
      return `<div class="grid">${d.repos
        .map(
          (r) => `<div class="card ok">
            <div class="row"><h3>${r.private ? "🔒 " : ""}${esc(r.name)}</h3><span class="small">${esc(r.language || "")}</span></div>
            <div style="font-size:.85rem;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">${esc(r.commit.message || "–")}</div>
            <div class="spacer"></div>
            <div class="row small"><span>${ago(r.commit.date || r.pushed)}</span><span>${r.issues} Issues · ★ ${r.stars}</span></div>
          </div>`
        )
        .join("")}</div>`;
    },

    network(d) {
      return `<div class="grid tight">${d.checks
        .map(
          (c) => `<div class="card ${c.up ? (c.ms > 100 ? "warn" : "ok") : "error"}">
            <div class="row"><h3>${esc(c.label)}</h3><span class="lamp ${c.up ? (c.ms > 100 ? "warn" : "ok") : "error"}"></span></div>
            <div class="big">${c.up ? `${String(c.ms.toFixed(0))} ms` : "weg"}</div>
            <div class="small">${esc(c.host)}:${c.port}</div>
          </div>`
        )
        .join("")}</div>`;
    },
  };

  function sparkline(history) {
    if (!history.length) return `<div class="small">Keine Verlaufsdaten</div>`;
    const w = 300, h = 80;
    const max = Math.max(1, ...history.map((p) => p.total));
    const step = history.length > 1 ? w / (history.length - 1) : w;
    const line = (key) => history.map((p, i) => `${(i * step).toFixed(1)},${(h - (p[key] / max) * h).toFixed(1)}`).join(" ");
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
      <polyline points="0,${h} ${line("total")} ${w},${h}" fill="rgba(128,194,65,.18)" stroke="#80c241" stroke-width="2" vector-effect="non-scaling-stroke"/>
      <polyline points="${line("blocked")}" fill="none" stroke="#ef5350" stroke-width="2" vector-effect="non-scaling-stroke"/>
    </svg><div class="small"><span style="color:#80c241">■</span> Anfragen <span style="color:#ef5350">■</span> geblockt</div>`;
  }

  // ---------- Seiten aufbauen ----------
  function buildPages() {
    config.pages.forEach((p, i) => {
      const el = document.createElement("section");
      el.className = "page" + (p.id === "trainstation" ? " train" : "");
      el.dataset.id = p.id;
      if (p.id === "trainstation") {
        el.innerHTML = `<div class="train-frame"><div class="train-placeholder">TrainStation fährt ein …</div><div class="shield"></div></div>`;
      } else {
        el.innerHTML = `<header class="head">
            <div class="code">${esc(p.code)}<small>${esc(config.title)}</small></div>
            <div><div class="title">${esc(p.title)}</div><div class="sub">${nextHint(i)}</div></div>
            <div class="spacer"></div>
            <div><div class="clock">--:--</div><div class="stamp"></div></div>
          </header><div class="body"></div>`;
      }
      track.appendChild(el);
      pageEls.push(el);

      const stop = document.createElement("div");
      stop.className = "stop";
      stop.innerHTML = `<i></i><span>${esc(p.title)}</span>`;
      stop.addEventListener("click", () => goTo(i));
      route.appendChild(stop);
    });
  }

  function nextHint(i) {
    const next = config.pages[i + 1];
    return next ? `Nächste Station: ${esc(next.title)}` : "Endstation";
  }

  // ---------- Navigation ----------
  function goTo(index, smooth = true) {
    index = Math.max(0, Math.min(config.pages.length - 1, index));
    track.scrollTo({ left: index * track.clientWidth, behavior: smooth ? "smooth" : "auto" });
    setActive(index);
  }

  function setActive(index) {
    if (index === current && route.children[index]?.classList.contains("active")) return;
    current = index;
    [...route.children].forEach((s, i) => {
      s.classList.toggle("active", i === index);
      s.classList.toggle("passed", i < index);
    });
    handleTrainStation();
    refreshVisible();
  }

  let scrollTimer = null;
  track.addEventListener("scroll", () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      const index = Math.round(track.scrollLeft / track.clientWidth);
      if (index !== current) setActive(index);
    }, 80);
  }, { passive: true });

  // Kachel in der Übersicht antippen → zur Seite springen
  track.addEventListener("click", (ev) => {
    const card = ev.target.closest("[data-goto]");
    if (!card) return;
    const index = config.pages.findIndex((p) => p.id === card.dataset.goto);
    if (index >= 0) goTo(index);
  });

  // Tastatur und Mausrad für Tests am PC
  window.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowRight") goTo(current + 1);
    if (ev.key === "ArrowLeft") goTo(current - 1);
    if (ev.key === "Home") goTo(startIndex());
  });

  // Mit der Maus ziehen wie mit dem Finger (Touch erledigt der Browser selbst)
  let drag = null;
  track.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType !== "mouse") return;
    drag = { x: ev.clientX, left: track.scrollLeft };
    track.style.scrollSnapType = "none";
    track.style.scrollBehavior = "auto";
  });
  window.addEventListener("pointermove", (ev) => {
    if (drag) track.scrollLeft = drag.left - (ev.clientX - drag.x);
  });
  window.addEventListener("pointerup", (ev) => {
    if (!drag) return;
    const moved = ev.clientX - drag.x;
    const base = Math.round(drag.left / track.clientWidth);
    drag = null;
    track.style.scrollSnapType = "";
    track.style.scrollBehavior = "";
    goTo(Math.abs(moved) > 60 ? base + (moved < 0 ? 1 : -1) : base);
  });

  // ---------- Leerlauf: zurück zur Startseite ----------
  const startIndex = () => Math.max(0, config.pages.findIndex((p) => p.id === config.start));

  function resetIdle() {
    clearTimeout(idleTimer);
    if (!config.idle_seconds) return;
    idleTimer = setTimeout(() => {
      if (current !== startIndex()) goTo(startIndex());
    }, config.idle_seconds * 1000);
  }
  ["pointerdown", "touchstart", "keydown", "wheel"].forEach((t) => window.addEventListener(t, resetIdle, { passive: true }));

  // ---------- TrainStation ----------
  function handleTrainStation() {
    const index = config.pages.findIndex((p) => p.id === "trainstation");
    if (index < 0) return;
    const frameBox = pageEls[index].querySelector(".train-frame");
    let iframe = frameBox.querySelector("iframe");
    const near = Math.abs(current - index) <= 1;
    if ((near || config.trainstation_keep_loaded) && !iframe) {
      iframe = document.createElement("iframe");
      iframe.src = config.trainstation_url;
      iframe.allow = "autoplay";
      iframe.title = "TrainStation";
      frameBox.insertBefore(iframe, frameBox.querySelector(".shield"));
    } else if (!near && !config.trainstation_keep_loaded && iframe) {
      iframe.remove(); // stoppt auch die Ansagen
    }
  }

  // ---------- Daten laden ----------
  async function loadPage(index) {
    const page = config.pages[index];
    if (!page || page.id === "trainstation") return;
    const el = pageEls[index];
    const body = el.querySelector(".body");
    const stamp = el.querySelector(".stamp");
    try {
      if (page.id === "overview") {
        body.innerHTML = renderers.overview(await getJSON("/api/overview"));
      } else {
        const res = await getJSON(`/api/source/${page.id}`);
        body.innerHTML = res.ok ? renderers[page.id](res.data) : failBox(res.error);
      }
      stamp.textContent = `Stand ${new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
    } catch (err) {
      body.innerHTML = failBox("RackBoard-Server nicht erreichbar");
    }
  }

  function refreshVisible() {
    loadPage(current);
    // Nachbarseiten vorladen, damit beim Wischen schon etwas da ist
    if (current + 1 < config.pages.length) loadPage(current + 1);
    if (current - 1 >= 0) loadPage(current - 1);
  }

  function tickClock() {
    const t = new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    document.querySelectorAll(".clock").forEach((c) => (c.textContent = t));
  }

  // ---------- Start ----------
  async function init() {
    try {
      config = await getJSON("/api/config");
    } catch (err) {
      track.innerHTML = `<section class="page">${failBox("RackBoard-Server nicht erreichbar – neuer Versuch in 10 s")}</section>`;
      setTimeout(() => location.reload(), 10000);
      return;
    }
    document.title = config.title;
    buildPages();
    tickClock();
    setInterval(tickClock, 5000);
    const start = startIndex();
    goTo(start, false);
    setActive(start);
    route.children[start]?.classList.add("active");
    resetIdle();
    refreshTimer = setInterval(() => loadPage(current), Math.max(5, config.refresh_seconds) * 1000);
    window.addEventListener("resize", () => goTo(current, false));
  }

  init();
})();
