/* GENESIS — Unified Frontend Application (Zero build step, 100% real backend data) */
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

  const JOB_TRAITS = {
    farmer: "patience",
    builder: "ambition",
    doctor: "kindness",
    teacher: "extroversion",
    scientist: "intelligence",
    engineer: "intelligence",
    merchant: "confidence",
    craftsman: "creativity",
    researcher: "curiosity",
  };
  const PER_HOUSE = 4;
  const GOVERNANCE_MIN_ADULTS = 5;

  const AVATAR_PALETTES = [
    "linear-gradient(135deg,#257a55,#46b984)",
    "linear-gradient(135deg,#2d5fa8,#5596e6)",
    "linear-gradient(135deg,#9a5a2b,#d48e48)",
    "linear-gradient(135deg,#297f85,#4dc0be)",
    "linear-gradient(135deg,#8f3e62,#d46c98)",
    "linear-gradient(135deg,#5a6f2d,#8ab54a)",
    "linear-gradient(135deg,#475e8a,#6e91c9)",
    "linear-gradient(135deg,#a34c3a,#dc7760)",
  ];

  const PREFS_KEY = "genesis_ui_prefs_v1";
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
    try {
      return Object.assign({}, DEFAULT_PREFS, JSON.parse(localStorage.getItem(PREFS_KEY) || "{}"));
    } catch {
      return Object.assign({}, DEFAULT_PREFS);
    }
  }
  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs)); } catch {}
  }

  const state = {
    view: window.GENESIS_DEFAULT_VIEW || "overview",
    prefs: loadPrefs(),
    online: false,
    lastSync: null,
    world: null,
    economy: null,
    community: null,
    family: [],
    events: [],
    relationships: [],
    memoriesByCitizen: new Map(),
    historySamples: [],
    apiHealth: [],
    // filters
    citizenSearch: "",
    citizenFilter: "all",
    citizenSort: "id",
    convoCitizen: "all",
    convoPair: "all",
    convoMood: "all",
    convoKind: "all",
    convoSearch: "",
    convoLimit: 25,
    convoLoading: false,
    convoLastSync: null,
    activityFilter: "all",
    activitySearch: "",
    treeZoom: 1,
    worldInstance: null,
    selectedWorldCitizen: null,
    followingWorldCitizen: false,
    adminToken: sessionStorage.getItem("genesis_admin_token") || "",
    refreshTimer: null,
    convoTimer: null,
    drawerOpen: false,
  };

  // ==================== HELPERS ====================
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
  const num = (v, d = 0) => Number.isFinite(Number(v)) ? Number(v).toFixed(d) : "—";
  const fmtInt = (v) => Number.isFinite(Number(v)) ? Math.round(Number(v)).toLocaleString() : "—";

  function avatarStyle(c) {
    const idx = ((c?.id || 0) * 3 + (c?.gender === "female" ? 4 : 1)) % AVATAR_PALETTES.length;
    return AVATAR_PALETTES[idx];
  }
  function initials(name) {
    if (!name) return "?";
    const parts = String(name).trim().split(/[\s-]+/).filter(Boolean);
    return parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : name.slice(0, 2).toUpperCase();
  }
  function avatarHtml(c, cls = "") {
    return `<span class="avatar ${cls}" style="background:${avatarStyle(c)}" aria-hidden="true">${esc(initials(c?.name))}</span>`;
  }
  function simDateTime(hour) {
    const h = Math.max(0, Math.floor(Number(hour) || 0));
    const day = Math.floor(h / 24);
    const hod = h % 24;
    const year = Math.floor(day / 365) + 1;
    const doy = (day % 365) + 1;
    return `Year ${year} · Day ${doy} · ${String(hod).padStart(2, "0")}:00`;
  }
  function simDateFromDay(dayNum) {
    const d = Math.max(0, Math.floor(Number(dayNum) || 0));
    return `Year ${Math.floor(d / 365) + 1} · Day ${(d % 365) + 1}`;
  }
  function citizenMap() {
    const m = new Map();
    if (state.world?.citizens) {
      for (const c of state.world.citizens) m.set(c.id, c);
    }
    return m;
  }
  function citizenName(id) {
    const c = citizenMap().get(id);
    return c ? c.name : (id != null ? `#${id}` : "None");
  }
  function activityInfo(c) {
    if (c.stage === "deceased") return { key: "deceased", label: "Deceased", icon: "skull", badge: "badge-rose" };
    if (c.activity === "work" && c.job === "farmer") return { key: "farming", label: "Farming", icon: "wheat", badge: "badge-green" };
    if (c.activity === "work" && c.job === "builder") return { key: "building", label: "Building", icon: "hammer", badge: "badge-amber" };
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
    const wake = 5 + Math.round(3 * (1 - (t.ambition ?? 0.5)));
    const bed = 21 + Math.round(2 * (t.curiosity ?? 0.5));
    return { wake, bed };
  }
  function derivePriorities(c) {
    // Derived strictly from real model needs + traits (no stored goals table in backend yet)
    const items = [];
    if (c.stage === "deceased") return [{ label: "Life cycle completed", tone: "rose", score: 0 }];
    if (c.hunger > 55) items.push({ label: "Seek food (high hunger)", tone: c.hunger > 80 ? "rose" : "amber", score: c.hunger });
    if (c.energy < 45) items.push({ label: "Rest & recover energy", tone: c.energy < 20 ? "rose" : "sky", score: 100 - c.energy });
    if (c.social > 55) items.push({ label: "Socialize with community", tone: "green", score: c.social });
    if (c.age >= 5 && c.age < 18) items.push({ label: "Study & build education", tone: "sky", score: 50 + (c.traits?.curiosity || 0) * 35 });
    if (c.job) items.push({ label: `Advance ${c.job} skill (${num(c.skills?.[c.job] || 0, 1)})`, tone: "amber", score: 45 + (c.traits?.ambition || 0) * 40 });
    if (c.health < 75) items.push({ label: "Recover health", tone: "rose", score: 100 - c.health });
    if (!items.length) items.push({ label: "Maintain daily routine & explore", tone: "green", score: 40 });
    return items.sort((a, b) => b.score - a.score).slice(0, 4);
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
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(6px)";
      el.style.transition = "opacity 200ms, transform 200ms";
      setTimeout(() => el.remove(), 220);
    }, 3400);
  }

  // ==================== API CLIENT ====================
  async function apiFetch(path, opts = {}) {
    const headers = Object.assign({}, opts.headers);
    if (state.adminToken) headers["X-Admin-Token"] = state.adminToken;
    const t0 = performance.now();
    const res = await fetch(path, Object.assign({}, opts, { headers }));
    const ms = Math.round(performance.now() - t0);
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const j = await res.json();
        if (j?.detail) detail = j.detail;
      } catch {}
      const err = new Error(detail);
      err.status = res.status;
      err.ms = ms;
      throw err;
    }
    return { res, ms };
  }
  async function apiJson(path) {
    const { res } = await apiFetch(path);
    return res.json();
  }

  async function refreshCore() {
    try {
      const [world, economy, community, family, events, relationships] = await Promise.all([
        apiJson("/world"),
        apiJson("/economy"),
        apiJson("/community"),
        apiJson("/family"),
        apiJson("/events"),
        apiJson("/relationships"),
      ]);
      state.world = world;
      state.economy = economy;
      state.community = community;
      state.family = family;
      state.events = events;
      state.relationships = relationships;
      state.online = true;
      state.lastSync = new Date();

      const living = world.citizens.filter(c => c.stage !== "deceased").length;
      state.historySamples.push({
        t: Date.now(),
        label: `D${world.time.day} ${String(world.time.hour).padStart(2, "0")}:00`,
        food: economy.food,
        treasury: economy.treasury,
        citizenMoney: economy.citizen_money,
        pop: living,
      });
      if (state.historySamples.length > 36) state.historySamples.shift();

      if (state.worldInstance) {
        state.worldInstance.updateState(world, economy, community);
      }
      updateChrome();
      if (state.view !== "world") {
        if (state.view === "conversations" && state.prefs.convoAutoRefresh && !state.convoLastSync) {
          refreshConversations();
        }
        renderActiveView();
      }
    } catch (err) {
      state.online = false;
      updateChrome();
      if (state.view === "overview" && !state.world) renderActiveView();
    }
  }

  async function refreshConversations() {
    if (!state.world?.citizens?.length || state.convoLoading) return;
    state.convoLoading = true;
    if (state.view === "conversations") {
      const btn = $("#convo-refresh-btn");
      if (btn) btn.disabled = true;
    }
    try {
      const citizens = state.world.citizens;
      const chunkSize = 6;
      for (let i = 0; i < citizens.length; i += chunkSize) {
        const chunk = citizens.slice(i, i + chunkSize);
        const results = await Promise.all(
          chunk.map(c => apiJson(`/citizens/${c.id}/memories`).then(list => [c.id, list]).catch(() => [c.id, []]))
        );
        for (const [cid, list] of results) {
          state.memoriesByCitizen.set(cid, list);
        }
      }
      state.convoLastSync = new Date();
    } finally {
      state.convoLoading = false;
      if (state.view === "conversations") renderActiveView();
    }
  }

  async function runDiagnostics() {
    const endpoints = ["/world", "/economy", "/community", "/family", "/events", "/relationships"];
    if (state.world?.citizens?.[0]) endpoints.push(`/citizens/${state.world.citizens[0].id}/memories`);
    const results = [];
    for (const ep of endpoints) {
      try {
        const { ms } = await apiFetch(ep);
        results.push({ endpoint: ep, ok: true, ms, note: "200 OK" });
      } catch (e) {
        results.push({ endpoint: ep, ok: false, ms: e.ms || 0, note: e.message });
      }
    }
    state.apiHealth = results;
    if (state.view === "settings") renderActiveView();
  }

  // ==================== NAVIGATION & SHELL ====================
  function buildNavItemsHtml(activeId, isDrawer = false) {
    const living = state.world ? state.world.citizens.filter(c => c.stage !== "deceased").length : null;
    const evCount = state.events?.length || null;
    return VIEWS.map(v => {
      let badge = "";
      if (v.id === "citizens" && living != null) badge = `<span class="nav-badge">${living}</span>`;
      if (v.id === "activity" && evCount != null) badge = `<span class="nav-badge">${evCount}</span>`;
      return `<button type="button" class="nav-item ${v.id === activeId ? "active" : ""}" data-nav="${v.id}" ${isDrawer ? 'data-drawer-nav="1"' : ""}>
        ${window.icon(v.icon, "", 18)}
        <span>${esc(v.label)}</span>
        ${badge}
      </button>`;
    }).join("");
  }

  function updateChrome() {
    const sidebarNav = $("#sidebar-nav");
    const drawerNav = $("#drawer-nav");
    if (sidebarNav) sidebarNav.innerHTML = buildNavItemsHtml(state.view, false);
    if (drawerNav) drawerNav.innerHTML = buildNavItemsHtml(state.view, true);

    const viewMeta = VIEWS.find(v => v.id === state.view) || VIEWS[0];
    const titleEl = $("#topbar-title");
    if (titleEl) titleEl.textContent = viewMeta.label;

    document.querySelectorAll(".bottom-nav-btn[data-nav]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.nav === state.view);
    });

    const t = state.world?.time;
    const clockEl = $("#topbar-clock");
    if (clockEl) {
      if (t) {
        const stateDot = !state.online ? "offline" : (state.world.paused ? "paused" : "");
        clockEl.innerHTML = `<span class="status-dot ${stateDot}" aria-hidden="true"></span>
          <strong>Y${t.year} · D${t.day}</strong>
          <span class="clock-extra">${String(t.hour).padStart(2, "0")}:00 · ${esc(t.season)}</span>
          ${state.world.paused ? '<span class="badge badge-amber clock-paused-label" style="padding:0.06rem 0.38rem">Paused</span>' : ""}`;
      } else {
        clockEl.innerHTML = `<span class="status-dot ${state.online ? "" : "offline"}"></span><span>${state.online ? "Syncing…" : "Connecting…"}</span>`;
      }
    }

    const sideStatus = $("#sidebar-status");
    if (sideStatus) {
      if (t) {
        const dotCls = !state.online ? "offline" : (state.world.paused ? "paused" : "");
        const statusTxt = !state.online ? "Unreachable" : (state.world.paused ? "Paused" : `Live · ${state.world.speed}x`);
        sideStatus.innerHTML = `
          <div class="sim-status-row">
            <span style="display:flex;align-items:center;gap:.45rem;font-weight:600">
              <span class="status-dot ${dotCls}"></span>${esc(statusTxt)}
            </span>
            <span class="badge">${esc(t.season)}</span>
          </div>
          <div class="sim-status-row text-muted tabular">
            <span>Year ${t.year} · Day ${t.day}</span>
            <span>${String(t.hour).padStart(2, "0")}:00</span>
          </div>`;
      } else {
        sideStatus.innerHTML = `<div class="sim-status-row"><span class="status-dot offline"></span><span>Connecting to world…</span></div>`;
      }
    }

    // Update 3D world top pill
    const wp = $("#world-hud-status");
    if (wp && state.world && state.economy) {
      const living = state.world.citizens.filter(c => c.stage !== "deceased").length;
      wp.innerHTML = `
        <span><strong>Y${t.year} · D${t.day}</strong> ${String(t.hour).padStart(2, "0")}:00</span>
        <span>${window.icon(t.is_night ? "moon" : "sun", "", 14)} ${esc(t.season)}</span>
        <span>${window.icon("users", "", 14)} ${living}</span>
        <span>${window.icon("wheat", "", 14)} ${fmtInt(state.economy.food)}</span>
        <span>${window.icon("home", "", 14)} ${state.economy.houses}</span>
        ${state.world.paused ? '<span class="badge badge-amber clock-paused-label">Paused</span>' : ""}`;
    }
  }

  function navigate(viewId, updateHash = true) {
    if (!VIEWS.some(v => v.id === viewId)) viewId = "overview";
    state.view = viewId;
    if (updateHash && location.hash !== `#${viewId}`) {
      history.pushState(null, "", `#${viewId}`);
    }
    const host = $("#view-host");
    const worldLayer = $("#world-persistent-view");
    const contentLayer = $("#content-view-root");
    const isWorld = viewId === "world";
    host.classList.toggle("is-world-view", isWorld);
    worldLayer.classList.toggle("hidden", !isWorld);
    contentLayer.classList.toggle("hidden", isWorld);

    if (isWorld) {
      ensureWorld3D();
      if (state.worldInstance) state.worldInstance.setActive(true);
    } else {
      if (state.worldInstance) state.worldInstance.setActive(false);
      if (viewId === "conversations" && !state.convoLastSync && state.world) {
        refreshConversations();
      }
      renderActiveView();
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    updateChrome();
  }

  function jumpToCitizenInWorld(cid) {
    navigate("world");
    setTimeout(() => {
      if (state.worldInstance) state.worldInstance.selectCitizen(cid, true);
    }, 120);
  }

  // ==================== 3D WORLD INTEGRATION ====================
  function ensureWorld3D() {
    if (state.worldInstance) return;
    const container = $("#world-canvas-wrap");
    const labelsLayer = $("#world-labels-layer");
    if (!container || !labelsLayer || !window.GenesisWorld3D) return;
    state.worldInstance = window.GenesisWorld3D.create(container, labelsLayer, {
      getPrefs: () => state.prefs,
      onSelectCitizen: (c, isFollowing) => {
        state.selectedWorldCitizen = c;
        state.followingWorldCitizen = isFollowing;
        renderWorldCitizenPanel();
      },
      onFollowChange: (isFollowing) => {
        state.followingWorldCitizen = isFollowing;
        const btn = $("#world-follow-btn");
        if (btn) {
          btn.classList.toggle("active", isFollowing);
          btn.innerHTML = `${window.icon("target", "", 15)}<span>${isFollowing ? "Following" : "Follow"}</span>`;
        }
      },
    });
    if (state.worldInstance && state.world && state.economy) {
      state.worldInstance.updateState(state.world, state.economy, state.community);
    }
  }

  function renderWorldCitizenPanel() {
    const panel = $("#world-citizen-panel");
    const hint = $("#world-hint");
    if (!panel) return;
    const c = state.selectedWorldCitizen;
    if (!c) {
      panel.hidden = true;
      if (hint) hint.hidden = false;
      return;
    }
    if (hint) hint.hidden = true;
    panel.hidden = false;
    const act = activityInfo(c);
    panel.innerHTML = `
      <div style="display:flex;align-items:center;gap:.65rem">
        ${avatarHtml(c)}
        <div style="min-width:0;flex:1">
          <strong style="display:block;font-family:var(--font-display);font-size:1rem">${esc(c.name)}</strong>
          <span class="text-muted" style="font-size:.78rem">Age ${c.age} · ${esc(c.stage)} · Gen ${c.generation}</span>
        </div>
        <button type="button" class="btn btn-icon btn-sm" id="world-panel-close" aria-label="Close panel">${window.icon("close", "", 16)}</button>
      </div>
      <div class="citizen-pills">
        <span class="badge ${act.badge}">${window.icon(act.icon, "", 13)}${esc(act.label)}</span>
        <span class="badge">${esc(c.job || "No job")}</span>
        <span class="badge badge-amber">$${num(c.money, 1)}</span>
      </div>
      <div class="citizen-meters">
        <div class="meter-row"><span class="meter-label">Health</span><span class="meter-val">${Math.round(c.health)}%</span><div class="meter-track"><div class="meter-fill ${meterTone(c.health)}" style="width:${c.health}%"></div></div></div>
        <div class="meter-row"><span class="meter-label">Happiness</span><span class="meter-val">${Math.round(c.happiness)}%</span><div class="meter-track"><div class="meter-fill ${meterTone(c.happiness)}" style="width:${c.happiness}%"></div></div></div>
      </div>
      <div style="display:flex;gap:.45rem;flex-wrap:wrap">
        <button type="button" class="btn btn-sm ${state.followingWorldCitizen ? "btn-primary" : ""}" id="world-follow-btn">${window.icon("target", "", 15)}<span>${state.followingWorldCitizen ? "Following" : "Follow"}</span></button>
        <button type="button" class="btn btn-sm" data-open-profile="${c.id}">${window.icon("citizens", "", 15)}<span>Profile</span></button>
        <button type="button" class="btn btn-sm" data-filter-convo="${c.id}">${window.icon("conversations", "", 15)}<span>Chats</span></button>
      </div>`;
    $("#world-panel-close")?.addEventListener("click", () => state.worldInstance?.selectCitizen(null, false));
    $("#world-follow-btn")?.addEventListener("click", () => state.worldInstance?.setFollow(!state.followingWorldCitizen));
  }

  // ==================== VIEWS ====================
  function renderActiveView() {
    const root = $("#content-view-root");
    if (!root) return;
    if (!state.world && state.view !== "settings") {
      root.innerHTML = state.online
        ? `<div class="empty-state"><h3>Loading GENESIS World…</h3><p>Synchronizing live simulation state from backend APIs.</p></div>`
        : `<div class="notice error">${window.icon("alert")}<div><strong>Server unreachable.</strong> Unable to fetch live data from the GENESIS API. Retrying automatically…</div></div>`;
      return;
    }
    const renderers = {
      overview: renderOverview,
      citizens: renderCitizens,
      conversations: renderConversations,
      activity: renderActivity,
      family: renderFamilyTree,
      economy: renderEconomy,
      community: renderCommunity,
      settings: renderSettings,
    };
    const fn = renderers[state.view];
    if (fn) {
      root.innerHTML = fn();
      bindViewHandlers(state.view, root);
    }
  }

  // ---------- 1. OVERVIEW ----------
  function renderOverview() {
    const w = state.world, e = state.economy, s = state.community;
    const t = w.time;
    const all = w.citizens;
    const living = all.filter(c => c.stage !== "deceased");
    const births = all.filter(c => c.parent_a != null).length;
    const deaths = all.length - living.length;
    const totalJobs = Object.values(e.jobs || {}).reduce((a, b) => a + b, 0);
    const recentEvents = state.events.slice(0, 7);

    // Count real activities right now
    const actCounts = {};
    for (const c of living) {
      const info = activityInfo(c);
      actCounts[info.label] = (actCounts[info.label] || 0) + 1;
    }

    const stats = [
      { label: "Population", val: all.length, foot: `${births} born · ${all.length - births} founders/arrivals`, icon: "users", tone: "sky" },
      { label: "Living Citizens", val: living.length, foot: `Cap ${e.housing_capacity} residents`, icon: "heart", tone: "green" },
      { label: "Births", val: births, foot: `Max gen ${Math.max(1, ...all.map(c => c.generation))}`, icon: "baby", tone: "green" },
      { label: "Deaths", val: deaths, foot: deaths ? "Historical records preserved" : "Zero deaths so far", icon: "skull", tone: deaths ? "rose" : "teal" },
      { label: "Food Supply", val: fmtInt(e.food), foot: `Price $${num(e.food_price, 2)} · ${e.meals_missed} missed`, icon: "wheat", tone: "amber" },
      { label: "Houses", val: e.houses, foot: `${e.housing_capacity} slots · ${Math.round(e.wood)} wood`, icon: "home", tone: "sky" },
      { label: "Jobs Filled", val: totalJobs, foot: `${Object.keys(e.jobs || {}).length} active professions`, icon: "briefcase", tone: "teal" },
      { label: "Treasury", val: `$${fmtInt(e.treasury)}`, foot: `Citizens hold $${fmtInt(e.citizen_money)}`, icon: "economy", tone: "amber" },
    ];

    return `<div class="view-section">
      <section class="sim-hero">
        <div>
          <h1 style="display:flex;align-items:center;gap:.55rem;flex-wrap:wrap">
            <span>GENESIS Civilization</span>
            <span class="badge ${w.paused ? "badge-amber" : "badge-green"}">
              <span class="status-dot ${w.paused ? "paused" : ""}" style="width:7px;height:7px;box-shadow:none"></span>
              ${w.paused ? "Paused" : `Running · ${w.speed}x`}
            </span>
          </h1>
          <div class="sim-hero-meta">
            <span class="badge">${window.icon("clock", "", 13)} Year ${t.year} · Day ${t.day} · ${String(t.hour).padStart(2, "0")}:00</span>
            <span class="badge badge-sky">${window.icon(t.is_night ? "moon" : "sun", "", 13)} ${esc(t.season)} · ${t.is_night ? "Night" : "Daylight"}</span>
            <span class="badge badge-amber">${window.icon("crown", "", 13)} Leader: ${esc(citizenName(s.leader))}</span>
            <span class="badge">${window.icon("sparkles", "", 13)} Knowledge ${num(e.knowledge, 1)}</span>
          </div>
        </div>
        <div class="sim-hero-actions">
          <button type="button" class="btn btn-primary" data-nav="world">${window.icon("world", "", 17)}<span>Open 3D World</span></button>
          <button type="button" class="btn" data-nav="conversations">${window.icon("conversations", "", 17)}<span>Conversations</span></button>
        </div>
      </section>

      <section class="stats-grid" aria-label="Civilization statistics">
        ${stats.map(st => `
          <article class="stat-card">
            <div class="stat-top">
              <span>${esc(st.label)}</span>
              <span class="stat-icon ${st.tone}">${window.icon(st.icon, "", 16)}</span>
            </div>
            <div class="stat-value">${esc(st.val)}</div>
            <div class="stat-foot">${esc(st.foot)}</div>
          </article>`).join("")}
      </section>

      <div class="grid-asymmetric">
        <section class="card">
          <div class="card-header">
            <div class="card-title-group">
              ${window.icon("activity", "", 19)}
              <div>
                <h2>Live Society Pulse</h2>
                <p class="card-subtitle">What living citizens are doing right now</p>
              </div>
            </div>
            <button type="button" class="btn btn-sm" data-nav="activity"><span>Full Activity</span>${window.icon("arrowRight", "", 14)}</button>
          </div>
          <div class="chip-row" style="flex-wrap:wrap;margin-bottom:.9rem">
            ${Object.entries(actCounts).sort((a, b) => b[1] - a[1]).map(([lbl, cnt]) =>
              `<span class="badge badge-green">${esc(lbl)} · ${cnt}</span>`
            ).join("") || `<span class="text-muted">No living citizens active</span>`}
          </div>
          <div class="stack-sm">
            ${living.slice(0, 6).map(c => {
              const info = activityInfo(c);
              return `<button type="button" class="pair-item" data-open-profile="${c.id}">
                ${avatarHtml(c, "avatar-sm")}
                <div style="min-width:0;flex:1">
                  <strong style="display:block;font-size:.88rem">${esc(c.name)} <span class="text-muted" style="font-weight:400">· ${c.age}y</span></strong>
                  <span class="text-muted" style="font-size:.76rem">${esc(c.job || "No job")} · Health ${Math.round(c.health)}% · Happy ${Math.round(c.happiness)}%</span>
                </div>
                <span class="badge ${info.badge}">${window.icon(info.icon, "", 12)}${esc(info.label)}</span>
              </button>`;
            }).join("")}
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div class="card-title-group">
              ${window.icon("clock", "", 19)}
              <div>
                <h2>Recent Chronicles</h2>
                <p class="card-subtitle">Latest milestones from /events</p>
              </div>
            </div>
            <button type="button" class="btn btn-sm" data-nav="activity"><span>View All</span></button>
          </div>
          <div class="event-list">
            ${recentEvents.length ? recentEvents.map(ev => {
              const m = eventMeta(ev.kind);
              return `<div class="event-item">
                <span class="event-icon">${window.icon(m.icon, "", 16)}</span>
                <div class="event-body">
                  <strong>${esc(ev.detail)}</strong>
                  <span><span class="badge ${m.badge}" style="padding:0.08rem 0.42rem">${esc(m.label)}</span> ${esc(simDateTime(ev.hour))}</span>
                </div>
              </div>`;
            }).join("") : `<p class="text-muted">No events recorded yet.</p>`}
          </div>
        </section>
      </div>
    </div>`;
  }

  // ---------- 2. CITIZENS ----------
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
      if (q) {
        const hay = `${c.name} ${c.job || ""} ${c.stage} ${c.activity} gen ${c.generation}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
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
      { id: "deceased", label: "Deceased" },
      ...jobs.map(j => ({ id: `job:${j}`, label: j[0].toUpperCase() + j.slice(1) })),
    ];

    return `<div class="view-section">
      <div class="page-head">
        <div>
          <h1>Citizens</h1>
          <p>Inspect every individual's life stage, vitals, profession, personality traits, family, and recorded memories.</p>
        </div>
        <span class="badge badge-green">${list.length} shown</span>
      </div>

      <div class="card-flat stack-sm">
        <div class="toolbar">
          <div class="search-wrap">
            ${window.icon("search", "", 16)}
            <input type="search" id="citizen-search" value="${esc(state.citizenSearch)}" placeholder="Search by name, profession, stage…" aria-label="Search citizens">
          </div>
          <select id="citizen-sort" aria-label="Sort citizens">
            <option value="id" ${state.citizenSort === "id" ? "selected" : ""}>Sort: Arrival Order</option>
            <option value="name" ${state.citizenSort === "name" ? "selected" : ""}>Sort: Name</option>
            <option value="age" ${state.citizenSort === "age" ? "selected" : ""}>Sort: Age (Oldest)</option>
            <option value="health" ${state.citizenSort === "health" ? "selected" : ""}>Sort: Health</option>
            <option value="happiness" ${state.citizenSort === "happiness" ? "selected" : ""}>Sort: Happiness</option>
            <option value="money" ${state.citizenSort === "money" ? "selected" : ""}>Sort: Wealth</option>
            <option value="generation" ${state.citizenSort === "generation" ? "selected" : ""}>Sort: Generation</option>
          </select>
        </div>
        <div class="chip-row" role="tablist" aria-label="Filter citizens">
          ${filters.map(f => `<button type="button" class="chip ${state.citizenFilter === f.id ? "active" : ""}" data-citizen-filter="${esc(f.id)}">${esc(f.label)}</button>`).join("")}
        </div>
      </div>

      ${list.length ? `<div class="citizens-grid">
        ${list.map(c => {
          const act = activityInfo(c);
          const topTraits = Object.entries(c.traits || {}).sort((a, b) => b[1] - a[1]).slice(0, 4);
          return `<button type="button" class="citizen-card ${c.stage === "deceased" ? "deceased" : ""}" data-open-profile="${c.id}">
            <div class="citizen-card-head">
              ${avatarHtml(c)}
              <div class="citizen-card-title">
                <strong>${esc(c.name)} ${state.community?.leader === c.id ? window.icon("crown", "text-amber", 15) : ""}</strong>
                <span>Age ${c.age} · ${esc(c.stage)} · ${esc(c.gender)} · Gen ${c.generation}</span>
              </div>
              <span class="badge badge-amber">$${num(c.money, 0)}</span>
            </div>
            <div class="citizen-pills">
              <span class="badge ${act.badge}">${window.icon(act.icon, "", 12)}${esc(act.label)}</span>
              <span class="badge">${window.icon("briefcase", "", 12)}${esc(c.job || "No job")}</span>
            </div>
            <div class="citizen-meters">
              <div class="meter-row">
                <span class="meter-label">Health</span>
                <span class="meter-val">${Math.round(c.health)}%</span>
                <div class="meter-track"><div class="meter-fill ${meterTone(c.health)}" style="width:${c.health}%"></div></div>
              </div>
              <div class="meter-row">
                <span class="meter-label">Happiness</span>
                <span class="meter-val">${Math.round(c.happiness)}%</span>
                <div class="meter-track"><div class="meter-fill ${meterTone(c.happiness)}" style="width:${c.happiness}%"></div></div>
              </div>
            </div>
            <div class="trait-mini-grid">
              ${topTraits.map(([k, v]) => `<span class="trait-chip">${esc(k.slice(0, 6))} <b>${Math.round(v * 100)}</b></span>`).join("")}
            </div>
          </button>`;
        }).join("")}
      </div>` : `<div class="empty-state"><h3>No matching citizens</h3><p>Try clearing your search or switching filters.</p></div>`}
    </div>`;
  }

  // ---------- CITIZEN PROFILE MODAL (<dialog>) ----------
  async function openCitizenProfile(cid) {
    const dialog = $("#profile-dialog");
    const c = citizenMap().get(cid);
    if (!dialog || !c) return;
    const act = activityInfo(c);
    const routine = routineHours(c);
    const famNode = state.family.find(f => f.id === cid) || { parents: [], children: [], partners: [] };
    const rels = state.relationships.filter(r => r.a_id === cid || r.b_id === cid);
    const priorities = derivePriorities(c);
    const skills = Object.entries(c.skills || {}).sort((a, b) => b[1] - a[1]);

    const personChip = (id, tag = "") => {
      const p = citizenMap().get(id);
      if (!p) return "";
      return `<button type="button" class="person-link-chip" data-open-profile="${id}">
        ${avatarHtml(p, "avatar-sm")}<span>${esc(p.name)}</span>${tag ? `<span class="badge" style="padding:.08rem .4rem">${esc(tag)}</span>` : ""}
      </button>`;
    };

    dialog.innerHTML = `
      <div class="modal-header">
        <div style="display:flex;align-items:center;gap:.8rem;min-width:0">
          ${avatarHtml(c, "avatar-lg")}
          <div style="min-width:0">
            <h1 id="profile-dialog-title" style="font-size:1.25rem;display:flex;align-items:center;gap:.4rem;flex-wrap:wrap">
              ${esc(c.name)} ${state.community?.leader === c.id ? `<span class="badge badge-amber">${window.icon("crown", "", 12)}Leader</span>` : ""}
            </h1>
            <p class="text-secondary" style="font-size:.84rem">Age ${c.age} · ${esc(c.stage)} · ${esc(c.gender)} · Generation ${c.generation}</p>
            <div class="citizen-pills" style="margin-top:.38rem">
              <span class="badge ${act.badge}">${window.icon(act.icon, "", 12)}${esc(act.label)}</span>
              <span class="badge">${esc(c.job || "No job")}</span>
              <span class="badge badge-amber">$${num(c.money, 2)}</span>
              <span class="badge badge-sky">Edu ${num(c.education, 1)}</span>
            </div>
          </div>
        </div>
        <form method="dialog"><button class="btn btn-icon btn-sm" aria-label="Close profile" autofocus>${window.icon("close", "", 18)}</button></form>
      </div>
      <div class="modal-body">
        <section>
          <h3 style="margin-bottom:.55rem">Vitals & Needs</h3>
          <div class="trait-bars">
            ${[
              ["Health", c.health, meterTone(c.health)],
              ["Happiness", c.happiness, meterTone(c.happiness)],
              ["Energy", c.energy, meterTone(c.energy)],
              ["Hunger (lower better)", c.hunger, meterTone(c.hunger, true)],
              ["Social need (lower better)", c.social, meterTone(c.social, true)],
              ["Education", c.education, "sky"],
            ].map(([lbl, val, tone]) => `
              <div class="meter-row">
                <span class="meter-label">${esc(lbl)}</span>
                <span class="meter-val">${Math.round(val)}%</span>
                <div class="meter-track"><div class="meter-fill ${tone}" style="width:${Math.min(100, Math.max(0, val))}%"></div></div>
              </div>`).join("")}
          </div>
        </section>

        <section>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:.5rem;margin-bottom:.55rem;flex-wrap:wrap">
            <h3>Active Priorities & Routine</h3>
            <span class="badge">Wake ${String(routine.wake).padStart(2, "0")}:00 · Bed ${String(routine.bed).padStart(2, "0")}:00</span>
          </div>
          <p class="text-muted" style="font-size:.76rem;margin-bottom:.5rem">Derived from live simulation needs and traits (no persistent goals endpoint exists in the backend yet).</p>
          <div class="link-chip-row">
            ${priorities.map(p => `<span class="badge badge-${p.tone === "rose" ? "rose" : p.tone === "amber" ? "amber" : p.tone === "sky" ? "sky" : "green"}">${esc(p.label)}</span>`).join("")}
          </div>
        </section>

        <section>
          <h3 style="margin-bottom:.55rem">Personality Traits</h3>
          <div class="trait-bars">
            ${Object.entries(c.traits || {}).map(([k, v]) => `
              <div class="meter-row">
                <span class="meter-label" style="text-transform:capitalize">${esc(k)}</span>
                <span class="meter-val">${Math.round(v * 100)}</span>
                <div class="meter-track"><div class="meter-fill teal" style="width:${Math.round(v * 100)}%"></div></div>
              </div>`).join("")}
          </div>
        </section>

        <section>
          <h3 style="margin-bottom:.55rem">Skills</h3>
          ${skills.length ? `<div class="trait-bars">
            ${skills.map(([k, v]) => `
              <div class="meter-row">
                <span class="meter-label" style="text-transform:capitalize">${esc(k)}</span>
                <span class="meter-val">${num(v, 1)}</span>
                <div class="meter-track"><div class="meter-fill amber" style="width:${Math.min(100, v)}%"></div></div>
              </div>`).join("")}
          </div>` : `<p class="text-muted" style="font-size:.84rem">No recorded skills yet.</p>`}
        </section>

        <section>
          <h3 style="margin-bottom:.55rem">Family</h3>
          <div class="stack-sm">
            ${famNode.parents.length ? `<div><span class="text-muted" style="font-size:.78rem">Parents: </span><div class="link-chip-row" style="margin-top:.28rem">${famNode.parents.map(id => personChip(id)).join("")}</div></div>` : ""}
            ${famNode.partners.length ? `<div><span class="text-muted" style="font-size:.78rem">Partners: </span><div class="link-chip-row" style="margin-top:.28rem">${famNode.partners.map(p => personChip(p.id, p.bond)).join("")}</div></div>` : ""}
            ${famNode.children.length ? `<div><span class="text-muted" style="font-size:.78rem">Children: </span><div class="link-chip-row" style="margin-top:.28rem">${famNode.children.map(id => personChip(id)).join("")}</div></div>` : ""}
            ${!famNode.parents.length && !famNode.partners.length && !famNode.children.length ? `<p class="text-muted" style="font-size:.84rem">Founder or newcomer with no direct family recorded yet.</p>` : ""}
          </div>
        </section>

        <section>
          <h3 style="margin-bottom:.55rem">Relationships (${rels.length})</h3>
          ${rels.length ? `<div class="stack-sm">
            ${rels.map(r => {
              const otherId = r.a_id === cid ? r.b_id : r.a_id;
              const other = citizenMap().get(otherId);
              return `<div class="card-flat" style="padding:.68rem .82rem">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:.5rem;margin-bottom:.4rem;flex-wrap:wrap">
                  ${personChip(otherId)}
                  <span class="badge badge-green">${esc(r.stage)} · ${r.talks} talks${r.conflicts ? ` · ${r.conflicts} conflicts` : ""}</span>
                </div>
                <div class="citizen-meters">
                  <div class="meter-row"><span class="meter-label">Affection</span><span class="meter-val">${Math.round(r.affection)}</span><div class="meter-track"><div class="meter-fill" style="width:${r.affection}%"></div></div></div>
                  <div class="meter-row"><span class="meter-label">Trust</span><span class="meter-val">${Math.round(r.trust)}</span><div class="meter-track"><div class="meter-fill sky" style="width:${r.trust}%"></div></div></div>
                </div>
              </div>`;
            }).join("")}
          </div>` : `<p class="text-muted" style="font-size:.84rem">No relationships formed yet.</p>`}
        </section>

        <section>
          <h3 style="margin-bottom:.55rem">Memories & Recent Conversations</h3>
          <div id="profile-memories-list"><p class="text-muted" style="font-size:.84rem">Loading memories from /citizens/${cid}/memories…</p></div>
        </section>
      </div>
      <div class="modal-footer">
        ${c.stage !== "deceased" ? `<button type="button" class="btn" id="profile-world-btn">${window.icon("mapPin", "", 16)}<span>Locate in 3D World</span></button>` : ""}
        <button type="button" class="btn" id="profile-convo-btn">${window.icon("conversations", "", 16)}<span>Filter Conversations</span></button>
        <form method="dialog"><button class="btn btn-primary">Done</button></form>
      </div>`;

    if (!dialog.open) dialog.showModal();
    dialog.querySelectorAll("[data-open-profile]").forEach(el => {
      el.addEventListener("click", () => openCitizenProfile(Number(el.dataset.openProfile)));
    });
    $("#profile-world-btn")?.addEventListener("click", () => {
      dialog.close();
      jumpToCitizenInWorld(cid);
    });
    $("#profile-convo-btn")?.addEventListener("click", () => {
      dialog.close();
      state.convoCitizen = String(cid);
      state.convoPair = "all";
      navigate("conversations");
      refreshConversations();
    });

    try {
      const mems = await apiJson(`/citizens/${cid}/memories`);
      state.memoriesByCitizen.set(cid, mems);
      const wrap = $("#profile-memories-list");
      if (!wrap) return;
      wrap.innerHTML = mems.length ? `<div class="event-list">
        ${mems.slice(0, 20).map(m => `
          <div class="event-item">
            <span class="event-icon">${window.icon(m.mood > 0 ? "smile" : "alert", m.mood > 0 ? "text-green" : "text-rose", 16)}</span>
            <div class="event-body">
              <strong>${esc(m.text)}</strong>
              <span>
                <span class="badge ${m.mood > 0 ? "badge-green" : "badge-rose"}" style="padding:.06rem .4rem">${m.mood > 0 ? "Positive" : "Tense"}</span>
                <span class="badge" style="padding:.06rem .4rem">${esc(m.kind)}</span>
                <span>Topic: ${esc(m.topic)}</span>
                <span>${esc(simDateTime(m.hour))}</span>
              </span>
            </div>
          </div>`).join("")}
      </div>` : `<p class="text-muted" style="font-size:.84rem">No memories recorded for ${esc(c.name)} yet.</p>`;
    } catch {
      const wrap = $("#profile-memories-list");
      if (wrap) wrap.innerHTML = `<p class="text-rose" style="font-size:.84rem">Failed to load memories.</p>`;
    }
  }

  // ---------- 3. CONVERSATIONS (HIGH PRIORITY — 100% REAL MEMORY RECORDS) ----------
  function buildConversationThreads() {
    const byId = citizenMap();
    const groups = new Map();
    for (const [cid, list] of state.memoriesByCitizen.entries()) {
      for (const m of list) {
        if (!m.about_id) continue;
        const pair = [cid, m.about_id].sort((a, b) => a - b);
        const pairKey = `${pair[0]}-${pair[1]}`;
        // Group reciprocal memories from the exact same hour, topic, kind & pair
        const key = `${pairKey}|${m.hour}|${m.topic}|${m.kind}`;
        if (!groups.has(key)) {
          groups.set(key, {
            key,
            pairKey,
            aId: pair[0],
            bId: pair[1],
            aName: byId.get(pair[0])?.name || `#${pair[0]}`,
            bName: byId.get(pair[1])?.name || `#${pair[1]}`,
            hour: m.hour,
            topic: m.topic,
            kind: m.kind,
            entries: [],
          });
        }
        groups.get(key).entries.push(m);
      }
    }
    return [...groups.values()].sort((x, y) => y.hour - x.hour || y.entries[0].id - x.entries[0].id);
  }

  function renderConversations() {
    const allCitizens = state.world.citizens;
    const byId = citizenMap();
    const threads = buildConversationThreads();

    // Unique participant pairs with counts
    const pairStats = new Map();
    for (const th of threads) {
      if (!pairStats.has(th.pairKey)) {
        pairStats.set(th.pairKey, { pairKey: th.pairKey, aId: th.aId, bId: th.bId, count: 0, lastHour: th.hour });
      }
      pairStats.get(th.pairKey).count++;
    }
    const pairs = [...pairStats.values()].sort((a, b) => b.lastHour - a.lastHour);

    const q = state.convoSearch.trim().toLowerCase();
    const filtered = threads.filter(th => {
      if (state.convoCitizen !== "all") {
        const target = Number(state.convoCitizen);
        if (th.aId !== target && th.bId !== target) return false;
      }
      if (state.convoPair !== "all" && th.pairKey !== state.convoPair) return false;
      if (state.convoKind !== "all" && th.kind !== state.convoKind) return false;
      if (state.convoMood === "positive" && !th.entries.some(e => e.mood > 0)) return false;
      if (state.convoMood === "tense" && !th.entries.some(e => e.mood < 0)) return false;
      if (q) {
        const hay = `${th.aName} ${th.bName} ${th.topic} ${th.entries.map(e => e.text).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const totalTalks = state.relationships.reduce((acc, r) => acc + (r.talks || 0), 0);
    const totalConflicts = state.relationships.reduce((acc, r) => acc + (r.conflicts || 0), 0);

    return `<div class="view-section">
      <div class="page-head">
        <div>
          <h1>Citizen Conversations</h1>
          <p>Real recorded conversation memories from every citizen in GENESIS, paired chronologically by participants and topic.</p>
        </div>
        <div class="flex-wrap">
          <button type="button" class="btn btn-sm ${state.prefs.convoAutoRefresh ? "btn-primary" : ""}" id="convo-auto-btn">
            ${window.icon(state.prefs.convoAutoRefresh ? "pause" : "play", "", 14)}
            <span>Auto-Refresh: ${state.prefs.convoAutoRefresh ? "On" : "Off"}</span>
          </button>
          <button type="button" class="btn btn-sm" id="convo-refresh-btn" ${state.convoLoading ? "disabled" : ""}>
            ${window.icon("refresh", "", 14)}
            <span>${state.convoLoading ? "Syncing…" : "Refresh"}</span>
          </button>
        </div>
      </div>

      <div class="notice warn">
        ${window.icon("info", "", 18)}
        <div>
          <strong>Backend Transparency Note:</strong> Your backend currently stores <em>conversation memories</em> in the <code>memories</code> table (<code>GET /citizens/{id}/memories</code>) — recording participants, topic, mood, timestamp, and summary text — rather than verbatim multi-turn dialogue transcripts. No fake dialogue is fabricated here. Every card below renders 100% genuine records returned by your API. Adding a <code>GET /conversations</code> endpoint with a <code>conversations</code> table is listed in the backend recommendations.
        </div>
      </div>

      <div class="stats-grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
        <article class="stat-card">
          <div class="stat-top"><span>Total Talks</span><span class="stat-icon green">${window.icon("conversations", "", 16)}</span></div>
          <div class="stat-value">${fmtInt(totalTalks)}</div>
          <div class="stat-foot">From /relationships</div>
        </article>
        <article class="stat-card">
          <div class="stat-top"><span>Disagreements</span><span class="stat-icon rose">${window.icon("alert", "", 16)}</span></div>
          <div class="stat-value">${fmtInt(totalConflicts)}</div>
          <div class="stat-foot">Recorded conflicts</div>
        </article>
        <article class="stat-card">
          <div class="stat-top"><span>Loaded Records</span><span class="stat-icon sky">${window.icon("book", "", 16)}</span></div>
          <div class="stat-value">${threads.length}</div>
          <div class="stat-foot">${filtered.length} matching filters</div>
        </article>
        <article class="stat-card">
          <div class="stat-top"><span>Active Pairs</span><span class="stat-icon amber">${window.icon("users", "", 16)}</span></div>
          <div class="stat-value">${pairs.length}</div>
          <div class="stat-foot">${state.convoLastSync ? `Synced ${state.convoLastSync.toLocaleTimeString()}` : "Not synced yet"}</div>
        </article>
      </div>

      <div class="card-flat stack-sm">
        <div class="toolbar">
          <div class="search-wrap">
            ${window.icon("search", "", 16)}
            <input type="search" id="convo-search" value="${esc(state.convoSearch)}" placeholder="Search speaker, topic, or message…" aria-label="Search conversations">
          </div>
          <select id="convo-citizen-filter" aria-label="Filter by citizen">
            <option value="all">All Citizens</option>
            ${allCitizens.map(c => `<option value="${c.id}" ${state.convoCitizen === String(c.id) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
          </select>
          <select id="convo-mood-filter" aria-label="Filter by mood">
            <option value="all" ${state.convoMood === "all" ? "selected" : ""}>All Moods</option>
            <option value="positive" ${state.convoMood === "positive" ? "selected" : ""}>Positive</option>
            <option value="tense" ${state.convoMood === "tense" ? "selected" : ""}>Tense</option>
          </select>
          <select id="convo-kind-filter" aria-label="Filter by record type">
            <option value="all" ${state.convoKind === "all" ? "selected" : ""}>All Types</option>
            <option value="short" ${state.convoKind === "short" ? "selected" : ""}>Recent (Short-term)</option>
            <option value="long" ${state.convoKind === "long" ? "selected" : ""}>First / Consolidated</option>
          </select>
        </div>
      </div>

      <div class="convo-layout">
        <aside class="card">
          <div class="card-header" style="margin-bottom:.65rem">
            <div class="card-title-group">${window.icon("users", "", 17)}<h3>Participants</h3></div>
            ${state.convoPair !== "all" ? `<button type="button" class="btn btn-sm" id="convo-clear-pair">All</button>` : ""}
          </div>
          <div class="pair-list">
            <button type="button" class="pair-item ${state.convoPair === "all" ? "active" : ""}" data-convo-pair="all">
              <span class="stat-icon green" style="width:32px;height:32px">${window.icon("conversations", "", 15)}</span>
              <div style="flex:1;min-width:0">
                <strong style="display:block;font-size:.86rem">All Conversations</strong>
                <span class="text-muted" style="font-size:.74rem">${threads.length} total records</span>
              </div>
            </button>
            ${pairs.map(p => {
              const a = byId.get(p.aId), b = byId.get(p.bId);
              return `<button type="button" class="pair-item ${state.convoPair === p.pairKey ? "active" : ""}" data-convo-pair="${esc(p.pairKey)}">
                <span class="avatar-stack">${avatarHtml(a, "avatar-sm")}${avatarHtml(b, "avatar-sm")}</span>
                <div style="flex:1;min-width:0">
                  <strong style="display:block;font-size:.85rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(a?.name || p.aId)} & ${esc(b?.name || p.bId)}</strong>
                  <span class="text-muted" style="font-size:.73rem">${p.count} record${p.count === 1 ? "" : "s"} · ${esc(simDateTime(p.lastHour))}</span>
                </div>
              </button>`;
            }).join("")}
          </div>
        </aside>

        <div class="convo-feed">
          ${state.convoLoading && !threads.length
            ? `<div class="empty-state"><h3>Fetching conversation memories…</h3><p>Reading real records from GET /citizens/{id}/memories.</p></div>`
            : filtered.length ? filtered.slice(0, state.convoLimit).map(th => {
              const a = byId.get(th.aId), b = byId.get(th.bId);
              const anyTense = th.entries.some(e => e.mood < 0);
              return `<article class="convo-card">
                <div class="convo-meta">
                  <div class="flex-wrap" style="gap:.45rem">
                    <span class="avatar-stack">${avatarHtml(a, "avatar-sm")}${avatarHtml(b, "avatar-sm")}</span>
                    <button type="button" class="text-primary" style="font-weight:600;font-size:.86rem" data-open-profile="${th.aId}">${esc(th.aName)}</button>
                    <span>&</span>
                    <button type="button" class="text-primary" style="font-weight:600;font-size:.86rem" data-open-profile="${th.bId}">${esc(th.bName)}</button>
                  </div>
                  <div class="flex-wrap" style="gap:.36rem">
                    <span class="badge ${anyTense ? "badge-rose" : "badge-green"}">${anyTense ? "Mixed / Tense" : "Positive"}</span>
                    <span class="badge badge-sky">${esc(th.topic)}</span>
                    <span class="badge">${esc(th.kind === "long" ? "Memory" : "Recent")}</span>
                    <span class="tabular">${esc(simDateTime(th.hour))}</span>
                  </div>
                </div>
                <div class="convo-bubbles">
                  ${th.entries.map((entry) => {
                    const speaker = byId.get(entry.citizen_id);
                    const isRight = entry.citizen_id === th.bId;
                    return `<div class="bubble-row ${isRight ? "right" : ""} ${entry.mood < 0 ? "tense" : ""}">
                      ${avatarHtml(speaker, "avatar-sm")}
                      <div class="bubble">
                        <span class="bubble-speaker">${esc(speaker?.name || `#${entry.citizen_id}`)}</span>
                        <span>${esc(entry.text)}</span>
                      </div>
                    </div>`;
                  }).join("")}
                </div>
              </article>`;
            }).join("") + (filtered.length > state.convoLimit ? `
              <div class="flex-wrap" style="justify-content:center;padding:.5rem 0">
                <button type="button" class="btn" id="convo-load-more">Show ${Math.min(25, filtered.length - state.convoLimit)} more (${filtered.length - state.convoLimit} remaining)</button>
                <button type="button" class="btn btn-sm" id="convo-show-all">Show all ${filtered.length}</button>
              </div>` : "")
            : `<div class="empty-state"><h3>No conversation records match</h3><p>${threads.length ? "Adjust your search or filters to see more entries." : "Citizens have not recorded any talks yet. Once they socialize, their real memory entries will appear here."}</p></div>`}
        </div>
      </div>
    </div>`;
  }

  // ---------- 4. LIVE ACTIVITY ----------
  function renderActivity() {
    const living = state.world.citizens.filter(c => c.stage !== "deceased");
    const q = state.activitySearch.trim().toLowerCase();

    const buckets = {};
    for (const c of living) {
      const a = activityInfo(c);
      buckets[a.key] = (buckets[a.key] || 0) + 1;
    }

    const filteredCitizens = living.filter(c => {
      const a = activityInfo(c);
      if (state.activityFilter !== "all" && state.activityFilter !== "life" && state.activityFilter !== "relationship" && state.activityFilter !== "society" && state.activityFilter !== "economy") {
        if (a.key !== state.activityFilter) return false;
      }
      if (q && !`${c.name} ${a.label} ${c.job || ""}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const filteredEvents = state.events.filter(ev => {
      const m = eventMeta(ev.kind);
      if (["life", "relationship", "society", "economy"].includes(state.activityFilter) && m.cat !== state.activityFilter) return false;
      if (q && !`${ev.detail} ${ev.kind} ${m.label}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const chips = [
      { id: "all", label: "All Activity" },
      { id: "walking", label: `Walking (${buckets.walking || 0})` },
      { id: "farming", label: `Farming (${buckets.farming || 0})` },
      { id: "building", label: `Building (${buckets.building || 0})` },
      { id: "working", label: `Working (${buckets.working || 0})` },
      { id: "learning", label: `Learning (${buckets.learning || 0})` },
      { id: "talking", label: `Talking (${buckets.talking || 0})` },
      { id: "creating", label: `Creating (${buckets.creating || 0})` },
      { id: "life", label: "Births & Life" },
      { id: "relationship", label: "Relationships" },
      { id: "society", label: "Governance & Culture" },
      { id: "economy", label: "Schools & Business" },
    ];

    return `<div class="view-section">
      <div class="page-head">
        <div>
          <h1>Live Activity</h1>
          <p>Real-time citizen actions paired with the historical world event stream.</p>
        </div>
        <span class="badge badge-green">${living.length} active · ${state.events.length} events</span>
      </div>

      <div class="card-flat stack-sm">
        <div class="search-wrap">
          ${window.icon("search", "", 16)}
          <input type="search" id="activity-search" value="${esc(state.activitySearch)}" placeholder="Filter activities or world events…" aria-label="Filter activities">
        </div>
        <div class="chip-row">
          ${chips.map(ch => `<button type="button" class="chip ${state.activityFilter === ch.id ? "active" : ""}" data-act-filter="${ch.id}">${esc(ch.label)}</button>`).join("")}
        </div>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <div class="card-title-group">${window.icon("zap", "", 18)}<div><h2>Right Now</h2><p class="card-subtitle">Live state from GET /world</p></div></div>
          </div>
          <div class="event-list">
            ${filteredCitizens.length ? filteredCitizens.map(c => {
              const info = activityInfo(c);
              return `<button type="button" class="event-item" style="text-align:start;width:100%" data-open-profile="${c.id}">
                <span class="event-icon">${window.icon(info.icon, "", 16)}</span>
                <div class="event-body">
                  <strong>${esc(c.name)} — ${esc(info.label)}</strong>
                  <span><span class="badge ${info.badge}" style="padding:.06rem .42rem">${esc(c.job || "No job")}</span> Health ${Math.round(c.health)}% · Energy ${Math.round(c.energy)}%</span>
                </div>
              </button>`;
            }).join("") : `<p class="text-muted">No citizens match this activity filter.</p>`}
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div class="card-title-group">${window.icon("clock", "", 18)}<div><h2>World Events Log</h2><p class="card-subtitle">Chronological milestones from GET /events</p></div></div>
          </div>
          <div class="event-list">
            ${filteredEvents.length ? filteredEvents.map(ev => {
              const m = eventMeta(ev.kind);
              return `<div class="event-item">
                <span class="event-icon">${window.icon(m.icon, "", 16)}</span>
                <div class="event-body">
                  <strong>${esc(ev.detail)}</strong>
                  <span><span class="badge ${m.badge}" style="padding:.06rem .42rem">${esc(m.label)}</span> ${esc(simDateTime(ev.hour))}</span>
                </div>
              </div>`;
            }).join("") : `<p class="text-muted">No events match this filter.</p>`}
          </div>
        </section>
      </div>
    </div>`;
  }

  // ---------- 5. FAMILY TREE ----------
  function renderFamilyTree() {
    const byId = citizenMap();
    const gens = new Map();
    for (const f of state.family) {
      if (!gens.has(f.generation)) gens.set(f.generation, []);
      gens.get(f.generation).push(f);
    }
    const sortedGens = [...gens.keys()].sort((a, b) => a - b);
    // Order each generation so partners sit side-by-side for clean SVG connectors
    for (const g of sortedGens) {
      const list = gens.get(g);
      const byGenId = new Map(list.map(x => [x.id, x]));
      const seen = new Set();
      const ordered = [];
      for (const f of list) {
        if (seen.has(f.id)) continue;
        seen.add(f.id);
        ordered.push(f);
        for (const p of f.partners || []) {
          if (byGenId.has(p.id) && !seen.has(p.id)) {
            seen.add(p.id);
            ordered.push(byGenId.get(p.id));
          }
        }
      }
      gens.set(g, ordered);
    }
    const marriedCount = state.relationships.filter(r => r.bond === "married").length;
    const partnerCount = state.relationships.filter(r => r.bond === "partner").length;

    return `<div class="view-section">
      <div class="page-head">
        <div>
          <h1>Family Tree</h1>
          <p>Generational lineage, parent-child connections, and partnerships across your civilization.</p>
        </div>
        <div class="flex-wrap">
          <button type="button" class="btn btn-icon btn-sm" id="tree-zoom-out" aria-label="Zoom out">${window.icon("minus", "", 16)}</button>
          <span class="badge tabular" id="tree-zoom-val">${Math.round(state.treeZoom * 100)}%</span>
          <button type="button" class="btn btn-icon btn-sm" id="tree-zoom-in" aria-label="Zoom in">${window.icon("plus", "", 16)}</button>
          <button type="button" class="btn btn-sm" id="tree-zoom-reset">Reset</button>
        </div>
      </div>

      <div class="stats-grid" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr))">
        <article class="stat-card">
          <div class="stat-top"><span>Generations</span><span class="stat-icon green">${window.icon("layers", "", 16)}</span></div>
          <div class="stat-value">${sortedGens.length}</div>
          <div class="stat-foot">Active lineage depth</div>
        </article>
        <article class="stat-card">
          <div class="stat-top"><span>Married Couples</span><span class="stat-icon amber">${window.icon("heart", "", 16)}</span></div>
          <div class="stat-value">${marriedCount}</div>
          <div class="stat-foot">${partnerCount} partnered</div>
        </article>
        <article class="stat-card">
          <div class="stat-top"><span>Born in World</span><span class="stat-icon sky">${window.icon("baby", "", 16)}</span></div>
          <div class="stat-value">${state.family.filter(f => f.parents.length).length}</div>
          <div class="stat-foot">Inherited traits</div>
        </article>
      </div>

      <div class="tree-viewport" id="tree-viewport">
        <div class="tree-stage" id="tree-stage" style="transform:scale(${state.treeZoom})">
          <svg class="tree-svg" id="tree-svg" aria-hidden="true"></svg>
          ${sortedGens.map(g => `
            <div class="gen-row">
              <span class="gen-label">Generation ${g} · ${gens.get(g).length} citizen${gens.get(g).length === 1 ? "" : "s"}</span>
              <div class="gen-nodes">
                ${gens.get(g).map(f => {
                  const c = byId.get(f.id) || { id: f.id, name: f.name, gender: "male", age: "?", stage: "adult" };
                  const pText = f.partners.length ? f.partners.map(p => `${p.bond}: ${citizenName(p.id)}`).join(", ") : (f.children.length ? `${f.children.length} child${f.children.length === 1 ? "" : "ren"}` : (f.parents.length ? `Parents: ${f.parents.map(citizenName).join(" & ")}` : "Founder / Arrival"));
                  return `<button type="button" class="tree-node ${c.stage === "deceased" ? "deceased" : ""}" data-tree-id="${f.id}" data-open-profile="${f.id}">
                    ${avatarHtml(c, "avatar-sm")}
                    <div style="min-width:0">
                      <strong>${esc(f.name)}</strong>
                      <span>${esc(c.stage)} · ${c.age}y</span>
                      <span style="color:var(--green-300);max-width:140px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(pText)}</span>
                    </div>
                  </button>`;
                }).join("")}
              </div>
            </div>`).join("")}
        </div>
      </div>
      <div class="flex-wrap text-muted" style="font-size:.78rem">
        <span style="display:inline-flex;align-items:center;gap:.35rem"><span style="display:inline-block;width:18px;height:2px;background:#34b87a"></span> Parent → Child</span>
        <span style="display:inline-flex;align-items:center;gap:.35rem"><span style="display:inline-block;width:18px;height:0;border-top:2px dashed #e5a93c"></span> Partner / Married</span>
        <span>Tip: Tap any citizen card to view full profile.</span>
      </div>
    </div>`;
  }

  function drawFamilyLines() {
    const stage = $("#tree-stage");
    const svg = $("#tree-svg");
    if (!stage || !svg) return;
    const scale = state.treeZoom || 1;
    const stageRect = stage.getBoundingClientRect();
    const posMap = new Map();
    stage.querySelectorAll("[data-tree-id]").forEach(el => {
      const r = el.getBoundingClientRect();
      posMap.set(Number(el.dataset.treeId), {
        cx: (r.left - stageRect.left + r.width / 2) / scale,
        top: (r.top - stageRect.top) / scale,
        bottom: (r.bottom - stageRect.top) / scale,
        midY: (r.top - stageRect.top + r.height / 2) / scale,
        left: (r.left - stageRect.left) / scale,
        right: (r.right - stageRect.left) / scale,
      });
    });

    const paths = [];
    // Partner lines
    const drawnPairs = new Set();
    for (const f of state.family) {
      for (const p of f.partners) {
        const key = [f.id, p.id].sort((a, b) => a - b).join("-");
        if (drawnPairs.has(key)) continue;
        drawnPairs.add(key);
        const a = posMap.get(f.id), b = posMap.get(p.id);
        if (!a || !b) continue;
        const leftNode = a.cx <= b.cx ? a : b;
        const rightNode = a.cx <= b.cx ? b : a;
        const adjacent = (rightNode.left - leftNode.right) < 40;
        if (adjacent && Math.abs(leftNode.midY - rightNode.midY) < 20) {
          const midX = (leftNode.right + rightNode.left) / 2;
          paths.push(`<line x1="${leftNode.right}" y1="${leftNode.midY}" x2="${rightNode.left}" y2="${rightNode.midY}" stroke="#e5a93c" stroke-width="2.2" stroke-dasharray="4 3"/>`);
          paths.push(`<circle cx="${midX}" cy="${leftNode.midY}" r="3.5" fill="#e5a93c"/>`);
        } else {
          const topY = Math.min(a.top, b.top) - 14;
          paths.push(`<path d="M${a.cx} ${a.top} Q ${(a.cx + b.cx) / 2} ${topY} ${b.cx} ${b.top}" fill="none" stroke="#e5a93c" stroke-width="2" stroke-dasharray="5 4" opacity="0.85"/>`);
        }
      }
      // Parent -> child
      for (const childId of f.children) {
        const par = posMap.get(f.id), ch = posMap.get(childId);
        if (!par || !ch) continue;
        const midY = (par.bottom + ch.top) / 2;
        paths.push(`<path d="M${par.cx} ${par.bottom} C ${par.cx} ${midY}, ${ch.cx} ${midY}, ${ch.cx} ${ch.top}" fill="none" stroke="#34b87a" stroke-width="1.8" opacity="0.7"/>`);
      }
    }
    svg.setAttribute("viewBox", `0 0 ${stage.scrollWidth} ${stage.scrollHeight}`);
    svg.style.width = `${stage.scrollWidth}px`;
    svg.style.height = `${stage.scrollHeight}px`;
    svg.innerHTML = paths.join("");
  }

  // ---------- 6. ECONOMY ----------
  function sparklineSvg(values, color = "#34b87a") {
    if (!values || values.length < 2) return `<div class="text-muted" style="font-size:.75rem;padding:1rem 0">Collecting session trend points…</div>`;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = Math.max(max - min, 1);
    const pts = values.map((v, i) => {
      const x = (i / (values.length - 1)) * 100;
      const y = 92 - ((v - min) / span) * 82;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");
    return `<svg class="sparkline-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <polyline fill="none" stroke="${color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" points="${pts}" vector-effect="non-scaling-stroke"/>
    </svg>`;
  }

  function renderEconomy() {
    const e = state.economy;
    const s = state.community;
    const living = state.world.citizens.filter(c => c.stage !== "deceased");
    const owners = new Set((s.businesses || []).map(b => b.owner));
    const jobEntries = Object.entries(e.jobs || {}).sort((a, b) => b[1] - a[1]);
    const maxJob = Math.max(1, ...jobEntries.map(x => x[1]));

    // Real production/consumption estimate from economy.py formulas
    const farmers = living.filter(c => c.job === "farmer");
    const foodProdPerWorkHr = farmers.reduce((sum, c) => {
      const out = 1 + (c.skills?.farmer || 0) / 100;
      return sum + 2.5 * out * (1 + (e.knowledge || 0) / 1000);
    }, 0);
    const estDailyConsumption = living.length * 2.1; // ~2.1 meals/day avg from hunger +4/hr, eat -45
    const estDailyProduction = foodProdPerWorkHr * 6; // avg ~6 work hrs/day per farmer
    const foodBalance = estDailyProduction - estDailyConsumption;

    const totalMoney = (e.treasury || 0) + (e.citizen_money || 0);
    const treasuryPct = totalMoney > 0 ? (e.treasury / totalMoney) * 100 : 0;
    const wealthy = [...living].sort((a, b) => b.money - a.money).slice(0, 6);

    return `<div class="view-section">
      <div class="page-head">
        <div>
          <h1>Economy</h1>
          <p>Real-time food balance, treasury conservation, jobs, wages, and owner-run businesses.</p>
        </div>
        <span class="badge badge-amber">Total supply: $${num(totalMoney, 2)}</span>
      </div>

      <section class="stats-grid">
        <article class="stat-card">
          <div class="stat-top"><span>Food Stock</span><span class="stat-icon green">${window.icon("wheat", "", 16)}</span></div>
          <div class="stat-value">${fmtInt(e.food)}</div>
          <div class="stat-foot">Price $${num(e.food_price, 2)} / meal</div>
        </article>
        <article class="stat-card">
          <div class="stat-top"><span>Treasury</span><span class="stat-icon amber">${window.icon("economy", "", 16)}</span></div>
          <div class="stat-value">$${fmtInt(e.treasury)}</div>
          <div class="stat-foot">${Math.round(treasuryPct)}% of total money</div>
        </article>
        <article class="stat-card">
          <div class="stat-top"><span>Citizen Wealth</span><span class="stat-icon sky">${window.icon("users", "", 16)}</span></div>
          <div class="stat-value">$${fmtInt(e.citizen_money)}</div>
          <div class="stat-foot">Tax rate ${Math.round((s.tax || 0) * 100)}% / day</div>
        </article>
        <article class="stat-card">
          <div class="stat-top"><span>Wood & Housing</span><span class="stat-icon teal">${window.icon("home", "", 16)}</span></div>
          <div class="stat-value">${e.houses} / ${e.housing_capacity}</div>
          <div class="stat-foot">${Math.round(e.wood)} wood (100 / house)</div>
        </article>
      </section>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <div class="card-title-group">${window.icon("wheat", "", 18)}<div><h2>Food Production vs Consumption</h2><p class="card-subtitle">Estimated daily rates from live economy.py formulas</p></div></div>
            <span class="badge ${foodBalance >= 0 ? "badge-green" : "badge-rose"}">${foodBalance >= 0 ? "Surplus" : "Deficit"} ${foodBalance >= 0 ? "+" : ""}${num(foodBalance, 1)}/day</span>
          </div>
          <div class="stack-md">
            <div class="meter-row">
              <span class="meter-label">Daily Production (${farmers.length} farmer${farmers.length === 1 ? "" : "s"})</span>
              <span class="meter-val text-green">+${num(estDailyProduction, 1)}</span>
              <div class="meter-track"><div class="meter-fill" style="width:${Math.min(100, (estDailyProduction / Math.max(estDailyProduction, estDailyConsumption, 1)) * 100)}%"></div></div>
            </div>
            <div class="meter-row">
              <span class="meter-label">Est. Daily Consumption (${living.length} living)</span>
              <span class="meter-val text-amber">-${num(estDailyConsumption, 1)}</span>
              <div class="meter-track"><div class="meter-fill amber" style="width:${Math.min(100, (estDailyConsumption / Math.max(estDailyProduction, estDailyConsumption, 1)) * 100)}%"></div></div>
            </div>
            <div class="flex-wrap text-muted" style="font-size:.8rem">
              <span>Meals missed (all-time): <strong class="text-primary">${e.meals_missed}</strong></span>
              <span>· Knowledge boost: <strong class="text-green">+${num((e.knowledge || 0) / 10, 1)}%</strong></span>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div class="card-title-group">${window.icon("economy", "", 18)}<div><h2>Money Distribution</h2><p class="card-subtitle">Closed-loop economy (total money stays constant)</p></div></div>
          </div>
          <div class="stack-sm">
            <div class="meter-row">
              <span class="meter-label">Public Treasury</span>
              <span class="meter-val">$${num(e.treasury, 1)} (${Math.round(treasuryPct)}%)</span>
              <div class="meter-track"><div class="meter-fill amber" style="width:${treasuryPct}%"></div></div>
            </div>
            <div class="meter-row">
              <span class="meter-label">Citizens Combined</span>
              <span class="meter-val">$${num(e.citizen_money, 1)} (${Math.round(100 - treasuryPct)}%)</span>
              <div class="meter-track"><div class="meter-fill sky" style="width:${100 - treasuryPct}%"></div></div>
            </div>
            <div style="margin-top:.35rem;display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:.45rem">
              ${wealthy.map(c => `<button type="button" class="card-flat" style="padding:.5rem .65rem;text-align:start" data-open-profile="${c.id}">
                <strong style="display:block;font-size:.84rem">${esc(c.name)}</strong>
                <span class="text-amber tabular" style="font-size:.78rem">$${num(c.money, 1)} ${owners.has(c.id) ? "· Owner" : ""}</span>
              </button>`).join("")}
            </div>
          </div>
        </section>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <div class="card-title-group">${window.icon("briefcase", "", 18)}<div><h2>Jobs & Hourly Wages</h2><p class="card-subtitle">Workers earn $2.00/hr · Business owners earn $2.50/hr</p></div></div>
          </div>
          ${jobEntries.length ? `<div class="bar-chart">
            ${jobEntries.map(([job, count]) => `<div class="bar-item">
              <span style="text-transform:capitalize;font-weight:500">${esc(job)}</span>
              <div class="bar-bg"><div class="bar-fg" style="width:${(count / maxJob) * 100}%"></div></div>
              <span class="tabular" style="font-weight:600">${count}</span>
            </div>`).join("")}
          </div>` : `<p class="text-muted">No active jobs assigned yet.</p>`}
        </section>

        <section class="card">
          <div class="card-header">
            <div class="card-title-group">${window.icon("store", "", 18)}<div><h2>Businesses & Trade</h2><p class="card-subtitle">${(s.businesses || []).length} owner-run business${(s.businesses || []).length === 1 ? "" : "es"}</p></div></div>
          </div>
          ${(s.businesses || []).length ? `<div class="stack-sm">
            ${s.businesses.map(b => {
              const owner = citizenMap().get(b.owner);
              return `<button type="button" class="pair-item" data-open-profile="${b.owner}">
                ${avatarHtml(owner, "avatar-sm")}
                <div style="flex:1;min-width:0">
                  <strong style="display:block;font-size:.88rem;text-transform:capitalize">${esc(b.kind)} Enterprise</strong>
                  <span class="text-muted" style="font-size:.76rem">Owner: ${esc(owner?.name || `#${b.owner}`)} · Founded ${esc(simDateFromDay(b.founded_day))}</span>
                </div>
                <span class="badge badge-amber">$2.50/hr</span>
              </button>`;
            }).join("")}
          </div>` : `<div class="notice">${window.icon("info", "", 16)}<div><strong>No businesses yet.</strong> Adults open businesses once they reach skill 50 in their job and hold $100+ savings (fee: $50 to treasury). Note: citizen-to-citizen market trade is not yet implemented in the backend.</div></div>`}
        </section>
      </div>

      <section class="card">
        <div class="card-header">
          <div class="card-title-group">${window.icon("activity", "", 18)}<div><h2>Live Session Trends</h2><p class="card-subtitle">Collected across live API polls during this session (${state.historySamples.length} points). Multi-day archive requires a backend history endpoint.</p></div></div>
        </div>
        <div class="grid-2" style="gap:.75rem">
          <div class="sparkline-card">
            <div style="display:flex;justify-content:space-between;font-size:.8rem"><span class="text-secondary">Food Stock</span><strong class="text-green tabular">${fmtInt(e.food)}</strong></div>
            ${sparklineSvg(state.historySamples.map(x => x.food), "#34b87a")}
          </div>
          <div class="sparkline-card">
            <div style="display:flex;justify-content:space-between;font-size:.8rem"><span class="text-secondary">Treasury</span><strong class="text-amber tabular">$${fmtInt(e.treasury)}</strong></div>
            ${sparklineSvg(state.historySamples.map(x => x.treasury), "#e5a93c")}
          </div>
        </div>
      </section>
    </div>`;
  }

  // ---------- 7. COMMUNITY ----------
  function renderCommunity() {
    const s = state.community, e = state.economy, t = state.world.time;
    const living = state.world.citizens.filter(c => c.stage !== "deceased");
    const adults = living.filter(c => c.age >= 18);
    const youth = living.filter(c => c.age >= 5 && c.age < 18);
    const leader = citizenMap().get(s.leader);
    const groups = s.friend_groups || [];
    const rels = [...state.relationships].sort((a, b) => (b.bond ? 1 : 0) - (a.bond ? 1 : 0) || b.affection - a.affection);

    const daysToFoundingDay = 365 - (t.day % 365);
    const daysToTaxVote = t.day <= 180 ? 180 - t.day : (365 - t.day) + 180;

    return `<div class="view-section">
      <div class="page-head">
        <div>
          <h1>Community & Governance</h1>
          <p>Leadership elections, taxes, village school, friend circles, and citizen relationships.</p>
        </div>
      </div>

      <section class="stats-grid">
        <article class="stat-card">
          <div class="stat-top"><span>Elected Leader</span><span class="stat-icon amber">${window.icon("crown", "", 16)}</span></div>
          <div class="stat-value" style="font-size:1.35rem">${esc(leader ? leader.name : "None yet")}</div>
          <div class="stat-foot">${adults.length}/${GOVERNANCE_MIN_ADULTS} adults for elections</div>
        </article>
        <article class="stat-card">
          <div class="stat-top"><span>Tax Rate</span><span class="stat-icon sky">${window.icon("shield", "", 16)}</span></div>
          <div class="stat-value">${Math.round((s.tax || 0) * 100)}%</div>
          <div class="stat-foot">Next vote in ${daysToTaxVote} sim days</div>
        </article>
        <article class="stat-card">
          <div class="stat-top"><span>Village School</span><span class="stat-icon green">${window.icon("graduation", "", 16)}</span></div>
          <div class="stat-value">${s.school ? "Built" : "Pending"}</div>
          <div class="stat-foot">${s.school ? "Active learning boost" : `${Math.round(e.wood)}/150 wood · ${youth.length}/3 youth`}</div>
        </article>
        <article class="stat-card">
          <div class="stat-top"><span>Founding Day</span><span class="stat-icon teal">${window.icon("sparkles", "", 16)}</span></div>
          <div class="stat-value">${daysToFoundingDay}d</div>
          <div class="stat-foot">Next festival (+15 happiness)</div>
        </article>
      </section>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <div class="card-title-group">${window.icon("users", "", 18)}<div><h2>Friend Groups</h2><p class="card-subtitle">Connected clusters with affection ≥ 30</p></div></div>
          </div>
          ${groups.length ? `<div class="stack-sm">
            ${groups.map((grp, idx) => `<div class="card-flat">
              <div style="font-size:.76rem;color:var(--text-muted);margin-bottom:.42rem;font-weight:600;text-transform:uppercase;letter-spacing:.05em">Circle ${idx + 1} · ${grp.length} members</div>
              <div class="link-chip-row">
                ${grp.map(id => {
                  const c = citizenMap().get(id);
                  return `<button type="button" class="person-link-chip" data-open-profile="${id}">${avatarHtml(c, "avatar-sm")}<span>${esc(c?.name || `#${id}`)}</span></button>`;
                }).join("")}
              </div>
            </div>`).join("")}
          </div>` : `<p class="text-muted">No friend groups formed yet (requires mutual affection of 30+).</p>`}
        </section>

        <section class="card">
          <div class="card-header">
            <div class="card-title-group">${window.icon("crown", "", 18)}<div><h2>Governance Overview</h2><p class="card-subtitle">Elections occur every 4 simulation years</p></div></div>
          </div>
          <div class="stack-sm">
            ${leader ? `<button type="button" class="pair-item" data-open-profile="${leader.id}">
              ${avatarHtml(leader)}
              <div style="flex:1">
                <strong style="display:block">${esc(leader.name)} (Current Leader)</strong>
                <span class="text-muted" style="font-size:.78rem">Elected ${s.elected_day != null ? simDateFromDay(s.elected_day) : "recently"}</span>
              </div>
              <span class="badge badge-amber">Term: 4y</span>
            </button>` : `<div class="notice">${window.icon("info", "", 16)}<div><strong>Awaiting Democracy.</strong> Once the civilization reaches <strong>${GOVERNANCE_MIN_ADULTS} living adults</strong>, citizens automatically vote for their first leader. Currently there are ${adults.length} adult${adults.length === 1 ? "" : "s"}.</div></div>`}
            <div class="card-flat" style="font-size:.84rem;color:var(--text-secondary)">
              <strong>Yearly Tax Vote Rule:</strong> On Day 180, adults vote on adjusting tax to <strong>10%</strong> when treasury &lt; $300, or <strong>3%</strong> otherwise.
            </div>
          </div>
        </section>
      </div>

      <section class="card">
        <div class="card-header">
          <div class="card-title-group">${window.icon("heart", "", 18)}<div><h2>Relationships Network (${rels.length})</h2><p class="card-subtitle">Affection, trust, talks, and conflicts from GET /relationships</p></div></div>
        </div>
        ${rels.length ? `<div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Citizens</th><th>Stage</th><th>Affection</th><th>Trust</th><th>Talks</th><th>Conflicts</th></tr></thead>
            <tbody>
              ${rels.map(r => {
                const a = citizenMap().get(r.a_id), b = citizenMap().get(r.b_id);
                return `<tr>
                  <td>
                    <div class="flex-wrap" style="gap:.35rem">
                      <span class="avatar-stack">${avatarHtml(a, "avatar-sm")}${avatarHtml(b, "avatar-sm")}</span>
                      <span><button type="button" style="font-weight:600" data-open-profile="${r.a_id}">${esc(a?.name || r.a_id)}</button> & <button type="button" style="font-weight:600" data-open-profile="${r.b_id}">${esc(b?.name || r.b_id)}</button></span>
                    </div>
                  </td>
                  <td><span class="badge ${r.bond === "married" ? "badge-green" : r.bond === "partner" ? "badge-amber" : "badge-sky"}">${esc(r.stage)}</span></td>
                  <td style="min-width:110px"><div class="meter-row"><span class="meter-val">${Math.round(r.affection)}</span><div class="meter-track"><div class="meter-fill" style="width:${r.affection}%"></div></div></div></td>
                  <td style="min-width:110px"><div class="meter-row"><span class="meter-val">${Math.round(r.trust)}</span><div class="meter-track"><div class="meter-fill sky" style="width:${r.trust}%"></div></div></div></td>
                  <td class="tabular">${r.talks}</td>
                  <td class="tabular ${r.conflicts ? "text-rose" : "text-muted"}">${r.conflicts}</td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>` : `<p class="text-muted">No relationships recorded yet.</p>`}
      </section>
    </div>`;
  }

  // ---------- 8. SETTINGS ----------
  function renderSettings() {
    const p = state.prefs;
    return `<div class="view-section">
      <div class="page-head">
        <div>
          <h1>Settings & Controls</h1>
          <p>Founder admin actions, display/3D performance preferences, and live API health diagnostics.</p>
        </div>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <div class="card-title-group">${window.icon("shield", "", 18)}<div><h2>Founder Admin Controls</h2><p class="card-subtitle">Protected by X-Admin-Token (stored in sessionStorage only)</p></div></div>
          </div>
          <div class="stack-md">
            <div class="field">
              <label for="admin-token-input">Founder Token</label>
              <div style="display:flex;gap:.45rem">
                <input id="admin-token-input" type="password" value="${esc(state.adminToken)}" placeholder="Enter GENESIS_ADMIN_TOKEN" style="flex:1">
                <button type="button" class="btn btn-icon" id="toggle-token-vis" aria-label="Toggle token visibility">${window.icon("eye", "", 17)}</button>
              </div>
            </div>

            <div class="flex-wrap">
              <button type="button" class="btn btn-amber" id="ctrl-pause">${window.icon("pause", "", 16)}<span>Pause</span></button>
              <button type="button" class="btn btn-primary" id="ctrl-resume">${window.icon("play", "", 16)}<span>Resume</span></button>
              <select id="ctrl-speed" aria-label="Simulation speed">
                <option value="">Set speed…</option>
                <option value="1">1x (1 week = 1 year)</option>
                <option value="7">7x (1 day = 1 year)</option>
                <option value="30">30x</option>
                <option value="100">100x</option>
                <option value="365">365x</option>
              </select>
            </div>

            <div style="border-top:1px solid var(--border-subtle);padding-top:.85rem">
              <h3 style="margin-bottom:.5rem">Add Unrelated Newcomer</h3>
              <div class="form-row">
                <div class="field">
                  <label for="newcomer-name">Name</label>
                  <input id="newcomer-name" type="text" maxlength="40" placeholder="e.g. Selvi">
                </div>
                <div class="field" style="flex:0 1 130px">
                  <label for="newcomer-gender">Gender</label>
                  <select id="newcomer-gender"><option value="female">female</option><option value="male">male</option></select>
                </div>
                <button type="button" class="btn btn-primary" id="newcomer-add">${window.icon("plus", "", 16)}<span>Add</span></button>
              </div>
            </div>

            <div style="border-top:1px solid var(--border-subtle);padding-top:.85rem">
              <h3 style="margin-bottom:.5rem">World Persistence (.db)</h3>
              <div class="flex-wrap">
                <button type="button" class="btn" id="world-save-btn">${window.icon("download", "", 16)}<span>Download Save</span></button>
                <label class="btn" style="cursor:pointer">
                  ${window.icon("upload", "", 16)}<span>Load Save</span>
                  <input type="file" id="world-load-input" accept=".db" class="sr-only">
                </label>
              </div>
            </div>
            <div id="admin-feedback" aria-live="polite"></div>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div class="card-title-group">${window.icon("settings", "", 18)}<div><h2>Display & 3D Performance</h2><p class="card-subtitle">Optimized for Android mobile battery & smoothness</p></div></div>
          </div>
          <div class="stack-sm">
            <div class="field">
              <label for="pref-refresh">Auto-Refresh Interval</label>
              <select id="pref-refresh">
                <option value="5" ${p.refreshSec === 5 ? "selected" : ""}>Every 5 seconds</option>
                <option value="10" ${p.refreshSec === 10 ? "selected" : ""}>Every 10 seconds (Recommended)</option>
                <option value="30" ${p.refreshSec === 30 ? "selected" : ""}>Every 30 seconds (Battery saver)</option>
                <option value="0" ${p.refreshSec === 0 ? "selected" : ""}>Manual only</option>
              </select>
            </div>
            <div class="toggle-row">
              <div><strong>Citizen Name Labels</strong><div class="text-muted" style="font-size:.78rem">Floating clickable labels in 3D World</div></div>
              <input type="checkbox" class="switch-input" data-pref="showCitizenLabels" ${p.showCitizenLabels ? "checked" : ""}>
            </div>
            <div class="toggle-row">
              <div><strong>Building Labels</strong><div class="text-muted" style="font-size:.78rem">Show Farm, Plaza, School, River markers</div></div>
              <input type="checkbox" class="switch-input" data-pref="showBuildingLabels" ${p.showBuildingLabels ? "checked" : ""}>
            </div>
            <div class="toggle-row">
              <div><strong>Activity Indicators</strong><div class="text-muted" style="font-size:.78rem">Color dots & live action text on labels</div></div>
              <input type="checkbox" class="switch-input" data-pref="showActivity" ${p.showActivity ? "checked" : ""}>
            </div>
            <div class="toggle-row">
              <div><strong>High-Quality Shadows & DPR</strong><div class="text-muted" style="font-size:.78rem">Turn off on older Android phones for smoother FPS</div></div>
              <input type="checkbox" class="switch-input" data-pref="highQuality" ${p.highQuality ? "checked" : ""}>
            </div>
            <div class="toggle-row">
              <div><strong>Seasonal Weather Particles</strong><div class="text-muted" style="font-size:.78rem">Autumn rain, Winter snow, Spring blossoms</div></div>
              <input type="checkbox" class="switch-input" data-pref="weather" ${p.weather ? "checked" : ""}>
            </div>
          </div>
        </section>
      </div>

      <section class="card">
        <div class="card-header">
          <div class="card-title-group">${window.icon("database", "", 18)}<div><h2>API Health Diagnostics</h2><p class="card-subtitle">Verify every connected backend endpoint in real time</p></div></div>
          <button type="button" class="btn btn-sm" id="run-diag-btn">${window.icon("refresh", "", 14)}<span>Test Endpoints</span></button>
        </div>
        ${state.apiHealth.length ? `<div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Endpoint</th><th>Status</th><th>Latency</th><th>Detail</th></tr></thead>
            <tbody>
              ${state.apiHealth.map(r => `<tr>
                <td><code>${esc(r.endpoint)}</code></td>
                <td><span class="badge ${r.ok ? "badge-green" : "badge-rose"}">${r.ok ? "Healthy" : "Error"}</span></td>
                <td class="tabular">${r.ms} ms</td>
                <td class="text-muted">${esc(r.note)}</td>
              </tr>`).join("")}
            </tbody>
          </table>
        </div>` : `<p class="text-muted" style="font-size:.86rem">Click "Test Endpoints" to probe live backend latency.</p>`}
      </section>
    </div>`;
  }

  // ==================== EVENT BINDING ====================
  function bindViewHandlers(view, root) {
    root.querySelectorAll("[data-nav]").forEach(el => el.addEventListener("click", () => navigate(el.dataset.nav)));
    root.querySelectorAll("[data-open-profile]").forEach(el => el.addEventListener("click", () => openCitizenProfile(Number(el.dataset.openProfile))));

    if (view === "citizens") {
      $("#citizen-search", root)?.addEventListener("input", e => {
        state.citizenSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderActiveView();
        const inp = $("#citizen-search");
        if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
      });
      $("#citizen-sort", root)?.addEventListener("change", e => { state.citizenSort = e.target.value; renderActiveView(); });
      root.querySelectorAll("[data-citizen-filter]").forEach(btn => btn.addEventListener("click", () => {
        state.citizenFilter = btn.dataset.citizenFilter;
        renderActiveView();
      }));
    }

    if (view === "conversations") {
      $("#convo-refresh-btn", root)?.addEventListener("click", () => refreshConversations());
      $("#convo-auto-btn", root)?.addEventListener("click", () => {
        state.prefs.convoAutoRefresh = !state.prefs.convoAutoRefresh;
        savePrefs();
        scheduleTimers();
        renderActiveView();
      });
      $("#convo-search", root)?.addEventListener("input", e => {
        state.convoSearch = e.target.value;
        state.convoLimit = 25;
        const pos = e.target.selectionStart;
        renderActiveView();
        const inp = $("#convo-search");
        if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
      });
      $("#convo-citizen-filter", root)?.addEventListener("change", e => { state.convoCitizen = e.target.value; state.convoPair = "all"; state.convoLimit = 25; renderActiveView(); });
      $("#convo-mood-filter", root)?.addEventListener("change", e => { state.convoMood = e.target.value; state.convoLimit = 25; renderActiveView(); });
      $("#convo-kind-filter", root)?.addEventListener("change", e => { state.convoKind = e.target.value; state.convoLimit = 25; renderActiveView(); });
      $("#convo-clear-pair", root)?.addEventListener("click", () => { state.convoPair = "all"; state.convoLimit = 25; renderActiveView(); });
      $("#convo-load-more", root)?.addEventListener("click", () => { state.convoLimit += 25; renderActiveView(); });
      $("#convo-show-all", root)?.addEventListener("click", () => { state.convoLimit = 10000; renderActiveView(); });
      root.querySelectorAll("[data-convo-pair]").forEach(btn => btn.addEventListener("click", () => {
        state.convoPair = btn.dataset.convoPair;
        state.convoLimit = 25;
        renderActiveView();
      }));
    }

    if (view === "activity") {
      $("#activity-search", root)?.addEventListener("input", e => {
        state.activitySearch = e.target.value;
        const pos = e.target.selectionStart;
        renderActiveView();
        const inp = $("#activity-search");
        if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
      });
      root.querySelectorAll("[data-act-filter]").forEach(btn => btn.addEventListener("click", () => {
        state.activityFilter = btn.dataset.actFilter;
        renderActiveView();
      }));
    }

    if (view === "family") {
      const updateZoom = (val) => {
        state.treeZoom = Math.max(0.55, Math.min(1.5, val));
        const stage = $("#tree-stage");
        const badge = $("#tree-zoom-val");
        if (stage) stage.style.transform = `scale(${state.treeZoom})`;
        if (badge) badge.textContent = `${Math.round(state.treeZoom * 100)}%`;
        requestAnimationFrame(drawFamilyLines);
      };
      $("#tree-zoom-in", root)?.addEventListener("click", () => updateZoom(state.treeZoom + 0.15));
      $("#tree-zoom-out", root)?.addEventListener("click", () => updateZoom(state.treeZoom - 0.15));
      $("#tree-zoom-reset", root)?.addEventListener("click", () => updateZoom(1));
      requestAnimationFrame(() => requestAnimationFrame(drawFamilyLines));
    }

    if (view === "settings") {
      const tokenInp = $("#admin-token-input", root);
      const fb = $("#admin-feedback", root);
      const showFb = (msg, ok = true) => {
        if (fb) fb.innerHTML = `<div class="notice ${ok ? "success" : "error"}">${window.icon(ok ? "check" : "alert", "", 16)}<div>${esc(msg)}</div></div>`;
        toast(msg, ok ? "ok" : "err");
      };
      tokenInp?.addEventListener("input", e => {
        state.adminToken = e.target.value;
        sessionStorage.setItem("genesis_admin_token", state.adminToken);
      });
      $("#toggle-token-vis", root)?.addEventListener("click", () => {
        if (tokenInp) tokenInp.type = tokenInp.type === "password" ? "text" : "password";
      });
      const adminPost = async (path, body, okMsg) => {
        try {
          await apiFetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
          showFb(okMsg, true);
          await refreshCore();
        } catch (err) {
          showFb(`Action failed: ${err.message}`, false);
        }
      };
      $("#ctrl-pause", root)?.addEventListener("click", () => adminPost("/control", { paused: true }, "Simulation paused."));
      $("#ctrl-resume", root)?.addEventListener("click", () => adminPost("/control", { paused: false }, "Simulation resumed."));
      $("#ctrl-speed", root)?.addEventListener("change", e => {
        if (!e.target.value) return;
        const spd = Number(e.target.value);
        adminPost("/control", { speed: spd }, `Simulation speed set to ${spd}x.`);
        e.target.value = "";
      });
      $("#newcomer-add", root)?.addEventListener("click", () => {
        const name = $("#newcomer-name", root)?.value.trim();
        const gender = $("#newcomer-gender", root)?.value || "female";
        if (!name) { showFb("Please enter a newcomer name.", false); return; }
        adminPost("/citizens", { name, gender }, `${name} joined the civilization.`);
      });
      $("#world-save-btn", root)?.addEventListener("click", async () => {
        try {
          const { res } = await apiFetch("/save");
          const blob = await res.blob();
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = `genesis-save-${new Date().toISOString().slice(0, 10)}.db`;
          a.click();
          showFb("World save downloaded.", true);
        } catch (err) { showFb(`Save failed: ${err.message}`, false); }
      });
      $("#world-load-input", root)?.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const confirmed = await openConfirmDialog("Load World Save", `Replace the current live world with "${file.name}"? A backup copy is saved automatically on the server.`);
        if (confirmed) {
          try {
            await apiFetch("/load", { method: "POST", body: file });
            showFb("World loaded successfully.", true);
            await refreshCore();
          } catch (err) { showFb(`Load failed: ${err.message}`, false); }
        }
        e.target.value = "";
      });
      $("#pref-refresh", root)?.addEventListener("change", e => {
        state.prefs.refreshSec = Number(e.target.value);
        savePrefs();
        scheduleTimers();
        toast("Refresh interval updated.");
      });
      root.querySelectorAll("[data-pref]").forEach(sw => sw.addEventListener("change", () => {
        state.prefs[sw.dataset.pref] = sw.checked;
        savePrefs();
        if (state.worldInstance) state.worldInstance.setPrefs(state.prefs);
        syncWorldToolButtons();
      }));
      $("#run-diag-btn", root)?.addEventListener("click", () => runDiagnostics());
    }
  }

  function openConfirmDialog(title, message) {
    return new Promise(resolve => {
      const d = $("#confirm-dialog");
      if (!d) return resolve(confirm(message));
      d.innerHTML = `
        <div class="modal-header"><h1 id="confirm-title" style="font-size:1.1rem">${esc(title)}</h1></div>
        <div class="modal-body"><p class="text-secondary">${esc(message)}</p></div>
        <form method="dialog" class="modal-footer">
          <button value="cancel" class="btn" autofocus>Cancel</button>
          <button value="ok" class="btn btn-danger">Replace World</button>
        </form>`;
      const onClose = () => {
        const ok = d.returnValue === "ok";
        d.returnValue = "";
        d.removeEventListener("close", onClose);
        resolve(ok);
      };
      d.addEventListener("close", onClose);
      d.showModal();
    });
  }

  // ==================== WORLD HUD TOOLBAR ====================
  function syncWorldToolButtons() {
    $("#world-labels-btn")?.classList.toggle("active", state.prefs.showCitizenLabels);
    $("#world-buildings-btn")?.classList.toggle("active", state.prefs.showBuildingLabels);
    $("#world-activity-btn")?.classList.toggle("active", state.prefs.showActivity);
  }

  function initWorldToolbar() {
    $("#world-labels-btn")?.addEventListener("click", () => {
      state.prefs.showCitizenLabels = !state.prefs.showCitizenLabels;
      savePrefs();
      state.worldInstance?.setPrefs(state.prefs);
      syncWorldToolButtons();
    });
    $("#world-buildings-btn")?.addEventListener("click", () => {
      state.prefs.showBuildingLabels = !state.prefs.showBuildingLabels;
      savePrefs();
      state.worldInstance?.setPrefs(state.prefs);
      syncWorldToolButtons();
    });
    $("#world-activity-btn")?.addEventListener("click", () => {
      state.prefs.showActivity = !state.prefs.showActivity;
      savePrefs();
      state.worldInstance?.setPrefs(state.prefs);
      syncWorldToolButtons();
    });
    $("#world-zoom-in")?.addEventListener("click", () => state.worldInstance?.zoomBy(0.84));
    $("#world-zoom-out")?.addEventListener("click", () => state.worldInstance?.zoomBy(1.18));
    $("#world-reset-btn")?.addEventListener("click", () => state.worldInstance?.resetCamera());
    $("#world-citizen-panel")?.addEventListener("click", ev => {
      const prof = ev.target.closest("[data-open-profile]");
      if (prof) openCitizenProfile(Number(prof.dataset.openProfile));
      const convo = ev.target.closest("[data-filter-convo]");
      if (convo) {
        state.convoCitizen = String(convo.dataset.filterConvo);
        state.convoPair = "all";
        navigate("conversations");
        refreshConversations();
      }
    });
    syncWorldToolButtons();
  }

  // ==================== SWIPEABLE MOBILE DRAWER ====================
  function initDrawer() {
    const drawer = $("#nav-drawer");
    const openBtns = document.querySelectorAll("[data-open-drawer]");
    const closeBtn = $("#drawer-close");
    if (!drawer) return;
    const scroller = drawer.querySelector(".drawer-scroller");
    const sheet = drawer.querySelector(".drawer-sheet");

    async function openDrawer() {
      drawer.showModal();
      if (!CSS.supports("scroll-initial-target", "nearest")) {
        scroller.scrollTo({ left: scroller.offsetWidth, behavior: "instant" });
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      }
      scroller.scrollTo({ left: 0, behavior: "auto" });
    }
    function closeDrawer() {
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: "auto" });
    }

    if (!CSS.supports("animation-timeline: scroll()")) {
      scroller.addEventListener("scroll", () => {
        const ratio = 1 - scroller.scrollLeft / Math.max(sheet.offsetWidth, 1);
        drawer.style.setProperty("--drawer-backdrop", String(Math.max(0, Math.min(1, ratio))));
      });
    }

    const visibleThreshold = 1 / Math.max(window.innerWidth, 1);
    const io = new IntersectionObserver(entries => {
      const entry = entries.at(-1);
      if (entry.intersectionRatio < visibleThreshold && drawer.open) {
        drawer.close();
        openBtns.forEach(b => b.setAttribute("aria-expanded", "false"));
      }
      if (entry.intersectionRatio === 1) {
        openBtns.forEach(b => b.setAttribute("aria-expanded", "true"));
      }
    }, { root: drawer, threshold: [visibleThreshold, 1] });
    io.observe(sheet);

    openBtns.forEach(b => b.addEventListener("click", openDrawer));
    closeBtn?.addEventListener("click", closeDrawer);
    drawer.addEventListener("click", e => {
      if (!sheet.contains(e.target)) { closeDrawer(); return; }
      const nav = e.target.closest("[data-drawer-nav]");
      if (nav) {
        closeDrawer();
        navigate(nav.dataset.nav);
      }
    });
    drawer.addEventListener("cancel", e => {
      if (e.cancelable) { e.preventDefault(); closeDrawer(); }
    });
  }

  // Fallback light dismiss for <dialog closedby="any"> where unsupported
  function initDialogLightDismiss() {
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (e, d) => {
        const r = d.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const d of document.querySelectorAll('dialog[closedby="any"]')) {
        let downOut = false;
        d.addEventListener("pointerdown", e => { downOut = outside(e, d); });
        d.addEventListener("pointerup", e => { if (downOut && outside(e, d)) d.close(); });
      }
    }
  }

  function scheduleTimers() {
    if (state.refreshTimer) clearInterval(state.refreshTimer);
    if (state.convoTimer) clearInterval(state.convoTimer);
    if (state.prefs.refreshSec > 0) {
      state.refreshTimer = setInterval(refreshCore, state.prefs.refreshSec * 1000);
    }
    if (state.prefs.convoAutoRefresh) {
      state.convoTimer = setInterval(() => {
        if (state.view === "conversations") refreshConversations();
      }, 10000);
    }
  }

  // ==================== BOOTSTRAP ====================
  function init() {
    // Delegate sidebar & bottom-nav clicks
    document.body.addEventListener("click", e => {
      const navBtn = e.target.closest(".sidebar [data-nav], .bottom-nav [data-nav]");
      if (navBtn) navigate(navBtn.dataset.nav);
    });

    // Inject static chrome icons
    document.querySelectorAll("[data-icon]").forEach(el => {
      el.innerHTML = window.icon(el.dataset.icon, el.dataset.iconClass || "", Number(el.dataset.iconSize) || 18);
    });

    initDrawer();
    initDialogLightDismiss();
    initWorldToolbar();

    const hashView = location.hash.replace(/^#/, "");
    const startView = VIEWS.some(v => v.id === hashView) ? hashView : (window.GENESIS_DEFAULT_VIEW || "overview");
    navigate(startView, false);

    window.addEventListener("popstate", () => {
      const hv = location.hash.replace(/^#/, "");
      if (VIEWS.some(v => v.id === hv)) navigate(hv, false);
    });

    refreshCore();
    scheduleTimers();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
