/**
 * store.js — Multi-plan state management
 * Each floor plan is a separate "plan" with its own rooms & appliances.
 */
const Store = (() => {
  const KEY = 'smarthouseV2';

  const APPLIANCE_DEFAULTS = [
    { id: 'electricity', name: 'Power', icon: '⚡', type: 'toggle', value: false },
    { id: 'lights', name: 'Lights', icon: '💡', type: 'dimmer', value: false, level: 80 },
    { id: 'ac', name: 'AC', icon: '❄️', type: 'temp', value: false, temp: 22 },
    { id: 'heater', name: 'Heater', icon: '🔥', type: 'temp', value: false, temp: 24 },
    { id: 'fan', name: 'Fan', icon: '🌀', type: 'speed', value: false, speed: 2 },
    { id: 'tv', name: 'TV', icon: '📺', type: 'toggle', value: false },
  ];

  function defaultState() { return { plans: [], activePlanId: null }; }

  let state = load();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch { }
    return defaultState();
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { }
  }

  // ── Plans ──────────────────────────────────────────────────
  function getPlans() { return state.plans; }

  function getActivePlan() {
    return state.plans.find(p => p.id === state.activePlanId) || null;
  }

  function createPlan(imageDataUrl, w, h, name) {
    const plan = {
      id: 'plan_' + Date.now(),
      name: name || `House ${state.plans.length + 1}`,
      imageDataUrl,
      imageNaturalWidth: w,
      imageNaturalHeight: h,
      rooms: [],
      createdAt: new Date().toISOString(),
    };
    state.plans.push(plan);
    state.activePlanId = plan.id;
    save();
    return plan;
  }

  function setActivePlan(id) {
    if (state.plans.find(p => p.id === id)) {
      state.activePlanId = id;
      save();
      return true;
    }
    return false;
  }

  function deletePlan(id) {
    state.plans = state.plans.filter(p => p.id !== id);
    if (state.activePlanId === id) {
      state.activePlanId = state.plans.length ? state.plans[state.plans.length - 1].id : null;
    }
    save();
  }

  function renamePlan(id, name) {
    const plan = state.plans.find(p => p.id === id);
    if (plan && name.trim()) { plan.name = name.trim(); save(); }
  }

  // ── Rooms (always on active plan) ──────────────────────────
  function getRooms() {
    const plan = getActivePlan();
    return plan ? plan.rooms : [];
  }

  function addRoom(room) {
    const plan = getActivePlan();
    if (!plan) return null;
    room.appliances = {};
    APPLIANCE_DEFAULTS.forEach(a => { room.appliances[a.id] = { ...a }; });
    room.schedules = [];
    plan.rooms.push(room);
    save();
    return room;
  }

  function updateRoom(id, changes) {
    const plan = getActivePlan();
    if (!plan) return;
    const r = plan.rooms.find(r => r.id === id);
    if (r) { Object.assign(r, changes); save(); }
  }

  function deleteRoom(id) {
    const plan = getActivePlan();
    if (!plan) return;
    plan.rooms = plan.rooms.filter(r => r.id !== id);
    save();
  }

  function clearAllRooms() {
    const plan = getActivePlan();
    if (!plan) return;
    plan.rooms = [];
    save();
  }

  // ── Appliances ─────────────────────────────────────────────
  function updateAppliance(roomId, appId, changes) {
    const plan = getActivePlan();
    if (!plan) return;
    const room = plan.rooms.find(r => r.id === roomId);
    if (room && room.appliances[appId]) {
      Object.assign(room.appliances[appId], changes);
      save();
    }
  }

  // ── Schedules ──────────────────────────────────────────────
  function addSchedule(roomId, entry) {
    const plan = getActivePlan();
    if (!plan) return;
    const room = plan.rooms.find(r => r.id === roomId);
    if (room) { room.schedules.push({ id: Date.now(), ...entry }); save(); }
  }

  function deleteSchedule(roomId, schedId) {
    const plan = getActivePlan();
    if (!plan) return;
    const room = plan.rooms.find(r => r.id === roomId);
    if (room) { room.schedules = room.schedules.filter(s => s.id !== schedId); save(); }
  }

  // ── Misc ───────────────────────────────────────────────────
  function reset() {
    state = defaultState();
    localStorage.removeItem(KEY);
  }

  function startScheduler() {
    function check() {
      const plan = getActivePlan();
      if (!plan) return;
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      plan.rooms.forEach(room => {
        (room.schedules || []).forEach(s => {
          if (s.onTime === hhmm) {
            (s.appliances || []).forEach(aid => { if (room.appliances[aid]) room.appliances[aid].value = true; });
            save(); Toast.show(`⏰ ${room.name}: Scheduled ON`, 'info');
          }
          if (s.offTime === hhmm) {
            (s.appliances || []).forEach(aid => { if (room.appliances[aid]) room.appliances[aid].value = false; });
            save(); Toast.show(`⏰ ${room.name}: Scheduled OFF`, 'info');
          }
        });
      });
    }
    check();
    setInterval(check, 60000);
  }

  return {
    getPlans, getActivePlan, createPlan, setActivePlan, deletePlan, renamePlan,
    getRooms, addRoom, updateRoom, deleteRoom, clearAllRooms,
    updateAppliance, addSchedule, deleteSchedule,
    reset, startScheduler,
  };
})();

/* ── Toast ─────────────────────────────────────────────────── */
const Toast = (() => {
  let timer;
  function show(msg, type = 'info') {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = `toast show ${type}`;
    clearTimeout(timer);
    timer = setTimeout(() => { el.className = 'toast'; }, 3200);
  }
  return { show };
})();
