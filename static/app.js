/* GENESIS — Next-Generation Unified Application (100% real backend data, zero build step)
   - Premium white-theme UI with stylized villager portraits (GenesisCharacters)
   - Real multi-turn Tamil Conversations Center connected to GET /conversations
   - Real historical Population & Resource SVG graphs connected to GET /history
   - Detailed Citizen Profiles with Employment History (GET /citizens/{id}/employment) */
(function () {
  "use strict";

  const VIEWS = [
    { id: "overview", label: "Overview", icon: "overview" },
    { id: "world", label: "3D World", icon: "world" },
    { id: "citizens", label: "Citizens", icon: "citizens" },
    { id: "conversations", label: "Conversations", icon: "conversations" },
    { id: "activity", label: "Live Activity", icon: "activity" },
    { id: "family", label: "Family Tree", icon: "family" },
    { id: "economy", label: "Economy", icon: "economy" },
    { id: "community", label: "Community", icon: "community" },
    { id: "settings", label: "Settings", icon: "settings" },
  ];

  const PER_HOUSE = 4;
  const GOVERNANCE_MIN_ADULTS = 5;

  const EMOTION_TA = {
    happy: "மகிழ்ச்சி",
    warm: "அன்பு",
    calm: "அமைதி",
    focused: "கவனம்",
    tired: "சோர்வு",
    hungry: "பசி",
    tense: "வருத்தம்",
  };

  const CATEGORY_TA = {
    all: "அனைத்தும்",
    friends: "நண்பர்கள்",
    family: "குடும்பம்",
    work: "வேலை",
    disagreements: "கருத்து வேறுபாடு",
    recent: "சமீபத்தியவை",
    general: "பொது",
    disagreement: "கருத்து வேறுபாடு",
  };

  const PREFS_KEY = "genesis_ui_prefs_v2";
  const DEFAULT_PREFS = {
    refreshSec: 10,
    convoAutoRefresh: true,
    showCitizenLabels: true,
    showBuildingLabels: true,
    showActivity: true,
    highQuality: !(/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || innerWidth < 768),
    weather: true,
  };

  function loadPrefs() {
    try { return Object.assign({}, DEFAULT_PREFS, JSON.parse(localStorage.getItem(PREFS_KEY) || "{}")); }
    catch { return Object.assign({}, DEFAULT_PREFS); }
  }
  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs)); } catch {}
  }

  const state = {
    view: window.GENESIS_DEFAULT_VIEW || "overview",
    prefs: loadPrefs(),
    online: false,
    world: null,
    economy: null,
    community: null,
    family: [],
    events: [],
    relationships: [],
    history: [],
    // Real Tamil conversations from GET /conversations
    convoData: { items: [], total: 0, counts: { all: 0, friends: 0, family: 0, work: 0, disagreements: 0, recent: 0 } },
    convoLoading: false,
    convoError: "",
    convoCategory: "all",
    convoCitizen: "all",
    convoMood: "all",
    convoSearch: "",
    convoLimit: 20,
    convoLastSync: null,
    // Citizens & activity filters
    citizenSearch: "",
    citizenFilter: "all",
    citizenSort: "id",
    activityFilter: "all",
    activitySearch: "",
    treeZoom: 1,
    panMode: false,
    worldInstance: null,
    selectedWorldCitizen: null,
    followingWorldCitizen: false,
    adminToken: sessionStorage.getItem("genesis_admin_token") || "",
    apiHealth: [],
    refreshTimer: null,
    convoTimer: null,
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v).toFixed(d) : "—";
  const fmtInt = (v) => Number.isFinite(Number(v)) ? Math.round(Number(v)).toLocaleString() : "—";

  function avatarHtml(c, size = 40) {
    if (window.GenesisCharacters && c) return window.GenesisCharacters.portraitSvg(c, size);
    const name = c?.name || "?";
    return `<span class="avatar" style="width:${size}px;height:${size}px;background:#16a34a">${esc(name.slice(0, 2).toUpperCase())}</span>`;
  }
  function simDateTime(hour) {
    const h = Math.max(0, Math.floor(Number(hour) || 0));
    const day = Math.floor(h / 24), hod = h % 24;
    return `Year ${Math.floor(day / 365) + 1} · Day ${(day % 365) + 1} · ${String(hod).padStart(2, "0")}:00`;
  }
  function simDateFromDay(dNum) {
    const d = Math.max(0, Math.floor(Number(dNum) || 0));
    return `Year ${Math.floor(d / 365) + 1} · Day ${(d % 365) + 1}`;
  }
  function citizenMap() {
    const m = new Map();
    if (state.world?.citizens) for (const c of state.world.citizens) m.set(c.id, c);
    return m;
  }
  function citizenName(id) {
    const c = citizenMap().get(id);
    return c ? c.name : (id != null ? `#${id}` : "None");
  }
  function locationFor(c) {
    if (c.stage === "deceased") return "Resting Place";
    if (c.activity === "sleep" || c.activity === "eat") return "Village Homes";
    if (c.activity === "work" && c.job === "farmer") return "Farmlands";
    if (c.activity === "work" && (c.job === "builder" || c.job === "craftsman" || c.job === "engineer")) return "Workshop & Timber Yard";
    if (c.activity === "work" && c.job === "doctor") return "Village Clinic";
    if (c.activity === "work" && c.job === "merchant") return "Village Market";
    if (c.activity === "study" || (c.activity === "work" && ["teacher", "scientist", "researcher"].includes(c.job))) {
      return state.community?.school ? "Village School" : "Town Square";
    }
    if (c.activity === "explore") return "Outskirts & Riverbank";
    return c.place === "river" ? "Riverside" : "Community Plaza";
  }
  function activityInfo(c) {
    if (c.stage === "deceased") return { key: "deceased", label: "Deceased", icon: "skull", badge: "badge-rose" };
    if (c.activity === "work" && c.job === "farmer") return { key: "farming", label: "Farming", icon: "wheat", badge: "badge-green" };
    if (c.activity === "work" && c.job === "builder") return { key: "building", label: "Building", icon: "hammer", badge: "badge-amber" };
    if (c.activity === "work" && c.job === "doctor") return { key: "working", label: "Treating Patients", icon: "heart", badge: "badge-rose" };
    if (c.activity === "work" && c.job === "teacher") return { key: "working", label: "Teaching", icon: "book", badge: "badge-sky" };
    if (c.activity === "work" && c.job === "merchant") return { key: "working", label: "Trading", icon: "store", badge: "badge-amber" };
    if (c.activity === "work") return { key: "working", label: c.job ? `Working (${c.job})` : "Working", icon: "briefcase", badge: "badge-amber" };
    if (c.activity === "explore") return { key: "walking", label: "Walking / Exploring", icon: "compass", badge: "badge-sky" };
    if (c.activity === "study") return { key: "learning", label: "Learning", icon: "book", badge: "badge-sky" };
    if (c.activity === "socialize") return { key: "talking", label: "Talking", icon: "conversations", badge: "badge-green" };
    if (c.activity === "create") return { key: "creating", label: "Creating", icon: "palette", badge: "badge-teal" };
    if (c.activity === "eat") return { key: "eating", label: "Eating", icon: "utensils", badge: "badge-amber" };
    if (c.activity === "sleep") return { key: "sleeping", label: "Sleeping", icon: "bed", badge: "" };
    return { key: "idle", label: c.activity || "Idle", icon: "clock", badge: "" };
  }
  function eventMeta(kind) {
    const map = {
      genesis: { icon: "sparkles", badge: "badge-green", cat: "society", label: "Genesis" },
      arrival: { icon: "compass", badge: "badge-sky", cat: "life", label: "Arrival" },
      birth: { icon: "baby", badge: "badge-green", cat: "life", label: "Birth" },
      death: { icon: "skull", badge: "badge-rose", cat: "life", label: "Death" },
      pregnancy: { icon: "heart", badge: "badge-amber", cat: "life", label: "Expecting" },
      partner: { icon: "heart", badge: "badge-teal", cat: "relationship", label: "Partners" },
      married: { icon: "heart", badge: "badge-green", cat: "relationship", label: "Marriage" },
      school: { icon: "graduation", badge: "badge-sky", cat: "economy", label: "School" },
      business: { icon: "store", badge: "badge-amber", cat: "economy", label: "Business" },
      election: { icon: "crown", badge: "badge-amber", cat: "society", label: "Election" },
      law: { icon: "shield", badge: "badge-sky", cat: "society", label: "Law" },
      festival: { icon: "sparkles", badge: "badge-green", cat: "society", label: "Festival" },
    };
    return map[kind] || { icon: "activity", badge: "", cat: "society", label: kind || "Event" };
  }
  function routineHours(c) {
    const t = c.traits || {};
    return { wake: 5 + Math.round(3 * (1 - (t.ambition ?? 0.5))), bed: 21 + Math.round(2 * (t.curiosity ?? 0.5)) };
  }
  function deriveGoals(c) {
    if (c.stage === "deceased") return [{ label: "Life cycle completed", tone: "rose" }];
    const g = [];
    if (c.hunger > 55) g.push({ label: "Find food soon", tone: c.hunger > 80 ? "rose" : "amber" });
    if (c.energy < 45) g.push({ label: "Rest & recover energy", tone: "sky" });
    if (c.social > 55) g.push({ label: "Talk with neighbors", tone: "green" });
    if (c.age >= 5 && c.age < 18) g.push({ label: `Study & raise education (${num(c.education, 1)}%)`, tone: "sky" });
    if (c.job) g.push({ label: `Grow ${c.job} skill (${num(c.skills?.[c.job] || 0, 1)})`, tone: "amber" });
    if (c.health < 75) g.push({ label: "Improve health", tone: "rose" });
    if (!g.length) g.push({ label: "Enjoy village life & explore", tone: "green" });
    return g.slice(0, 4);
  }
  function meterTone(val, inverse = false) {
    const v = inverse ? 100 - val : val;
    if (v >= 70) return "";
    if (v >= 45) return "amber";
    return "rose";
  }

  function toast(msg, type = "ok") {
    const stack = $("#toast-stack");
    if (!stack) return;
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.innerHTML = `${window.icon(type === "ok" ? "check" : "alert", "", 16)}<span>${esc(msg)}</span>`;
    stack.appendChild(el);
    setTimeout(() => { el.remove(); }, 3200);
  }

  // ==================== API ====================
  async function apiFetch(path, opts = {}) {
    const headers = Object.assign({}, opts.headers);
    if (state.adminToken) headers["X-Admin-Token"] = state.adminToken;
    const t0 = performance.now();
    const res = await fetch(path, Object.assign({}, opts, { headers }));
    const ms = Math.round(performance.now() - t0);
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try { const j = await res.json(); if (j?.detail) detail = j.detail; } catch {}
      const e = new Error(detail); e.status = res.status; e.ms = ms; throw e;
    }
    return { res, ms };
  }
  const apiJson = async (p) => (await apiFetch(p)).res.json();

  async function refreshCore() {
    try {
      const [world, economy, community, family, events, relationships, history] = await Promise.all([
        apiJson("/world"),
        apiJson("/economy"),
        apiJson("/community"),
        apiJson("/family"),
        apiJson("/events"),
        apiJson("/relationships"),
        apiJson("/history?limit=180").catch(() => []),
      ]);
      state.world = world;
      state.economy = economy;
      state.community = community;
      state.family = family;
      state.events = events;
      state.relationships = relationships;
      state.history = history;
      state.online = true;

      if (state.worldInstance) state.worldInstance.updateState(world, economy, community);
      updateChrome();
      if (state.view !== "world") renderActiveView();
    } catch {
      state.online = false;
      updateChrome();
      if (!state.world && state.view !== "settings") renderActiveView();
    }
  }

  async function refreshConversations() {
    if (state.convoLoading) return;
    state.convoLoading = true;
    state.convoError = "";
    try {
      const params = new URLSearchParams();
      params.set("limit", String(state.convoLimit));
      params.set("offset", "0");
      if (state.convoCategory && state.convoCategory !== "all") params.set("category", state.convoCategory);
      if (state.convoCitizen !== "all") params.set("citizen_id", state.convoCitizen);
      if (state.convoMood !== "all") params.set("mood", state.convoMood);
      if (state.convoSearch.trim()) params.set("q", state.convoSearch.trim());
      const data = await apiJson(`/conversations?${params.toString()}`);
      state.convoData = data;
      state.convoLastSync = new Date();
    } catch (e) {
      state.convoError = e.message || "Failed to load conversations.";
    } finally {
      state.convoLoading = false;
      if (state.view === "conversations") renderActiveView();
    }
  }

  async function runDiagnostics() {
    const eps = ["/world", "/economy", "/community", "/family", "/events", "/relationships", "/conversations?limit=1", "/history?limit=5"];
    if (state.world?.citizens?.[0]) {
      const id = state.world.citizens[0].id;
      eps.push(`/citizens/${id}/memories`, `/citizens/${id}/employment`);
    }
    const out = [];
    for (const ep of eps) {
      try { const { ms } = await apiFetch(ep); out.push({ endpoint: ep, ok: true, ms, note: "200 OK" }); }
      catch (e) { out.push({ endpoint: ep, ok: false, ms: e.ms || 0, note: e.message }); }
    }
    state.apiHealth = out;
    if (state.view === "settings") renderActiveView();
  }

  // ==================== CHROME & NAVIGATION ====================
  function buildNavItems(activeId, isDrawer = false) {
    const living = state.world ? state.world.citizens.filter(c => c.stage !== "deceased").length : null;
    const convCount = state.convoData?.counts?.all || 0;
    return VIEWS.map(v => {
      let badge = "";
      if (v.id === "citizens" && living != null) badge = `<span class="nav-badge">${living}</span>`;
      if (v.id === "conversations" && convCount > 0) badge = `<span class="nav-badge">${convCount}</span>`;
      if (v.id === "activity" && state.events.length) badge = `<span class="nav-badge">${state.events.length}</span>`;
      return `<button type="button" class="nav-item ${v.id === activeId ? "active" : ""}" data-nav="${v.id}" ${isDrawer ? 'data-drawer-nav="1"' : ""}>
        ${window.icon(v.icon, "", 18)}<span>${esc(v.label)}</span>${badge}
      </button>`;
    }).join("");
  }

  function updateChrome() {
    const sn = $("#sidebar-nav"), dn = $("#drawer-nav");
    if (sn) sn.innerHTML = buildNavItems(state.view, false);
    if (dn) dn.innerHTML = buildNavItems(state.view, true);

    const vm = VIEWS.find(v => v.id === state.view) || VIEWS[0];
    if ($("#topbar-title")) $("#topbar-title").textContent = vm.label;
    document.querySelectorAll(".bottom-nav-btn[data-nav]").forEach(b => b.classList.toggle("active", b.dataset.nav === state.view));

    const t = state.world?.time;
    const clk = $("#topbar-clock");
    if (clk) {
      if (t) {
        const dot = !state.online ? "offline" : (state.world.paused ? "paused" : "");
        clk.innerHTML = `<span class="status-dot ${dot}"></span><strong>Y${t.year} · D${t.day}</strong><span class="clock-extra">${String(t.hour).padStart(2, "0")}:00 · ${esc(t.season)}</span>${state.world.paused ? '<span class="badge badge-amber clock-paused-label" style="padding:0.06rem 0.4rem">Paused</span>' : ""}`;
      } else {
        clk.innerHTML = `<span class="status-dot offline"></span><span>Connecting…</span>`;
      }
    }

    const ss = $("#sidebar-status");
    if (ss && t) {
      const dot = !state.online ? "offline" : (state.world.paused ? "paused" : "");
      ss.innerHTML = `<div class="sim-status-row"><span style="display:flex;align-items:center;gap:.45rem;font-weight:700"><span class="status-dot ${dot}"></span>${!state.online ? "Offline" : state.world.paused ? "Paused" : `Live · ${state.world.speed}x`}</span><span class="badge badge-green">${esc(t.season)}</span></div><div class="sim-status-row text-muted tabular"><span>Year ${t.year} · Day ${t.day}</span><span>${String(t.hour).padStart(2, "0")}:00</span></div>`;
    }

    const wp = $("#world-hud-status");
    if (wp && t && state.economy) {
      const living = state.world.citizens.filter(c => c.stage !== "deceased").length;
      wp.innerHTML = `<span><strong>Y${t.year} · D${t.day}</strong> ${String(t.hour).padStart(2, "0")}:00</span><span>${window.icon(t.is_night ? "moon" : "sun", "", 14)} ${esc(t.season)}</span><span>${window.icon("users", "", 14)} ${living}</span><span>${window.icon("wheat", "", 14)} ${fmtInt(state.economy.food)}</span><span>${window.icon("home", "", 14)} ${state.economy.houses}</span>`;
    }
  }

  function navigate(viewId, push = true) {
    if (!VIEWS.some(v => v.id === viewId)) viewId = "overview";
    state.view = viewId;
    if (push && location.hash !== `#${viewId}`) history.pushState(null, "", `#${viewId}`);
    const host = $("#view-host"), wl = $("#world-persistent-view"), cr = $("#content-view-root");
    const isW = viewId === "world";
    host.classList.toggle("is-world-view", isW);
    wl.classList.toggle("hidden", !isW);
    cr.classList.toggle("hidden", isW);
    if (isW) {
      ensureWorld3D();
      state.worldInstance?.setActive(true);
    } else {
      state.worldInstance?.setActive(false);
      if (viewId === "conversations" && !state.convoLastSync) refreshConversations();
      renderActiveView();
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    updateChrome();
  }

  // ==================== 3D WORLD ====================
  function ensureWorld3D() {
    if (state.worldInstance) return;
    const wrap = $("#world-canvas-wrap"), layer = $("#world-labels-layer");
    if (!wrap || !layer || !window.GenesisWorld3D) return;
    state.worldInstance = window.GenesisWorld3D.create(wrap, layer, {
      getPrefs: () => state.prefs,
      onSelectCitizen: (c, isF) => { state.selectedWorldCitizen = c; state.followingWorldCitizen = isF; renderWorldCitizenPanel(); },
      onFollowChange: (isF) => {
        state.followingWorldCitizen = isF;
        const b = $("#world-follow-btn");
        if (b) { b.classList.toggle("btn-primary", isF); b.innerHTML = `${window.icon("target", "", 15)}<span>${isF ? "Following" : "Follow"}</span>`; }
      },
    });
    if (state.worldInstance && state.world && state.economy) state.worldInstance.updateState(state.world, state.economy, state.community);
  }

  function renderWorldCitizenPanel() {
    const panel = $("#world-citizen-panel"), hint = $("#world-hint");
    if (!panel) return;
    const c = state.selectedWorldCitizen;
    if (!c) { panel.hidden = true; if (hint) hint.hidden = false; return; }
    if (hint) hint.hidden = true;
    panel.hidden = false;
    const act = activityInfo(c);
    panel.innerHTML = `
      <div style="display:flex;align-items:center;gap:.72rem">
        ${avatarHtml(c, 50)}
        <div style="min-width:0;flex:1">
          <strong style="display:block;font-family:var(--font-display);font-size:1.02rem">${esc(c.name)}</strong>
          <span class="text-muted" style="font-size:.78rem">Age ${c.age} · ${esc(c.stage)} · ${esc(locationFor(c))}</span>
        </div>
        <button type="button" class="btn btn-icon btn-sm" id="world-panel-close" aria-label="Close">${window.icon("close", "", 16)}</button>
      </div>
      <div class="citizen-pills">
        <span class="badge ${act.badge}">${window.icon(act.icon, "", 12)}${esc(act.label)}</span>
        <span class="badge">${esc(c.job || "No job")}</span>
        <span class="badge badge-amber">$${num(c.money, 1)}</span>
      </div>
      <div class="citizen-meters">
        <div class="meter-row"><span class="meter-label">Health</span><span class="meter-val">${Math.round(c.health)}%</span><div class="meter-track"><div class="meter-fill ${meterTone(c.health)}" style="width:${c.health}%"></div></div></div>
        <div class="meter-row"><span class="meter-label">Happy</span><span class="meter-val">${Math.round(c.happiness)}%</span><div class="meter-track"><div class="meter-fill ${meterTone(c.happiness)}" style="width:${c.happiness}%"></div></div></div>
      </div>
      <div style="display:flex;gap:.45rem;flex-wrap:wrap">
        <button type="button" class="btn btn-sm ${state.followingWorldCitizen ? "btn-primary" : ""}" id="world-follow-btn">${window.icon("target", "", 15)}<span>${state.followingWorldCitizen ? "Following" : "Follow"}</span></button>
        <button type="button" class="btn btn-sm" data-open-profile="${c.id}">${window.icon("citizens", "", 15)}<span>Profile</span></button>
        <button type="button" class="btn btn-sm" data-filter-convo="${c.id}">${window.icon("conversations", "", 15)}<span>தமிழ்</span></button>
      </div>`;
    $("#world-panel-close")?.addEventListener("click", () => state.worldInstance?.selectCitizen(null, false));
    $("#world-follow-btn")?.addEventListener("click", () => state.worldInstance?.setFollow(!state.followingWorldCitizen));
  }

  // ==================== SVG LINE CHARTS (Real /history data) ====================
  function lineChartSvg(series, labels, height = 180) {
    const allVals = series.flatMap(s => s.values);
    if (!allVals.length || allVals.length < 2 || series[0].values.length < 2) {
      return `<div class="empty-state" style="padding:1.5rem"><h3>Collecting Daily History</h3><p>Daily snapshots are recorded automatically in SQLite as simulation days progress.</p></div>`;
    }
    const maxV = Math.max(...allVals, 1);
    const minV = Math.min(...allVals, 0);
    const span = Math.max(maxV - minV, 1);
    const W = 560, H = height, padL = 42, padR = 14, padT = 14, padB = 26;
    const iw = W - padL - padR, ih = H - padT - padB;
    const yTicks = [0, 0.5, 1].map(f => {
      const val = Math.round(minV + span * f);
      const y = padT + ih - f * ih;
      return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e5ebe7" stroke-width="1"/><text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="#65796f" font-size="11">${val}</text>`;
    }).join("");
    const paths = series.map(s => {
      const pts = s.values.map((v, i) => {
        const x = padL + (i / Math.max(s.values.length - 1, 1)) * iw;
        const y = padT + ih - ((v - minV) / span) * ih;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(" ");
      const areaPts = `${padL},${padT + ih} ${pts} ${W - padR},${padT + ih}`;
      return `${s.area ? `<polygon points="${areaPts}" fill="${s.color}" opacity="0.1"/>` : ""}<polyline fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${pts}"/>`;
    }).join("");
    const xFirst = labels[0] || "", xLast = labels[labels.length - 1] || "";
    const xTicks = `<text x="${padL}" y="${H - 6}" fill="#65796f" font-size="11">${esc(xFirst)}</text><text x="${W - padR}" y="${H - 6}" text-anchor="end" fill="#65796f" font-size="11">${esc(xLast)}</text>`;
    return `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Time-series chart">${yTicks}${paths}${xTicks}</svg>
      <div class="chart-legend">${series.map(s => `<span><span class="legend-dot" style="background:${s.color}"></span>${esc(s.label)}</span>`).join("")}</div>`;
  }

  // ==================== VIEWS ====================
  function renderActiveView() {
    const root = $("#content-view-root");
    if (!root) return;
    if (!state.world && state.view !== "settings") {
      root.innerHTML = state.online
        ? `<div class="empty-state"><h3>Loading GENESIS…</h3><p>Synchronizing live simulation data.</p></div>`
        : `<div class="notice error">${window.icon("alert")}<div><strong>Server unreachable.</strong> Retrying connection to the GENESIS backend…</div></div>`;
      return;
    }
    const map = { overview: renderOverview, citizens: renderCitizens, conversations: renderConversations, activity: renderActivity, family: renderFamilyTree, economy: renderEconomy, community: renderCommunity, settings: renderSettings };
    if (map[state.view]) { root.innerHTML = map[state.view](); bindViewHandlers(state.view, root); }
  }

  function renderOverview() {
    const w = state.world, e = state.economy, s = state.community, t = w.time;
    const all = w.citizens, living = all.filter(c => c.stage !== "deceased");
    const births = all.filter(c => c.parent_a != null).length;
    const deaths = all.length - living.length;
    const totalJobs = Object.values(e.jobs || {}).reduce((a, b) => a + b, 0);
    const actCounts = {};
    for (const c of living) { const info = activityInfo(c); actCounts[info.label] = (actCounts[info.label] || 0) + 1; }

    const hist = state.history;
    const hLabels = hist.map(h => `Y${h.year} D${h.doy}`);

    const stats = [
      { label: "Total Population", val: all.length, foot: `${births} born · ${all.length - births} arrivals`, icon: "users", tone: "sky" },
      { label: "Living Citizens", val: living.length, foot: `Cap ${e.housing_capacity} residents`, icon: "heart", tone: "green" },
      { label: "Births", val: births, foot: `Gen depth ${Math.max(1, ...all.map(c => c.generation))}`, icon: "baby", tone: "green" },
      { label: "Deaths", val: deaths, foot: deaths ? "Recorded in archive" : "None so far", icon: "skull", tone: deaths ? "rose" : "teal" },
      { label: "Food Supply", val: fmtInt(e.food), foot: `Price $${num(e.food_price, 2)} · ${e.meals_missed} missed`, icon: "wheat", tone: "amber" },
      { label: "Houses", val: e.houses, foot: `${Math.round(e.wood)} wood stored`, icon: "home", tone: "sky" },
      { label: "Jobs Filled", val: totalJobs, foot: `${Object.keys(e.jobs || {}).length} professions`, icon: "briefcase", tone: "teal" },
      { label: "Treasury", val: `$${fmtInt(e.treasury)}`, foot: `Citizens hold $${fmtInt(e.citizen_money)}`, icon: "economy", tone: "amber" },
    ];

    return `<div class="view-section">
      <section class="sim-hero">
        <div>
          <h1 style="display:flex;align-items:center;gap:.55rem;flex-wrap:wrap">
            <span>GENESIS Civilization</span>
            <span class="badge ${w.paused ? "badge-amber" : "badge-green"}">${w.paused ? "Paused" : `Running · ${w.speed}x`}</span>
          </h1>
          <div class="sim-hero-meta">
            <span class="badge">${window.icon("clock", "", 13)} Year ${t.year} · Day ${t.day} · ${String(t.hour).padStart(2, "0")}:00</span>
            <span class="badge badge-sky">${window.icon(t.is_night ? "moon" : "sun", "", 13)} ${esc(t.season)} · ${t.is_night ? "Night" : "Daylight"}</span>
            <span class="badge badge-amber">${window.icon("crown", "", 13)} Leader: ${esc(citizenName(s.leader))}</span>
            <span class="badge badge-teal">${window.icon("sparkles", "", 13)} Knowledge ${num(e.knowledge, 1)}</span>
          </div>
        </div>
        <div class="sim-hero-actions">
          <button type="button" class="btn btn-primary" data-nav="world">${window.icon("world", "", 17)}<span>Explore 3D World</span></button>
          <button type="button" class="btn" data-nav="conversations">${window.icon("conversations", "", 17)}<span class="ta-text">தமிழ் உரையாடல்கள்</span></button>
        </div>
      </section>

      <section class="stats-grid" aria-label="Civilization statistics">
        ${stats.map(st => `<article class="stat-card"><div class="stat-top"><span>${esc(st.label)}</span><span class="stat-icon ${st.tone}">${window.icon(st.icon, "", 16)}</span></div><div class="stat-value">${esc(st.val)}</div><div class="stat-foot">${esc(st.foot)}</div></article>`).join("")}
      </section>

      <div class="quick-grid">
        <button type="button" class="quick-link" data-nav="world">${window.icon("world", "text-green", 18)}<span>3D Village</span></button>
        <button type="button" class="quick-link" data-nav="citizens">${window.icon("citizens", "text-sky", 18)}<span>Citizen Profiles</span></button>
        <button type="button" class="quick-link" data-nav="conversations">${window.icon("conversations", "text-green", 18)}<span>Tamil Chats</span></button>
        <button type="button" class="quick-link" data-nav="family">${window.icon("family", "text-amber", 18)}<span>Family Tree</span></button>
        <button type="button" class="quick-link" data-nav="economy">${window.icon("economy", "text-amber", 18)}<span>Economy</span></button>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-header"><div class="card-title-group">${window.icon("users", "", 18)}<div><h2>Population Growth</h2><p class="card-subtitle">Real daily snapshots from GET /history (${hist.length} days)</p></div></div></div>
          ${lineChartSvg([
            { label: "Total Population", color: "#0284c7", values: hist.map(h => h.population), area: true },
            { label: "Living", color: "#16a34a", values: hist.map(h => h.living) },
            { label: "Births", color: "#f59e0b", values: hist.map(h => h.births) },
          ], hLabels)}
        </section>
        <section class="card">
          <div class="card-header"><div class="card-title-group">${window.icon("wheat", "", 18)}<div><h2>Resource Trends</h2><p class="card-subtitle">Food stock, public treasury & citizen money</p></div></div></div>
          ${lineChartSvg([
            { label: "Food Stock", color: "#16a34a", values: hist.map(h => h.food), area: true },
            { label: "Treasury ($)", color: "#d97706", values: hist.map(h => h.treasury) },
            { label: "Citizen Money ($)", color: "#0284c7", values: hist.map(h => h.citizen_money) },
          ], hLabels)}
        </section>
      </div>

      <div class="grid-asymmetric">
        <section class="card">
          <div class="card-header">
            <div class="card-title-group">${window.icon("activity", "", 18)}<div><h2>Citizen Activity Summary</h2><p class="card-subtitle">Live status right now</p></div></div>
            <button type="button" class="btn btn-sm" data-nav="activity"><span>Live Activity</span></button>
          </div>
          <div class="chip-row" style="margin-bottom:.85rem">
            ${Object.entries(actCounts).sort((a, b) => b[1] - a[1]).map(([lbl, cnt]) => `<span class="badge badge-green">${esc(lbl)} · ${cnt}</span>`).join("")}
          </div>
          <div class="stack-sm">
            ${living.slice(0, 6).map(c => {
              const info = activityInfo(c);
              return `<button type="button" class="pair-item" data-open-profile="${c.id}">
                ${avatarHtml(c, 38)}
                <div style="flex:1;min-width:0"><strong style="display:block;font-size:.9rem">${esc(c.name)} <span class="text-muted" style="font-weight:400">· ${c.age}y</span></strong><span class="text-muted" style="font-size:.77rem">${esc(locationFor(c))} · ${esc(c.job || "No job")}</span></div>
                <span class="badge ${info.badge}">${window.icon(info.icon, "", 12)}${esc(info.label)}</span>
              </button>`;
            }).join("")}
          </div>
        </section>

        <section class="card">
          <div class="card-header"><div class="card-title-group">${window.icon("clock", "", 18)}<div><h2>Recent Events</h2><p class="card-subtitle">Latest milestones from GET /events</p></div></div></div>
          <div class="event-list">
            ${state.events.slice(0, 7).map(ev => {
              const m = eventMeta(ev.kind);
              return `<div class="event-item"><span class="event-icon">${window.icon(m.icon, "", 16)}</span><div class="event-body"><strong>${esc(ev.detail)}</strong><span><span class="badge ${m.badge}" style="padding:.06rem .42rem">${esc(m.label)}</span>${esc(simDateTime(ev.hour))}</span></div></div>`;
            }).join("") || `<p class="text-muted">No events recorded yet.</p>`}
          </div>
        </section>
      </div>
    </div>`;
  }

  function renderCitizens() {
    const all = state.world.citizens;
    const jobs = [...new Set(all.map(c => c.job).filter(Boolean))].sort();
    const q = state.citizenSearch.trim().toLowerCase();
    let list = all.filter(c => {
      if (state.citizenFilter === "living" && c.stage === "deceased") return false;
      if (state.citizenFilter === "deceased" && c.stage !== "deceased") return false;
      if (state.citizenFilter === "adults" && (c.stage === "deceased" || c.age < 18)) return false;
      if (state.citizenFilter === "youth" && (c.stage === "deceased" || c.age >= 18)) return false;
      if (state.citizenFilter === "elders" && c.stage !== "elder") return false;
      if (state.citizenFilter.startsWith("job:") && c.job !== state.citizenFilter.slice(4)) return false;
      if (q && !`${c.name} ${c.job || ""} ${c.stage} ${c.activity} ${locationFor(c)}`.toLowerCase().includes(q)) return false;
      return true;
    });
    list.sort((a, b) => {
      if (state.citizenSort === "name") return a.name.localeCompare(b.name);
      if (state.citizenSort === "age") return b.age - a.age;
      if (state.citizenSort === "health") return b.health - a.health;
      if (state.citizenSort === "happiness") return b.happiness - a.happiness;
      if (state.citizenSort === "money") return b.money - a.money;
      if (state.citizenSort === "generation") return a.generation - b.generation || a.id - b.id;
      return a.id - b.id;
    });
    const filters = [
      { id: "all", label: `All (${all.length})` },
      { id: "living", label: `Living (${all.filter(c => c.stage !== "deceased").length})` },
      { id: "adults", label: "Adults" },
      { id: "youth", label: "Youth" },
      { id: "elders", label: "Elders" },
      ...jobs.map(j => ({ id: `job:${j}`, label: j[0].toUpperCase() + j.slice(1) })),
    ];
    return `<div class="view-section">
      <div class="page-head">
        <div><h1>Citizens</h1><p>Explore stylized villagers with matching portraits, professions, life stages, and full profiles.</p></div>
        <span class="badge badge-green">${list.length} shown</span>
      </div>
      <div class="card-flat stack-sm">
        <div class="toolbar">
          <div class="search-wrap">${window.icon("search", "", 16)}<input type="search" id="citizen-search" value="${esc(state.citizenSearch)}" placeholder="Search by name, profession, location…"></div>
          <select id="citizen-sort" aria-label="Sort citizens">
            <option value="id" ${state.citizenSort === "id" ? "selected" : ""}>Sort: Arrival</option>
            <option value="name" ${state.citizenSort === "name" ? "selected" : ""}>Sort: Name</option>
            <option value="age" ${state.citizenSort === "age" ? "selected" : ""}>Sort: Age</option>
            <option value="health" ${state.citizenSort === "health" ? "selected" : ""}>Sort: Health</option>
            <option value="happiness" ${state.citizenSort === "happiness" ? "selected" : ""}>Sort: Happiness</option>
            <option value="money" ${state.citizenSort === "money" ? "selected" : ""}>Sort: Wealth</option>
          </select>
        </div>
        <div class="chip-row">${filters.map(f => `<button type="button" class="chip ${state.citizenFilter === f.id ? "active" : ""}" data-citizen-filter="${esc(f.id)}">${esc(f.label)}</button>`).join("")}</div>
      </div>
      <div class="citizens-grid">
        ${list.map(c => {
          const act = activityInfo(c);
          const topTraits = Object.entries(c.traits || {}).sort((a, b) => b[1] - a[1]).slice(0, 4);
          return `<button type="button" class="citizen-card ${c.stage === "deceased" ? "deceased" : ""}" data-open-profile="${c.id}">
            <div class="citizen-card-head">
              ${avatarHtml(c, 50)}
              <div class="citizen-card-title">
                <strong>${esc(c.name)} ${state.community?.leader === c.id ? window.icon("crown", "text-amber", 15) : ""}</strong>
                <span>Age ${c.age} · ${esc(c.stage)} · ${esc(c.gender)} · Gen ${c.generation}</span>
              </div>
              <span class="badge badge-amber">$${num(c.money, 0)}</span>
            </div>
            <div class="citizen-pills">
              <span class="badge ${act.badge}">${window.icon(act.icon, "", 12)}${esc(act.label)}</span>
              <span class="badge">${esc(c.job || "No job")}</span>
              <span class="badge badge-sky">${window.icon("mapPin", "", 11)}${esc(locationFor(c))}</span>
            </div>
            <div class="citizen-meters">
              <div class="meter-row"><span class="meter-label">Health</span><span class="meter-val">${Math.round(c.health)}%</span><div class="meter-track"><div class="meter-fill ${meterTone(c.health)}" style="width:${c.health}%"></div></div></div>
              <div class="meter-row"><span class="meter-label">Happiness</span><span class="meter-val">${Math.round(c.happiness)}%</span><div class="meter-track"><div class="meter-fill ${meterTone(c.happiness)}" style="width:${c.happiness}%"></div></div></div>
            </div>
            <div class="trait-mini-grid">${topTraits.map(([k, v]) => `<span class="trait-chip">${esc(k.slice(0, 6))} <b>${Math.round(v * 100)}</b></span>`).join("")}</div>
          </button>`;
        }).join("")}
      </div>
    </div>`;
  }

  // ---------- CITIZEN PROFILE MODAL ----------
  async function openCitizenProfile(cid) {
    const dialog = $("#profile-dialog"), c = citizenMap().get(cid);
    if (!dialog || !c) return;
    const act = activityInfo(c), routine = routineHours(c);
    const fam = state.family.find(f => f.id === cid) || { parents: [], children: [], partners: [] };
    const rels = state.relationships.filter(r => r.a_id === cid || r.b_id === cid);
    const skills = Object.entries(c.skills || {}).sort((a, b) => b[1] - a[1]);
    const goals = deriveGoals(c);
    const pChip = (id, tag = "") => {
      const p = citizenMap().get(id); if (!p) return "";
      return `<button type="button" class="person-link-chip" data-open-profile="${id}">${avatarHtml(p, 26)}<span>${esc(p.name)}</span>${tag ? `<span class="badge" style="padding:.06rem .38rem">${esc(tag)}</span>` : ""}</button>`;
    };

    dialog.innerHTML = `
      <div class="modal-header">
        <div style="display:flex;align-items:center;gap:.9rem;min-width:0">
          ${avatarHtml(c, 68)}
          <div style="min-width:0">
            <h1 id="profile-dialog-title" style="font-size:1.3rem;display:flex;align-items:center;gap:.45rem;flex-wrap:wrap">
              ${esc(c.name)} ${state.community?.leader === c.id ? `<span class="badge badge-amber">${window.icon("crown", "", 12)}Leader</span>` : ""}
            </h1>
            <p class="text-secondary" style="font-size:.85rem">Age ${c.age} · ${esc(c.stage)} · ${esc(c.gender)} · Generation ${c.generation}</p>
            <div class="citizen-pills" style="margin-top:.4rem">
              <span class="badge ${act.badge}">${window.icon(act.icon, "", 12)}${esc(act.label)}</span>
              <span class="badge badge-sky">${window.icon("mapPin", "", 12)}${esc(locationFor(c))}</span>
              <span class="badge">${esc(c.job || "No job")}</span>
              <span class="badge badge-amber">$${num(c.money, 2)}</span>
            </div>
          </div>
        </div>
        <form method="dialog"><button class="btn btn-icon btn-sm" aria-label="Close profile" autofocus>${window.icon("close", "", 18)}</button></form>
      </div>
      <div class="modal-body">
        <section>
          <h3 style="margin-bottom:.55rem">Vitals & Needs</h3>
          <div class="trait-bars">
            ${[["Health", c.health, meterTone(c.health)], ["Happiness", c.happiness, meterTone(c.happiness)], ["Energy", c.energy, meterTone(c.energy)], ["Hunger (lower better)", c.hunger, meterTone(c.hunger, true)], ["Social need", c.social, meterTone(c.social, true)], ["Education", c.education, "sky"]].map(([l, v, t]) =>
              `<div class="meter-row"><span class="meter-label">${esc(l)}</span><span class="meter-val">${Math.round(v)}%</span><div class="meter-track"><div class="meter-fill ${t}" style="width:${Math.min(100, Math.max(0, v))}%"></div></div></div>`).join("")}
          </div>
        </section>
        <section>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:.5rem;margin-bottom:.5rem;flex-wrap:wrap">
            <h3>Active Goals & Routine</h3>
            <span class="badge">Wake ${String(routine.wake).padStart(2, "0")}:00 · Bed ${String(routine.bed).padStart(2, "0")}:00</span>
          </div>
          <div class="link-chip-row">${goals.map(g => `<span class="badge badge-${g.tone}">${esc(g.label)}</span>`).join("")}</div>
        </section>
        <section>
          <h3 style="margin-bottom:.55rem">Personality Traits</h3>
          <div class="trait-bars">${Object.entries(c.traits || {}).map(([k, v]) => `<div class="meter-row"><span class="meter-label" style="text-transform:capitalize">${esc(k)}</span><span class="meter-val">${Math.round(v * 100)}</span><div class="meter-track"><div class="meter-fill teal" style="width:${Math.round(v * 100)}%"></div></div></div>`).join("")}</div>
        </section>
        <section>
          <h3 style="margin-bottom:.55rem">Skills</h3>
          ${skills.length ? `<div class="trait-bars">${skills.map(([k, v]) => `<div class="meter-row"><span class="meter-label" style="text-transform:capitalize">${esc(k)}</span><span class="meter-val">${num(v, 1)}</span><div class="meter-track"><div class="meter-fill amber" style="width:${Math.min(100, v)}%"></div></div></div>`).join("")}</div>` : `<p class="text-muted" style="font-size:.84rem">No recorded skills yet.</p>`}
        </section>
        <section>
          <h3 style="margin-bottom:.55rem">Employment History</h3>
          <div id="profile-employment"><p class="text-muted" style="font-size:.84rem">Loading…</p></div>
        </section>
        <section>
          <h3 style="margin-bottom:.55rem">Family History</h3>
          <div class="stack-sm">
            ${fam.parents.length ? `<div><span class="text-muted" style="font-size:.78rem">Parents:</span><div class="link-chip-row" style="margin-top:.28rem">${fam.parents.map(id => pChip(id)).join("")}</div></div>` : ""}
            ${fam.partners.length ? `<div><span class="text-muted" style="font-size:.78rem">Partners:</span><div class="link-chip-row" style="margin-top:.28rem">${fam.partners.map(p => pChip(p.id, p.bond)).join("")}</div></div>` : ""}
            ${fam.children.length ? `<div><span class="text-muted" style="font-size:.78rem">Children:</span><div class="link-chip-row" style="margin-top:.28rem">${fam.children.map(id => pChip(id)).join("")}</div></div>` : ""}
            ${!fam.parents.length && !fam.partners.length && !fam.children.length ? `<p class="text-muted" style="font-size:.84rem">Founder or newcomer with no direct family recorded yet.</p>` : ""}
          </div>
        </section>
        <section>
          <h3 style="margin-bottom:.55rem">Relationships (${rels.length})</h3>
          ${rels.length ? `<div class="stack-sm">${rels.map(r => {
            const otherId = r.a_id === cid ? r.b_id : r.a_id;
            return `<div class="card-subtle"><div style="display:flex;align-items:center;justify-content:space-between;gap:.5rem;margin-bottom:.4rem;flex-wrap:wrap">${pChip(otherId)}<span class="badge badge-green">${esc(r.stage)} · ${r.talks} talks</span></div><div class="citizen-meters"><div class="meter-row"><span class="meter-label">Affection</span><span class="meter-val">${Math.round(r.affection)}</span><div class="meter-track"><div class="meter-fill" style="width:${r.affection}%"></div></div></div><div class="meter-row"><span class="meter-label">Trust</span><span class="meter-val">${Math.round(r.trust)}</span><div class="meter-track"><div class="meter-fill sky" style="width:${r.trust}%"></div></div></div></div></div>`;
          }).join("")}</div>` : `<p class="text-muted" style="font-size:.84rem">No relationships yet.</p>`}
        </section>
        <section>
          <h3 style="margin-bottom:.55rem">Recent Tamil Conversations</h3>
          <div id="profile-convos"><p class="text-muted" style="font-size:.84rem">Loading Tamil transcripts…</p></div>
        </section>
        <section>
          <h3 style="margin-bottom:.55rem">Memories</h3>
          <div id="profile-memories"><p class="text-muted" style="font-size:.84rem">Loading memories…</p></div>
        </section>
      </div>
      <div class="modal-footer">
        ${c.stage !== "deceased" ? `<button type="button" class="btn" id="profile-world-btn">${window.icon("mapPin", "", 16)}<span>Locate in 3D World</span></button>` : ""}
        <button type="button" class="btn" id="profile-convo-btn">${window.icon("conversations", "", 16)}<span>All Tamil Chats</span></button>
        <form method="dialog"><button class="btn btn-primary">Done</button></form>
      </div>`;

    if (!dialog.open) dialog.showModal();
    dialog.querySelectorAll("[data-open-profile]").forEach(el => el.addEventListener("click", () => openCitizenProfile(Number(el.dataset.openProfile))));
    $("#profile-world-btn")?.addEventListener("click", () => {
      dialog.close(); navigate("world");
      setTimeout(() => state.worldInstance?.selectCitizen(cid, true), 140);
    });
    $("#profile-convo-btn")?.addEventListener("click", () => {
      dialog.close(); state.convoCitizen = String(cid); state.convoCategory = "all"; navigate("conversations"); refreshConversations();
    });

    // Load live employment history, Tamil conversations, and memories in parallel
    Promise.all([
      apiJson(`/citizens/${cid}/employment`).catch(() => []),
      apiJson(`/conversations?citizen_id=${cid}&limit=4`).catch(() => ({ items: [] })),
      apiJson(`/citizens/${cid}/memories`).catch(() => []),
    ]).then(([emp, convs, mems]) => {
      const empEl = $("#profile-employment");
      if (empEl) {
        empEl.innerHTML = emp.length
          ? `<div class="event-list">${emp.map(x => `<div class="event-item"><span class="event-icon">${window.icon("briefcase", "", 16)}</span><div class="event-body"><strong style="text-transform:capitalize">${esc(x.job)}</strong><span>${esc(simDateFromDay(x.start_day))} → ${x.end_day != null ? esc(simDateFromDay(x.end_day)) : "Present"}</span></div></div>`).join("")}</div>`
          : `<p class="text-muted" style="font-size:.84rem">${c.job ? `Currently working as ${esc(c.job)} (history recorded from today onward).` : "No employment history yet."}</p>`;
      }
      const cEl = $("#profile-convos");
      if (cEl) {
        cEl.innerHTML = convs.items?.length
          ? convs.items.map(cv => `<div class="card-subtle stack-sm" style="margin-bottom:.5rem"><div class="flex-wrap" style="justify-content:space-between;font-size:.75rem"><strong>${esc(cv.participant_a_ta)} & ${esc(cv.participant_b_ta)}</strong><span class="text-muted">${esc(simDateTime(cv.hour))}</span></div><div class="ta-text" style="font-size:.88rem">${cv.messages.slice(0, 2).map(m => `<div><strong>${esc(m.speaker_name_ta)}:</strong> ${esc(m.text)}</div>`).join("")}</div></div>`).join("")
          : `<p class="text-muted" style="font-size:.84rem">No Tamil transcripts recorded yet.</p>`;
      }
      const mEl = $("#profile-memories");
      if (mEl) {
        mEl.innerHTML = mems.length
          ? `<div class="event-list">${mems.slice(0, 12).map(m => `<div class="event-item"><span class="event-icon">${window.icon(m.mood > 0 ? "smile" : "alert", "", 16)}</span><div class="event-body"><strong>${esc(m.text)}</strong><span><span class="badge ${m.mood > 0 ? "badge-green" : "badge-rose"}" style="padding:.05rem .4rem">${m.mood > 0 ? "Positive" : "Tense"}</span>${esc(simDateTime(m.hour))}</span></div></div>`).join("")}</div>`
          : `<p class="text-muted" style="font-size:.84rem">No memories yet.</p>`;
      }
    });
  }

  // ---------- TAMIL CONVERSATION CENTER ----------
  function renderConversations() {
    const allCitizens = state.world.citizens;
    const byId = citizenMap();
    const { items, total, counts } = state.convoData;
    const cats = [
      { id: "all", label: "All", ta: "அனைத்தும்", n: counts.all || 0 },
      { id: "friends", label: "Friends", ta: "நண்பர்கள்", n: counts.friends || 0 },
      { id: "family", label: "Family", ta: "குடும்பம்", n: counts.family || 0 },
      { id: "work", label: "Work", ta: "வேலை", n: counts.work || 0 },
      { id: "disagreements", label: "Disagreements", ta: "கருத்து வேறுபாடு", n: counts.disagreements || 0 },
      { id: "recent", label: "Recent (72h)", ta: "சமீபத்தியவை", n: counts.recent || 0 },
    ];

    return `<div class="view-section">
      <div class="page-head">
        <div>
          <h1 class="ta-text">தமிழ் உரையாடல் மையம்</h1>
          <p>Real persistent multi-turn spoken Tamil conversations shaped by personality, relationships, memories, jobs, needs, and seasons.</p>
        </div>
        <div class="flex-wrap">
          <button type="button" class="btn btn-sm ${state.prefs.convoAutoRefresh ? "btn-primary" : ""}" id="convo-auto-btn">${window.icon(state.prefs.convoAutoRefresh ? "pause" : "play", "", 14)}<span>Auto: ${state.prefs.convoAutoRefresh ? "On" : "Off"}</span></button>
          <button type="button" class="btn btn-sm" id="convo-refresh-btn" ${state.convoLoading ? "disabled" : ""}>${window.icon("refresh", "", 14)}<span>${state.convoLoading ? "Syncing…" : "Refresh"}</span></button>
        </div>
      </div>

      <div class="card-flat stack-sm">
        <div class="toolbar">
          <div class="search-wrap">${window.icon("search", "", 16)}<input type="search" id="convo-search" value="${esc(state.convoSearch)}" placeholder="தமிழ் உரையாடலில் தேடுங்கள்… / Search messages"></div>
          <select id="convo-citizen-filter" aria-label="Filter by citizen">
            <option value="all">All Citizens</option>
            ${allCitizens.map(c => `<option value="${c.id}" ${state.convoCitizen === String(c.id) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
          </select>
          <select id="convo-mood-filter" aria-label="Filter by mood">
            <option value="all" ${state.convoMood === "all" ? "selected" : ""}>All Moods</option>
            <option value="positive" ${state.convoMood === "positive" ? "selected" : ""}>Positive</option>
            <option value="tense" ${state.convoMood === "tense" ? "selected" : ""}>Tense</option>
          </select>
        </div>
        <div class="chip-row" role="tablist">
          ${cats.map(ch => `<button type="button" class="chip ${state.convoCategory === ch.id ? "active" : ""}" data-convo-cat="${ch.id}"><span>${esc(ch.label)}</span><span class="chip-count">${ch.n}</span></button>`).join("")}
        </div>
      </div>

      ${state.convoError ? `<div class="notice error">${window.icon("alert")}<div><strong>Error loading conversations:</strong> ${esc(state.convoError)}</div></div>` : ""}

      <div class="convo-feed">
        ${state.convoLoading && !items.length
          ? `<div class="empty-state"><h3>Loading Tamil Conversations…</h3><p>Reading persistent multi-turn records from GET /conversations.</p></div>`
          : items.length ? items.map(cv => {
            const a = byId.get(cv.participant_a), b = byId.get(cv.participant_b);
            const catLabel = CATEGORY_TA[cv.category] || cv.category;
            return `<article class="convo-card">
              <div class="convo-meta">
                <div class="flex-wrap" style="gap:.45rem">
                  <span class="avatar-stack">${avatarHtml(a, 34)}${avatarHtml(b, 34)}</span>
                  <button type="button" style="font-weight:700;color:var(--text-primary)" data-open-profile="${cv.participant_a}">${esc(cv.participant_a_ta)} <span class="text-muted" style="font-weight:400">(${esc(cv.participant_a_name)})</span></button>
                  <span>&amp;</span>
                  <button type="button" style="font-weight:700;color:var(--text-primary)" data-open-profile="${cv.participant_b}">${esc(cv.participant_b_ta)} <span class="text-muted" style="font-weight:400">(${esc(cv.participant_b_name)})</span></button>
                </div>
                <div class="flex-wrap" style="gap:.35rem">
                  <span class="badge ${cv.mood < 0 ? "badge-rose" : "badge-green"}">${cv.mood < 0 ? "கருத்து வேறுபாடு" : "நல்லுறவு"}</span>
                  <span class="badge badge-sky">${esc(catLabel)}</span>
                  <span class="badge">${esc(cv.topic_ta)}</span>
                  <span class="tabular">${esc(simDateTime(cv.hour))}</span>
                </div>
              </div>
              <div class="convo-bubbles">
                ${(cv.messages || []).map(m => {
                  const sp = byId.get(m.speaker_id);
                  const isRight = m.speaker_id === cv.participant_b;
                  const isTense = m.emotion === "tense" || cv.mood < 0;
                  return `<div class="bubble-row ${isRight ? "right" : ""} ${isTense ? "tense" : ""}">
                    ${avatarHtml(sp, 36)}
                    <div class="bubble">
                      <span class="bubble-speaker">
                        <span>${esc(m.speaker_name_ta)}</span>
                        <span class="bubble-emotion">· ${esc(EMOTION_TA[m.emotion] || m.emotion)}</span>
                      </span>
                      <div>${esc(m.text)}</div>
                    </div>
                  </div>`;
                }).join("")}
              </div>
            </article>`;
          }).join("") + (total > items.length ? `<div class="flex-wrap" style="justify-content:center;padding:.5rem 0"><button type="button" class="btn" id="convo-load-more">Show more (${total - items.length} remaining)</button></div>` : "")
          : `<div class="empty-state"><h3>இன்னும் உரையாடல்கள் இல்லை</h3><p>No stored Tamil conversations match your current filter yet. As citizens socialize, multi-turn Tamil transcripts appear here automatically.</p></div>`}
      </div>
    </div>`;
  }

  // ---------- LIVE ACTIVITY ----------
  function renderActivity() {
    const living = state.world.citizens.filter(c => c.stage !== "deceased");
    const q = state.activitySearch.trim().toLowerCase();
    const buckets = {};
    for (const c of living) { const a = activityInfo(c); buckets[a.key] = (buckets[a.key] || 0) + 1; }
    const fc = living.filter(c => {
      const a = activityInfo(c);
      if (!["all", "life", "relationship", "society", "economy"].includes(state.activityFilter) && a.key !== state.activityFilter) return false;
      return !q || `${c.name} ${a.label} ${c.job || ""} ${locationFor(c)}`.toLowerCase().includes(q);
    });
    const fe = state.events.filter(ev => {
      const m = eventMeta(ev.kind);
      if (["life", "relationship", "society", "economy"].includes(state.activityFilter) && m.cat !== state.activityFilter) return false;
      return !q || `${ev.detail} ${ev.kind} ${m.label}`.toLowerCase().includes(q);
    });
    const chips = [
      { id: "all", label: "All" },
      { id: "walking", label: `Walking (${buckets.walking || 0})` },
      { id: "farming", label: `Farming (${buckets.farming || 0})` },
      { id: "building", label: `Building (${buckets.building || 0})` },
      { id: "working", label: `Working (${buckets.working || 0})` },
      { id: "learning", label: `Learning (${buckets.learning || 0})` },
      { id: "talking", label: `Talking (${buckets.talking || 0})` },
      { id: "life", label: "Births & Life" },
      { id: "relationship", label: "Relationships" },
      { id: "society", label: "Governance" },
      { id: "economy", label: "Business & School" },
    ];
    return `<div class="view-section">
      <div class="page-head"><div><h1>Live Activity</h1><p>Real-time citizen actions and chronological world events.</p></div><span class="badge badge-green">${living.length} active · ${state.events.length} events</span></div>
      <div class="card-flat stack-sm">
        <div class="search-wrap">${window.icon("search", "", 16)}<input type="search" id="activity-search" value="${esc(state.activitySearch)}" placeholder="Filter live actions or events…"></div>
        <div class="chip-row">${chips.map(ch => `<button type="button" class="chip ${state.activityFilter === ch.id ? "active" : ""}" data-act-filter="${ch.id}">${esc(ch.label)}</button>`).join("")}</div>
      </div>
      <div class="grid-2">
        <section class="card">
          <div class="card-header"><div class="card-title-group">${window.icon("zap", "", 18)}<div><h2>Right Now</h2><p class="card-subtitle">Live citizen positions & actions</p></div></div></div>
          <div class="event-list">
            ${fc.map(c => { const i = activityInfo(c); return `<button type="button" class="event-item" style="text-align:start;width:100%" data-open-profile="${c.id}"><span class="event-icon">${window.icon(i.icon, "", 16)}</span><div class="event-body"><strong>${esc(c.name)} — ${esc(i.label)}</strong><span><span class="badge ${i.badge}" style="padding:.06rem .42rem">${esc(locationFor(c))}</span>Health ${Math.round(c.health)}% · Happy ${Math.round(c.happiness)}%</span></div></button>`; }).join("") || `<p class="text-muted">No matching citizens.</p>`}
          </div>
        </section>
        <section class="card">
          <div class="card-header"><div class="card-title-group">${window.icon("clock", "", 18)}<div><h2>World Event Timeline</h2><p class="card-subtitle">Actual simulation milestones from /events</p></div></div></div>
          <div class="event-list">
            ${fe.map(ev => { const m = eventMeta(ev.kind); return `<div class="event-item"><span class="event-icon">${window.icon(m.icon, "", 16)}</span><div class="event-body"><strong>${esc(ev.detail)}</strong><span><span class="badge ${m.badge}" style="padding:.06rem .42rem">${esc(m.label)}</span>${esc(simDateTime(ev.hour))}</span></div></div>`; }).join("") || `<p class="text-muted">No matching events.</p>`}
          </div>
        </section>
      </div>
    </div>`;
  }

  // ---------- FAMILY TREE ----------
  function renderFamilyTree() {
    const byId = citizenMap(), gens = new Map();
    for (const f of state.family) { if (!gens.has(f.generation)) gens.set(f.generation, []); gens.get(f.generation).push(f); }
    const sortedGens = [...gens.keys()].sort((a, b) => a - b);
    for (const g of sortedGens) {
      const list = gens.get(g), m = new Map(list.map(x => [x.id, x])), seen = new Set(), ord = [];
      for (const f of list) {
        if (seen.has(f.id)) continue; seen.add(f.id); ord.push(f);
        for (const p of f.partners || []) if (m.has(p.id) && !seen.has(p.id)) { seen.add(p.id); ord.push(m.get(p.id)); }
      }
      gens.set(g, ord);
    }
    return `<div class="view-section">
      <div class="page-head">
        <div><h1>Family Tree</h1><p>Generations, parent-child lineages, and partnerships.</p></div>
        <div class="flex-wrap">
          <button type="button" class="btn btn-icon btn-sm" id="tree-zoom-out" aria-label="Zoom out">${window.icon("minus", "", 16)}</button>
          <span class="badge tabular" id="tree-zoom-val">${Math.round(state.treeZoom * 100)}%</span>
          <button type="button" class="btn btn-icon btn-sm" id="tree-zoom-in" aria-label="Zoom in">${window.icon("plus", "", 16)}</button>
          <button type="button" class="btn btn-sm" id="tree-zoom-reset">Reset</button>
        </div>
      </div>
      <div class="tree-viewport"><div class="tree-stage" id="tree-stage" style="transform:scale(${state.treeZoom})">
        <svg class="tree-svg" id="tree-svg" aria-hidden="true"></svg>
        ${sortedGens.map(g => `<div class="gen-row"><span class="gen-label">Generation ${g} · ${gens.get(g).length}</span><div class="gen-nodes">
          ${gens.get(g).map(f => {
            const c = byId.get(f.id) || { id: f.id, name: f.name, gender: "male", age: "?", stage: "adult" };
            const sub = f.partners.length ? f.partners.map(p => `${p.bond}: ${citizenName(p.id)}`).join(", ") : (f.parents.length ? `Parents: ${f.parents.map(citizenName).join(" & ")}` : "Founder / Arrival");
            return `<button type="button" class="tree-node ${c.stage === "deceased" ? "deceased" : ""}" data-tree-id="${f.id}" data-open-profile="${f.id}">${avatarHtml(c, 38)}<div style="min-width:0"><strong>${esc(f.name)}</strong><span>${esc(c.stage)} · ${c.age}y</span><span style="color:var(--green-700);font-weight:600;max-width:140px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub)}</span></div></button>`;
          }).join("")}
        </div></div>`).join("")}
      </div></div>
    </div>`;
  }

  function drawFamilyLines() {
    const stage = $("#tree-stage"), svg = $("#tree-svg");
    if (!stage || !svg) return;
    const scale = state.treeZoom || 1, sr = stage.getBoundingClientRect(), pos = new Map();
    stage.querySelectorAll("[data-tree-id]").forEach(el => {
      const r = el.getBoundingClientRect();
      pos.set(Number(el.dataset.treeId), {
        cx: (r.left - sr.left + r.width / 2) / scale, top: (r.top - sr.top) / scale, bottom: (r.bottom - sr.top) / scale,
        midY: (r.top - sr.top + r.height / 2) / scale, left: (r.left - sr.left) / scale, right: (r.right - sr.left) / scale,
      });
    });
    const paths = [], done = new Set();
    for (const f of state.family) {
      for (const p of f.partners) {
        const k = [f.id, p.id].sort((a, b) => a - b).join("-"); if (done.has(k)) continue; done.add(k);
        const a = pos.get(f.id), b = pos.get(p.id); if (!a || !b) continue;
        const l = a.cx <= b.cx ? a : b, r = a.cx <= b.cx ? b : a;
        if (r.left - l.right < 48) {
          paths.push(`<line x1="${l.right}" y1="${l.midY}" x2="${r.left}" y2="${r.midY}" stroke="#d97706" stroke-width="2.4" stroke-dasharray="4 3"/><circle cx="${(l.right + r.left) / 2}" cy="${l.midY}" r="3.8" fill="#d97706"/>`);
        } else {
          paths.push(`<path d="M${a.cx} ${a.top} Q ${(a.cx + b.cx) / 2} ${Math.min(a.top, b.top) - 16} ${b.cx} ${b.top}" fill="none" stroke="#d97706" stroke-width="2" stroke-dasharray="5 4"/>`);
        }
      }
      for (const chId of f.children) {
        const par = pos.get(f.id), ch = pos.get(chId); if (!par || !ch) continue;
        const my = (par.bottom + ch.top) / 2;
        paths.push(`<path d="M${par.cx} ${par.bottom} C ${par.cx} ${my}, ${ch.cx} ${my}, ${ch.cx} ${ch.top}" fill="none" stroke="#16a34a" stroke-width="2" opacity="0.72"/>`);
      }
    }
    svg.setAttribute("viewBox", `0 0 ${stage.scrollWidth} ${stage.scrollHeight}`);
    svg.style.width = `${stage.scrollWidth}px`; svg.style.height = `${stage.scrollHeight}px`;
    svg.innerHTML = paths.join("");
  }

  // ---------- ECONOMY ----------
  function renderEconomy() {
    const e = state.economy, s = state.community, living = state.world.citizens.filter(c => c.stage !== "deceased");
    const jobs = Object.entries(e.jobs || {}).sort((a, b) => b[1] - a[1]), maxJ = Math.max(1, ...jobs.map(x => x[1]));
    const farmers = living.filter(c => c.job === "farmer");
    const prod = farmers.reduce((acc, c) => acc + 2.5 * (1 + (c.skills?.farmer || 0) / 100) * (1 + (e.knowledge || 0) / 1000) * 6, 0);
    const cons = living.length * 2.1;
    const totalMoney = (e.treasury || 0) + (e.citizen_money || 0), tPct = totalMoney > 0 ? (e.treasury / totalMoney) * 100 : 0;
    const hist = state.history, hLabels = hist.map(h => `Y${h.year} D${h.doy}`);

    return `<div class="view-section">
      <div class="page-head"><div><h1>Economy</h1><p>Food balance, closed-loop money supply, jobs, salaries, businesses, and historical trends.</p></div><span class="badge badge-amber">Supply $${num(totalMoney, 2)}</span></div>
      <section class="stats-grid">
        <article class="stat-card"><div class="stat-top"><span>Food Stock</span><span class="stat-icon green">${window.icon("wheat", "", 16)}</span></div><div class="stat-value">${fmtInt(e.food)}</div><div class="stat-foot">Price $${num(e.food_price, 2)}/meal</div></article>
        <article class="stat-card"><div class="stat-top"><span>Treasury</span><span class="stat-icon amber">${window.icon("economy", "", 16)}</span></div><div class="stat-value">$${fmtInt(e.treasury)}</div><div class="stat-foot">${Math.round(tPct)}% of supply</div></article>
        <article class="stat-card"><div class="stat-top"><span>Citizen Wealth</span><span class="stat-icon sky">${window.icon("users", "", 16)}</span></div><div class="stat-value">$${fmtInt(e.citizen_money)}</div><div class="stat-foot">Tax ${Math.round((s.tax || 0) * 100)}%/day</div></article>
        <article class="stat-card"><div class="stat-top"><span>Housing</span><span class="stat-icon teal">${window.icon("home", "", 16)}</span></div><div class="stat-value">${e.houses} / ${e.housing_capacity}</div><div class="stat-foot">${Math.round(e.wood)} wood</div></article>
      </section>
      <div class="grid-2">
        <section class="card">
          <div class="card-header"><div class="card-title-group">${window.icon("wheat", "", 18)}<div><h2>Food Production vs Consumption</h2><p class="card-subtitle">Estimated daily balance</p></div></div><span class="badge ${prod - cons >= 0 ? "badge-green" : "badge-rose"}">${prod - cons >= 0 ? "+" : ""}${num(prod - cons, 1)}/day</span></div>
          <div class="stack-md">
            <div class="meter-row"><span class="meter-label">Production (${farmers.length} farmers)</span><span class="meter-val text-green">+${num(prod, 1)}</span><div class="meter-track"><div class="meter-fill" style="width:${Math.min(100, (prod / Math.max(prod, cons, 1)) * 100)}%"></div></div></div>
            <div class="meter-row"><span class="meter-label">Consumption (${living.length} living)</span><span class="meter-val text-amber">-${num(cons, 1)}</span><div class="meter-track"><div class="meter-fill amber" style="width:${Math.min(100, (cons / Math.max(prod, cons, 1)) * 100)}%"></div></div></div>
          </div>
        </section>
        <section class="card">
          <div class="card-header"><div class="card-title-group">${window.icon("briefcase", "", 18)}<div><h2>Jobs & Hourly Wages</h2><p class="card-subtitle">$2.00/hr base · $2.50/hr owners</p></div></div></div>
          ${jobs.length ? `<div class="bar-chart">${jobs.map(([j, n]) => `<div class="bar-item"><span style="text-transform:capitalize;font-weight:600">${esc(j)}</span><div class="bar-bg"><div class="bar-fg" style="width:${(n / maxJ) * 100}%"></div></div><span class="tabular" style="font-weight:700">${n}</span></div>`).join("")}</div>` : `<p class="text-muted">No active jobs yet.</p>`}
        </section>
      </div>
      <div class="grid-2">
        <section class="card">
          <div class="card-header"><div class="card-title-group">${window.icon("activity", "", 18)}<div><h2>Food & Treasury History</h2><p class="card-subtitle">Real persisted daily snapshots</p></div></div></div>
          ${lineChartSvg([{ label: "Food", color: "#16a34a", values: hist.map(h => h.food), area: true }, { label: "Treasury", color: "#d97706", values: hist.map(h => h.treasury) }], hLabels)}
        </section>
        <section class="card">
          <div class="card-header"><div class="card-title-group">${window.icon("store", "", 18)}<div><h2>Businesses (${(s.businesses || []).length})</h2><p class="card-subtitle">Owner-run enterprises</p></div></div></div>
          ${(s.businesses || []).length ? `<div class="stack-sm">${s.businesses.map(b => { const o = citizenMap().get(b.owner); return `<button type="button" class="pair-item" data-open-profile="${b.owner}">${avatarHtml(o, 36)}<div style="flex:1"><strong style="display:block;text-transform:capitalize">${esc(b.kind)} Enterprise</strong><span class="text-muted" style="font-size:.76rem">Owner: ${esc(o?.name || b.owner)} · ${esc(simDateFromDay(b.founded_day))}</span></div><span class="badge badge-amber">$2.50/hr</span></button>`; }).join("")}</div>` : `<p class="text-muted">No businesses opened yet.</p>`}
        </section>
      </div>
    </div>`;
  }

  // ---------- COMMUNITY ----------
  function renderCommunity() {
    const s = state.community, e = state.economy, t = state.world.time;
    const living = state.world.citizens.filter(c => c.stage !== "deceased");
    const adults = living.filter(c => c.age >= 18), youth = living.filter(c => c.age >= 5 && c.age < 18);
    const leader = citizenMap().get(s.leader);
    const rels = [...state.relationships].sort((a, b) => (b.bond ? 1 : 0) - (a.bond ? 1 : 0) || b.affection - a.affection);

    return `<div class="view-section">
      <div class="page-head"><div><h1>Community & Governance</h1><p>Elections, taxes, school, friend circles, and relationships.</p></div></div>
      <section class="stats-grid">
        <article class="stat-card"><div class="stat-top"><span>Leader</span><span class="stat-icon amber">${window.icon("crown", "", 16)}</span></div><div class="stat-value" style="font-size:1.35rem">${esc(leader ? leader.name : "None yet")}</div><div class="stat-foot">${adults.length}/${GOVERNANCE_MIN_ADULTS} adults</div></article>
        <article class="stat-card"><div class="stat-top"><span>Tax Rate</span><span class="stat-icon sky">${window.icon("shield", "", 16)}</span></div><div class="stat-value">${Math.round((s.tax || 0) * 100)}%</div><div class="stat-foot">Yearly vote on day 180</div></article>
        <article class="stat-card"><div class="stat-top"><span>Village School</span><span class="stat-icon green">${window.icon("graduation", "", 16)}</span></div><div class="stat-value">${s.school ? "Built" : "Pending"}</div><div class="stat-foot">${s.school ? "Active" : `${Math.round(e.wood)}/150 wood · ${youth.length}/3 youth`}</div></article>
        <article class="stat-card"><div class="stat-top"><span>Founding Day</span><span class="stat-icon teal">${window.icon("sparkles", "", 16)}</span></div><div class="stat-value">${365 - (t.day % 365)}d</div><div class="stat-foot">Annual festival</div></article>
      </section>
      <section class="card">
        <div class="card-header"><div class="card-title-group">${window.icon("heart", "", 18)}<div><h2>Relationships (${rels.length})</h2><p class="card-subtitle">Affection, trust, talks, and conflicts</p></div></div></div>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>Citizens</th><th>Stage</th><th>Affection</th><th>Trust</th><th>Talks</th><th>Conflicts</th></tr></thead><tbody>
          ${rels.map(r => { const a = citizenMap().get(r.a_id), b = citizenMap().get(r.b_id); return `<tr><td><div class="flex-wrap" style="gap:.38rem"><span class="avatar-stack">${avatarHtml(a, 28)}${avatarHtml(b, 28)}</span><strong>${esc(a?.name || r.a_id)} &amp; ${esc(b?.name || r.b_id)}</strong></div></td><td><span class="badge ${r.bond === "married" ? "badge-green" : r.bond === "partner" ? "badge-amber" : "badge-sky"}">${esc(r.stage)}</span></td><td style="min-width:110px"><div class="meter-row"><span class="meter-val">${Math.round(r.affection)}</span><div class="meter-track"><div class="meter-fill" style="width:${r.affection}%"></div></div></div></td><td style="min-width:110px"><div class="meter-row"><span class="meter-val">${Math.round(r.trust)}</span><div class="meter-track"><div class="meter-fill sky" style="width:${r.trust}%"></div></div></div></td><td class="tabular">${r.talks}</td><td class="tabular ${r.conflicts ? "text-rose" : "text-muted"}">${r.conflicts}</td></tr>`; }).join("")}
        </tbody></table></div>
      </section>
    </div>`;
  }

  // ---------- SETTINGS ----------
  function renderSettings() {
    const p = state.prefs;
    return `<div class="view-section">
      <div class="page-head"><div><h1>Settings & Controls</h1><p>Founder admin actions, 3D performance toggles, and live API health diagnostics.</p></div></div>
      <div class="grid-2">
        <section class="card">
          <div class="card-header"><div class="card-title-group">${window.icon("shield", "", 18)}<div><h2>Founder Admin Controls</h2><p class="card-subtitle">Protected by X-Admin-Token</p></div></div></div>
          <div class="stack-md">
            <div class="field"><label for="admin-token-input">Founder Token</label><div style="display:flex;gap:.45rem"><input id="admin-token-input" type="password" value="${esc(state.adminToken)}" placeholder="GENESIS_ADMIN_TOKEN" style="flex:1"><button type="button" class="btn btn-icon" id="toggle-token-vis" aria-label="Toggle visibility">${window.icon("eye", "", 17)}</button></div></div>
            <div class="flex-wrap">
              <button type="button" class="btn btn-amber" id="ctrl-pause">${window.icon("pause", "", 16)}<span>Pause</span></button>
              <button type="button" class="btn btn-primary" id="ctrl-resume">${window.icon("play", "", 16)}<span>Resume</span></button>
              <select id="ctrl-speed" aria-label="Speed"><option value="">Set speed…</option><option value="1">1x (1 week = 1 yr)</option><option value="7">7x</option><option value="30">30x</option><option value="100">100x</option><option value="365">365x</option></select>
            </div>
            <div style="border-top:1px solid var(--border-subtle);padding-top:.85rem">
              <h3 style="margin-bottom:.5rem">Add Unrelated Newcomer</h3>
              <div class="form-row">
                <div class="field"><label for="newcomer-name">Name</label><input id="newcomer-name" type="text" maxlength="40" placeholder="e.g. Selvi"></div>
                <div class="field" style="flex:0 1 130px"><label for="newcomer-gender">Gender</label><select id="newcomer-gender"><option value="female">female</option><option value="male">male</option></select></div>
                <button type="button" class="btn btn-primary" id="newcomer-add">${window.icon("plus", "", 16)}<span>Add</span></button>
              </div>
            </div>
            <div style="border-top:1px solid var(--border-subtle);padding-top:.85rem" class="flex-wrap">
              <button type="button" class="btn" id="world-save-btn">${window.icon("download", "", 16)}<span>Save World (.db)</span></button>
              <label class="btn" style="cursor:pointer">${window.icon("upload", "", 16)}<span>Load Save</span><input type="file" id="world-load-input" accept=".db" class="sr-only"></label>
            </div>
            <div id="admin-feedback" aria-live="polite"></div>
          </div>
        </section>
        <section class="card">
          <div class="card-header"><div class="card-title-group">${window.icon("settings", "", 18)}<div><h2>Display & 3D Performance</h2><p class="card-subtitle">Tuned for smooth Android rendering</p></div></div></div>
          <div class="stack-sm">
            <div class="field"><label for="pref-refresh">Auto-Refresh Interval</label><select id="pref-refresh"><option value="5" ${p.refreshSec === 5 ? "selected" : ""}>5 seconds</option><option value="10" ${p.refreshSec === 10 ? "selected" : ""}>10 seconds (Recommended)</option><option value="30" ${p.refreshSec === 30 ? "selected" : ""}>30 seconds</option><option value="0" ${p.refreshSec === 0 ? "selected" : ""}>Manual</option></select></div>
            <div class="toggle-row"><div><strong>Citizen Name Labels</strong><div class="text-muted" style="font-size:.78rem">Show floating names in 3D World</div></div><input type="checkbox" class="switch-input" data-pref="showCitizenLabels" ${p.showCitizenLabels ? "checked" : ""}></div>
            <div class="toggle-row"><div><strong>Building Labels</strong><div class="text-muted" style="font-size:.78rem">Show landmark names</div></div><input type="checkbox" class="switch-input" data-pref="showBuildingLabels" ${p.showBuildingLabels ? "checked" : ""}></div>
            <div class="toggle-row"><div><strong>Activity Indicators</strong><div class="text-muted" style="font-size:.78rem">Status dots & action text</div></div><input type="checkbox" class="switch-input" data-pref="showActivity" ${p.showActivity ? "checked" : ""}></div>
            <div class="toggle-row"><div><strong>High-Quality Shadows</strong><div class="text-muted" style="font-size:.78rem">Disable on older phones for higher FPS</div></div><input type="checkbox" class="switch-input" data-pref="highQuality" ${p.highQuality ? "checked" : ""}></div>
            <div class="toggle-row"><div><strong>Seasonal Weather</strong><div class="text-muted" style="font-size:.78rem">Rain, snow & blossom particles</div></div><input type="checkbox" class="switch-input" data-pref="weather" ${p.weather ? "checked" : ""}></div>
          </div>
        </section>
      </div>
      <section class="card">
        <div class="card-header"><div class="card-title-group">${window.icon("database", "", 18)}<div><h2>API Health Diagnostics</h2><p class="card-subtitle">Probe all live backend endpoints</p></div></div><button type="button" class="btn btn-sm" id="run-diag-btn">${window.icon("refresh", "", 14)}<span>Test Endpoints</span></button></div>
        ${state.apiHealth.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Endpoint</th><th>Status</th><th>Latency</th><th>Detail</th></tr></thead><tbody>${state.apiHealth.map(r => `<tr><td><code>${esc(r.endpoint)}</code></td><td><span class="badge ${r.ok ? "badge-green" : "badge-rose"}">${r.ok ? "Healthy" : "Error"}</span></td><td class="tabular">${r.ms} ms</td><td class="text-muted">${esc(r.note)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="text-muted">Click "Test Endpoints" to check live API health.</p>`}
      </section>
    </div>`;
  }

  // ==================== EVENT BINDING ====================
  function bindViewHandlers(view, root) {
    root.querySelectorAll("[data-nav]").forEach(el => el.addEventListener("click", () => navigate(el.dataset.nav)));
    root.querySelectorAll("[data-open-profile]").forEach(el => el.addEventListener("click", () => openCitizenProfile(Number(el.dataset.openProfile))));

    if (view === "citizens") {
      $("#citizen-search", root)?.addEventListener("input", e => { state.citizenSearch = e.target.value; const pos = e.target.selectionStart; renderActiveView(); const i = $("#citizen-search"); if (i) { i.focus(); i.setSelectionRange(pos, pos); } });
      $("#citizen-sort", root)?.addEventListener("change", e => { state.citizenSort = e.target.value; renderActiveView(); });
      root.querySelectorAll("[data-citizen-filter]").forEach(b => b.addEventListener("click", () => { state.citizenFilter = b.dataset.citizenFilter; renderActiveView(); }));
    }
    if (view === "conversations") {
      $("#convo-refresh-btn", root)?.addEventListener("click", () => refreshConversations());
      $("#convo-auto-btn", root)?.addEventListener("click", () => { state.prefs.convoAutoRefresh = !state.prefs.convoAutoRefresh; savePrefs(); scheduleTimers(); renderActiveView(); });
      let sTimer = null;
      $("#convo-search", root)?.addEventListener("input", e => { state.convoSearch = e.target.value; state.convoLimit = 20; clearTimeout(sTimer); sTimer = setTimeout(() => refreshConversations(), 260); });
      $("#convo-citizen-filter", root)?.addEventListener("change", e => { state.convoCitizen = e.target.value; state.convoLimit = 20; refreshConversations(); });
      $("#convo-mood-filter", root)?.addEventListener("change", e => { state.convoMood = e.target.value; state.convoLimit = 20; refreshConversations(); });
      $("#convo-load-more", root)?.addEventListener("click", () => { state.convoLimit += 20; refreshConversations(); });
      root.querySelectorAll("[data-convo-cat]").forEach(b => b.addEventListener("click", () => { state.convoCategory = b.dataset.convoCat; state.convoLimit = 20; refreshConversations(); }));
    }
    if (view === "activity") {
      $("#activity-search", root)?.addEventListener("input", e => { state.activitySearch = e.target.value; const pos = e.target.selectionStart; renderActiveView(); const i = $("#activity-search"); if (i) { i.focus(); i.setSelectionRange(pos, pos); } });
      root.querySelectorAll("[data-act-filter]").forEach(b => b.addEventListener("click", () => { state.activityFilter = b.dataset.actFilter; renderActiveView(); }));
    }
    if (view === "family") {
      const upd = z => { state.treeZoom = Math.max(0.55, Math.min(1.5, z)); $("#tree-stage").style.transform = `scale(${state.treeZoom})`; $("#tree-zoom-val").textContent = `${Math.round(state.treeZoom * 100)}%`; requestAnimationFrame(drawFamilyLines); };
      $("#tree-zoom-in", root)?.addEventListener("click", () => upd(state.treeZoom + 0.15));
      $("#tree-zoom-out", root)?.addEventListener("click", () => upd(state.treeZoom - 0.15));
      $("#tree-zoom-reset", root)?.addEventListener("click", () => upd(1));
      requestAnimationFrame(() => requestAnimationFrame(drawFamilyLines));
    }
    if (view === "settings") {
      const ti = $("#admin-token-input", root), fb = $("#admin-feedback", root);
      const showFb = (msg, ok = true) => { if (fb) fb.innerHTML = `<div class="notice ${ok ? "success" : "error"}">${window.icon(ok ? "check" : "alert", "", 16)}<div>${esc(msg)}</div></div>`; toast(msg, ok ? "ok" : "err"); };
      ti?.addEventListener("input", e => { state.adminToken = e.target.value; sessionStorage.setItem("genesis_admin_token", state.adminToken); });
      $("#toggle-token-vis", root)?.addEventListener("click", () => { if (ti) ti.type = ti.type === "password" ? "text" : "password"; });
      const post = async (p, b, msg) => { try { await apiFetch(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }); showFb(msg, true); await refreshCore(); } catch (e) { showFb(e.message, false); } };
      $("#ctrl-pause", root)?.addEventListener("click", () => post("/control", { paused: true }, "Paused."));
      $("#ctrl-resume", root)?.addEventListener("click", () => post("/control", { paused: false }, "Resumed."));
      $("#ctrl-speed", root)?.addEventListener("change", e => { if (e.target.value) { post("/control", { speed: Number(e.target.value) }, `Speed set to ${e.target.value}x.`); e.target.value = ""; } });
      $("#newcomer-add", root)?.addEventListener("click", () => { const n = $("#newcomer-name", root)?.value.trim(); if (!n) return showFb("Enter a name.", false); post("/citizens", { name: n, gender: $("#newcomer-gender", root).value }, `${n} joined!`); });
      $("#world-save-btn", root)?.addEventListener("click", async () => { try { const { res } = await apiFetch("/save"); const a = document.createElement("a"); a.href = URL.createObjectURL(await res.blob()); a.download = "genesis-save.db"; a.click(); showFb("Save downloaded."); } catch (e) { showFb(e.message, false); } });
      $("#world-load-input", root)?.addEventListener("change", async e => { const f = e.target.files?.[0]; if (f && confirm(`Replace current world with ${f.name}?`)) { try { await apiFetch("/load", { method: "POST", body: f }); showFb("World loaded."); await refreshCore(); } catch (err) { showFb(err.message, false); } } e.target.value = ""; });
      $("#pref-refresh", root)?.addEventListener("change", e => { state.prefs.refreshSec = Number(e.target.value); savePrefs(); scheduleTimers(); toast("Refresh interval saved."); });
      root.querySelectorAll("[data-pref]").forEach(sw => sw.addEventListener("change", () => { state.prefs[sw.dataset.pref] = sw.checked; savePrefs(); state.worldInstance?.setPrefs(state.prefs); syncWorldTools(); }));
      $("#run-diag-btn", root)?.addEventListener("click", () => runDiagnostics());
    }
  }

  function syncWorldTools() {
    $("#world-pan-btn")?.classList.toggle("active", state.panMode);
    $("#world-labels-btn")?.classList.toggle("active", state.prefs.showCitizenLabels);
    $("#world-buildings-btn")?.classList.toggle("active", state.prefs.showBuildingLabels);
    $("#world-activity-btn")?.classList.toggle("active", state.prefs.showActivity);
  }

  function initWorldToolbar() {
    $("#world-pan-btn")?.addEventListener("click", () => { state.panMode = !state.panMode; state.worldInstance?.setPanMode(state.panMode); syncWorldTools(); toast(state.panMode ? "Pan mode active — drag to move map" : "Orbit mode active — drag to rotate"); });
    $("#world-labels-btn")?.addEventListener("click", () => { state.prefs.showCitizenLabels = !state.prefs.showCitizenLabels; savePrefs(); state.worldInstance?.setPrefs(state.prefs); syncWorldTools(); });
    $("#world-buildings-btn")?.addEventListener("click", () => { state.prefs.showBuildingLabels = !state.prefs.showBuildingLabels; savePrefs(); state.worldInstance?.setPrefs(state.prefs); syncWorldTools(); });
    $("#world-activity-btn")?.addEventListener("click", () => { state.prefs.showActivity = !state.prefs.showActivity; savePrefs(); state.worldInstance?.setPrefs(state.prefs); syncWorldTools(); });
    $("#world-audio-btn")?.addEventListener("click", () => {
      const btn = $("#world-audio-btn");
      const next = !(state.worldInstance?.isAudioEnabled?.() || false);
      const on = state.worldInstance?.setAudioEnabled?.(next) ?? false;
      btn?.classList.toggle("active", on);
      if (btn && window.icon) btn.querySelector("svg")?.replaceWith(Object.assign(document.createElement("span"), { innerHTML: window.icon(on ? "volume" : "volumeOff", "", 15) }).firstChild);
      toast(on ? "Ambient village audio enabled" : "Ambient audio muted");
    });
    const skyModes = [{ label: "Live", h: null }, { label: "Dawn", h: 6.2 }, { label: "Noon", h: 12.2 }, { label: "Sunset", h: 18.2 }, { label: "Night", h: 22.0 }];
    let skyIdx = 0;
    $("#world-sky-btn")?.addEventListener("click", () => {
      skyIdx = (skyIdx + 1) % skyModes.length;
      const mode = skyModes[skyIdx];
      state.worldInstance?.setTimePreview?.(mode.h);
      const lbl = $("#world-sky-label"); if (lbl) lbl.textContent = mode.label;
      $("#world-sky-btn")?.classList.toggle("active", mode.h != null);
      toast(mode.h == null ? "Lighting synced to live sim time" : `Lighting preview: ${mode.label}`);
    });
    $("#world-zoom-in")?.addEventListener("click", () => state.worldInstance?.zoomBy(0.84));
    $("#world-zoom-out")?.addEventListener("click", () => state.worldInstance?.zoomBy(1.18));
    $("#world-reset-btn")?.addEventListener("click", () => state.worldInstance?.resetCamera());
    $("#world-citizen-panel")?.addEventListener("click", ev => {
      const p = ev.target.closest("[data-open-profile]"); if (p) openCitizenProfile(Number(p.dataset.openProfile));
      const cv = ev.target.closest("[data-filter-convo]"); if (cv) { state.convoCitizen = String(cv.dataset.filterConvo); state.convoCategory = "all"; navigate("conversations"); refreshConversations(); }
    });
    syncWorldTools();
  }

  function initDrawer() {
    const drawer = $("#nav-drawer"), openBtns = document.querySelectorAll("[data-open-drawer]"), closeBtn = $("#drawer-close");
    if (!drawer) return;
    const scroller = drawer.querySelector(".drawer-scroller"), sheet = drawer.querySelector(".drawer-sheet");
    const open = async () => { drawer.showModal(); if (!CSS.supports("scroll-initial-target", "nearest")) { scroller.scrollTo({ left: scroller.offsetWidth, behavior: "instant" }); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); } scroller.scrollTo({ left: 0, behavior: "auto" }); };
    const close = () => scroller.scrollTo({ left: scroller.offsetWidth, behavior: "auto" });
    if (!CSS.supports("animation-timeline: scroll()")) scroller.addEventListener("scroll", () => drawer.style.setProperty("--drawer-backdrop", String(Math.max(0, Math.min(1, 1 - scroller.scrollLeft / Math.max(sheet.offsetWidth, 1))))));
    const thr = 1 / Math.max(innerWidth, 1);
    new IntersectionObserver(es => { const e = es.at(-1); if (e.intersectionRatio < thr && drawer.open) { drawer.close(); openBtns.forEach(b => b.setAttribute("aria-expanded", "false")); } if (e.intersectionRatio === 1) openBtns.forEach(b => b.setAttribute("aria-expanded", "true")); }, { root: drawer, threshold: [thr, 1] }).observe(sheet);
    openBtns.forEach(b => b.addEventListener("click", open));
    closeBtn?.addEventListener("click", close);
    drawer.addEventListener("click", e => { if (!sheet.contains(e.target)) return close(); const n = e.target.closest("[data-drawer-nav]"); if (n) { close(); navigate(n.dataset.nav); } });
    drawer.addEventListener("cancel", e => { if (e.cancelable) { e.preventDefault(); close(); } });
  }

  function scheduleTimers() {
    if (state.refreshTimer) clearInterval(state.refreshTimer);
    if (state.convoTimer) clearInterval(state.convoTimer);
    if (state.prefs.refreshSec > 0) state.refreshTimer = setInterval(refreshCore, state.prefs.refreshSec * 1000);
    if (state.prefs.convoAutoRefresh) state.convoTimer = setInterval(() => { if (state.view === "conversations") refreshConversations(); }, 10000);
  }

  function init() {
    document.body.addEventListener("click", e => { const n = e.target.closest(".sidebar [data-nav], .bottom-nav [data-nav]"); if (n) navigate(n.dataset.nav); });
    document.querySelectorAll("[data-icon]").forEach(el => { el.innerHTML = window.icon(el.dataset.icon, el.dataset.iconClass || "", Number(el.dataset.iconSize) || 18); });
    initDrawer();
    initWorldToolbar();
    const hv = location.hash.replace(/^#/, "");
    navigate(VIEWS.some(v => v.id === hv) ? hv : (window.GENESIS_DEFAULT_VIEW || "overview"), false);
    window.addEventListener("popstate", () => { const h = location.hash.replace(/^#/, ""); if (VIEWS.some(v => v.id === h)) navigate(h, false); });
    refreshCore();
    refreshConversations();
    scheduleTimers();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
