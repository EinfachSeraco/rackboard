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

  // ---------- Sprache / Language ----------
  const I18N = {
    de: {
      noConnection: "Keine Verbindung", unknownError: "Unbekannter Fehler", retrying: "Es wird automatisch weiter versucht.",
      serverDown: "RackBoard-Server nicht erreichbar", serverRetry: "RackBoard-Server nicht erreichbar – neuer Versuch in 10 s",
      noSources: "Noch keine Quellen eingerichtet – siehe .env",
      stateOk: "In Betrieb", stateWarn: "Achtung", stateError: "Störung",
      runsFor: "läuft {t}", cores: "CPU · {n} Kerne", ram: "RAM", sysDisk: "System-Disk",
      guests: "VMs &amp; Container", running: "{a} / {b} laufen", noGuests: "Keine Gäste", stopped: "gestoppt",
      scrub: "Scrub", check: "Prüfung", errors: "Fehler", noScrub: "Noch kein Scrub", usedOf: "{a} von {b} · frei {c}",
      noAlerts: "Keine Warnungen", version: "Version", uptime: "Läuft", load: "Last", noPools: "Keine Pools gefunden", alerts: "Warnungen",
      noData: "Keine Daten", status: "Status", blocking: "Blockt", paused: "Pausiert", queriesToday: "Anfragen heute",
      clientsInfo: "{a} aktive Geräte · {b} Domains auf der Liste", blocked: "Geblockt", last24h: "Letzte 24 Stunden",
      topBlocked: "Meist geblockt", noHistory: "Keine Verlaufsdaten", queries: "Anfragen", blockedSmall: "geblockt",
      issues: "Issues", down: "weg", nextStop: "Nächste Station: {t}", terminus: "Endstation", trainArriving: "TrainStation fährt ein …",
      updated: "Stand {t}", justNow: "gerade eben", minAgo: "vor {n} Min", hAgo: "vor {n} Std", yesterday: "gestern", daysAgo: "vor {n} Tagen",
      upD: "{d} T {h} Std", upH: "{h} Std {m} Min", upM: "{m} Min",
      states: { on: "An", off: "Aus", open: "Offen", closed: "Zu", home: "Zuhause", not_home: "Weg", unavailable: "Nicht erreichbar", unknown: "Unbekannt", not_found: "Nicht gefunden" },
    },
    en: {
      noConnection: "No connection", unknownError: "Unknown error", retrying: "Retrying automatically.",
      serverDown: "RackBoard server unreachable", serverRetry: "RackBoard server unreachable – retrying in 10 s",
      noSources: "No sources configured yet – see .env",
      stateOk: "Running", stateWarn: "Attention", stateError: "Fault",
      runsFor: "up {t}", cores: "CPU · {n} cores", ram: "RAM", sysDisk: "System disk",
      guests: "VMs &amp; containers", running: "{a} / {b} running", noGuests: "No guests", stopped: "stopped",
      scrub: "Scrub", check: "Check", errors: "errors", noScrub: "No scrub yet", usedOf: "{a} of {b} · {c} free",
      noAlerts: "No alerts", version: "Version", uptime: "Uptime", load: "Load", noPools: "No pools found", alerts: "Alerts",
      noData: "No data", status: "Status", blocking: "Blocking", paused: "Paused", queriesToday: "Queries today",
      clientsInfo: "{a} active clients · {b} domains on the list", blocked: "Blocked", last24h: "Last 24 hours",
      topBlocked: "Top blocked", noHistory: "No history data", queries: "queries", blockedSmall: "blocked",
      issues: "issues", down: "down", nextStop: "Next stop: {t}", terminus: "Last stop", trainArriving: "TrainStation arriving …",
      updated: "Updated {t}", justNow: "just now", minAgo: "{n} min ago", hAgo: "{n} h ago", yesterday: "yesterday", daysAgo: "{n} days ago",
      upD: "{d} d {h} h", upH: "{h} h {m} min", upM: "{m} min",
      states: { on: "On", off: "Off", open: "Open", closed: "Closed", home: "Home", not_home: "Away", unavailable: "Unavailable", unknown: "Unknown", not_found: "Not found" },
    },
  };
  let lang = (navigator.language || "de").toLowerCase().startsWith("en") ? "en" : "de";
  const locale = () => (lang === "en" ? "en-GB" : "de-DE");
  const L = (key, vals = {}) => String(I18N[lang][key] ?? I18N.de[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vals[k] ?? "");
  const fmt = (v, d = 0) => new Intl.NumberFormat(locale(), { minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(v) || 0);

  // ---------- Hilfen / Helpers ----------
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nf = { format: (v) => fmt(v) };
  const pct = (v, d = 0) => `${fmt(v * 100, d)} %`;
  const clamp01 = (v) => Math.max(0, Math.min(1, v || 0));

  function bytes(v) {
    let n = Number(v) || 0;
    const units = ["B", "KB", "MB", "GB", "TB", "PB"];
    let i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return `${fmt(n, i < 2 ? 0 : 1)} ${units[i]}`;
  }

  function uptime(seconds) {
    const s = Number(seconds) || 0;
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return L("upD", { d, h });
    if (h > 0) return L("upH", { h, m });
    return L("upM", { m });
  }

  function ago(iso) {
    if (!iso) return "";
    const diff = (Date.now() - new Date(iso).getTime()) / 1000;
    if (diff < 90) return L("justNow");
    if (diff < 3600) return L("minAgo", { n: Math.round(diff / 60) });
    if (diff < 86400) return L("hAgo", { n: Math.round(diff / 3600) });
    const days = Math.round(diff / 86400);
    return days === 1 ? L("yesterday") : L("daysAgo", { n: days });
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
    return `<div class="fail"><div class="big">${L("noConnection")}</div><div>${esc(error || L("unknownError"))}</div><div class="small">${L("retrying")}</div></div>`;
  }

  // ---------- Darstellung je Seite ----------
  const renderers = {
    overview(data) {
      if (!data.tiles || !data.tiles.length) return `<div class="fail">${L("noSources")}</div>`;
      return `<div class="grid">${data.tiles
        .map(
          (t) => `<div class="card tap ${esc(t.state)}" data-goto="${esc(t.id)}">
            <div class="row"><h3>${esc(t.title)}</h3><span class="lamp ${esc(t.state)}"></span></div>
            <div class="mid">${t.state === "ok" ? L("stateOk") : t.state === "warn" ? L("stateWarn") : L("stateError")}</div>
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
            <div class="row"><h3>${esc(n.name)}</h3><span class="small">${L("runsFor", { t: uptime(n.uptime) })}</span></div>
            <div class="row"><span class="label">${L("cores", { n: n.maxcpu })}</span><span>${pct(n.cpu)}</span></div>${bar(n.cpu)}
            <div class="row"><span class="label">${L("ram")}</span><span>${bytes(n.mem)} / ${bytes(n.maxmem)}</span></div>${bar(mem)}
            <div class="row"><span class="label">${L("sysDisk")}</span><span>${pct(disk)}</span></div>${bar(disk)}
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
            <span class="meta">${g.status === "running" ? `CPU ${pct(g.cpu)} · RAM ${bytes(g.mem)} · ${uptime(g.uptime)}` : L("stopped")}</span>
          </div>`
        )
        .join("");
      return `<div class="split"><div class="grid">${nodes}</div>
        <div class="card" style="gap:.4rem"><div class="row"><h3>${L("guests")}</h3><span class="pill">${L("running", { a: running, b: d.guests.length })}</span></div>
        <div class="chips">${guests || `<div class="small">${L("noGuests")}</div>`}</div></div></div>`;
    },

    truenas(d) {
      const pools = d.pools
        .map((p) => {
          const used = p.size ? p.allocated / p.size : 0;
          const ok = p.healthy && p.status === "ONLINE";
          const scan = p.scan_end ? `${p.scan_function === "SCRUB" ? L("scrub") : L("check")} ${ago(p.scan_end)} · ${p.scan_errors || 0} ${L("errors")}` : L("noScrub");
          return `<div class="card ${ok ? "ok" : "error"}">
            <div class="row"><h3>${esc(p.name)}</h3><span class="pill ${ok ? "" : "error"}">${esc(p.status)}</span></div>
            <div class="big">${pct(used)}</div>
            ${bar(used, levelOf(used, 0.8, 0.9))}
            <div class="small">${L("usedOf", { a: bytes(p.allocated), b: bytes(p.size), c: bytes(p.free) })}</div>
            <div class="small">${esc(scan)}</div>
          </div>`;
        })
        .join("");
      const alerts = d.alerts.length
        ? d.alerts.slice(0, 4).map((a) => `<div class="row"><span>${esc(a.text)}</span><span class="pill ${a.level === "INFO" ? "" : "warn"}">${esc(a.level)}</span></div>`).join("")
        : `<div class="small">${L("noAlerts")}</div>`;
      const load = (d.loadavg || []).map((v) => fmt(v, 2)).join(" · ");
      return `<div class="grid">
        <div class="card ok"><div class="row"><h3>${esc(d.hostname || "TrueNAS")}</h3></div>
          <div class="small">${L("version")} ${esc(d.version || "?")}</div>
          <div class="row"><span class="label">${L("uptime")}</span><span>${uptime(d.uptime)}</span></div>
          <div class="row"><span class="label">${L("load")}</span><span>${esc(load || "–")}</span></div>
          <div class="row"><span class="label">${L("ram")}</span><span>${bytes(d.physmem)}</span></div>
        </div>
        ${pools || `<div class="card"><div class="small">${L("noPools")}</div></div>`}
        <div class="card ${d.alerts.length ? "warn" : "ok"}"><h3>${L("alerts")}</h3><div class="list">${alerts}</div></div>
      </div>`;
    },

    pihole(d) {
      const on = d.blocking !== "disabled";
      const spark = sparkline(d.history || []);
      const top = d.top_blocked.length
        ? d.top_blocked.map((t) => `<div class="row"><span>${esc(t.domain)}</span><span>${nf.format(t.count)}</span></div>`).join("")
        : `<div class="small">${L("noData")}</div>`;
      return `<div class="grid">
        <div class="card ${on ? "ok" : "warn"}"><div class="row"><h3>${L("status")}</h3><span class="pill ${on ? "" : "warn"}">${on ? L("blocking") : L("paused")}</span></div>
          <div class="label">${L("queriesToday")}</div><div class="big">${nf.format(d.total)}</div>
          <div class="small">${L("clientsInfo", { a: nf.format(d.clients), b: nf.format(d.gravity) })}</div></div>
        <div class="card ok"><div class="label">${L("blocked")}</div><div class="big">${nf.format(d.blocked)}</div>
          <div class="mid">${fmt(d.percent, 1)} %</div>${bar(d.percent / 100, "")}</div>
        <div class="card"><div class="label">${L("last24h")}</div>${spark}</div>
        <div class="card"><h3>${L("topBlocked")}</h3><div class="list">${top}</div></div>
      </div>`;
    },

    homeassistant(d) {
      return `<div class="grid tight">${d.entities
        .map((e) => {
          const isBinary = ["on", "off", "open", "closed", "home", "not_home"].includes(e.state);
          const active = ["on", "open", "home"].includes(e.state);
          const bad = ["unavailable", "unknown", "not_found"].includes(e.state);
          const label = I18N[lang].states[e.state] ?? e.state;
          let value = label;
          if (!isBinary && !bad && e.state !== "" && !isNaN(Number(e.state))) value = `${fmt(e.state, String(e.state).includes(".") ? String(e.state).split(".")[1].length : 0)}${e.unit ? ` ${e.unit}` : ""}`;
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
            <div class="row small"><span>${ago(r.commit.date || r.pushed)}</span><span>${r.issues} ${L("issues")} · ★ ${r.stars}</span></div>
          </div>`
        )
        .join("")}</div>`;
    },

    network(d) {
      return `<div class="grid tight">${d.checks
        .map(
          (c) => `<div class="card ${c.up ? (c.ms > 100 ? "warn" : "ok") : "error"}">
            <div class="row"><h3>${esc(c.label)}</h3><span class="lamp ${c.up ? (c.ms > 100 ? "warn" : "ok") : "error"}"></span></div>
            <div class="big">${c.up ? `${fmt(c.ms)} ms` : L("down")}</div>
            <div class="small">${esc(c.host)}:${c.port}</div>
          </div>`
        )
        .join("")}</div>`;
    },
  };

  function sparkline(history) {
    if (!history.length) return `<div class="small">${L("noHistory")}</div>`;
    const w = 300, h = 80;
    const max = Math.max(1, ...history.map((p) => p.total));
    const step = history.length > 1 ? w / (history.length - 1) : w;
    const line = (key) => history.map((p, i) => `${(i * step).toFixed(1)},${(h - (p[key] / max) * h).toFixed(1)}`).join(" ");
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
      <polyline points="0,${h} ${line("total")} ${w},${h}" fill="rgba(128,194,65,.18)" stroke="#80c241" stroke-width="2" vector-effect="non-scaling-stroke"/>
      <polyline points="${line("blocked")}" fill="none" stroke="#ef5350" stroke-width="2" vector-effect="non-scaling-stroke"/>
    </svg><div class="small"><span style="color:#80c241">■</span> ${L("queries")} <span style="color:#ef5350">■</span> ${L("blockedSmall")}</div>`;
  }

  // ---------- Seiten aufbauen ----------
  function buildPages() {
    config.pages.forEach((p, i) => {
      const el = document.createElement("section");
      el.className = "page" + (p.id === "trainstation" ? " train" : "");
      el.dataset.id = p.id;
      if (p.id === "trainstation") {
        el.innerHTML = `<div class="train-frame"><div class="train-placeholder">${L("trainArriving")}</div><div class="shield"></div></div>`;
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
    return next ? L("nextStop", { t: esc(next.title) }) : L("terminus");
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
      stamp.textContent = L("updated", { t: new Date().toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: "2-digit" }) });
    } catch (err) {
      body.innerHTML = failBox(L("serverDown"));
    }
  }

  function refreshVisible() {
    loadPage(current);
    // Nachbarseiten vorladen, damit beim Wischen schon etwas da ist
    if (current + 1 < config.pages.length) loadPage(current + 1);
    if (current - 1 >= 0) loadPage(current - 1);
  }

  function tickClock() {
    const t = new Date().toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
    document.querySelectorAll(".clock").forEach((c) => (c.textContent = t));
  }

  // ---------- Start ----------
  async function init() {
    try {
      config = await getJSON("/api/config");
    } catch (err) {
      track.innerHTML = `<section class="page">${failBox(L("serverRetry"))}</section>`;
      setTimeout(() => location.reload(), 10000);
      return;
    }
    if (config.lang) lang = config.lang;
    document.documentElement.lang = lang;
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
