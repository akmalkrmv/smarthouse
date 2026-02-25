/**
 * dashboard.js — Room control panel & SVG overlay (updated for multi-plan store)
 */
const Dashboard = (() => {
    let selectedRoomId = null;
    const SPEED_LABELS = ['Off', 'Low', 'Med', 'High', 'Max'];

    function mount() {
        const plan = Store.getActivePlan();
        if (!plan) return;
        const dashImg = document.getElementById('dashFloorPlan');
        dashImg.src = plan.imageDataUrl;

        function onReady() { renderSvgOverlay(); renderRoomsList(); }
        if (dashImg.complete && dashImg.naturalWidth > 0) onReady();
        else dashImg.onload = onReady;

        window.addEventListener('resize', renderSvgOverlay);
    }

    // ── Rooms List ───────────────────────────────────────────
    function renderRoomsList() {
        const el = document.getElementById('dashRoomsList');
        if (!el) return;
        const rooms = Store.getRooms();
        if (!rooms.length) {
            el.innerHTML = '<p class="empty-hint" style="padding:12px">No rooms — go to Edit Rooms to draw some.</p>';
            return;
        }
        el.innerHTML = '';
        rooms.forEach(r => {
            const status = roomStatus(r);
            const onCount = Object.values(r.appliances).filter(a => a.value).length;
            const total = Object.values(r.appliances).length;
            const dotClass = status === 'active' ? 'dot-active' : status === 'partial' ? 'dot-partial' : 'dot-off';
            const isSelected = r.id === selectedRoomId;

            const chip = document.createElement('div');
            chip.className = `dash-room-chip ${isSelected ? 'selected' : ''}`;
            chip.style.setProperty('--room-color', r.color);
            chip.innerHTML = `
        <span class="dot ${dotClass}"></span>
        <span class="dash-room-chip-name">${r.name}</span>
        <span class="dash-room-chip-count">${onCount}/${total}</span>`;
            chip.addEventListener('click', () => selectRoom(r.id));
            el.appendChild(chip);
        });
    }

    // ── SVG Overlay ───────────────────────────────────────────
    function renderSvgOverlay() {
        const svg = document.getElementById('dashSvg');
        const img = document.getElementById('dashFloorPlan');
        const rooms = Store.getRooms();
        const W = img.offsetWidth || 800, H = img.offsetHeight || 600;
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        svg.innerHTML = '';

        rooms.forEach(room => {
            const pts = room.points.map(p => `${p.x * W},${p.y * H}`).join(' ');
            const status = roomStatus(room);

            const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
            poly.setAttribute('points', pts);
            poly.setAttribute('class', `room-poly ${status} ${room.id === selectedRoomId ? 'selected-room' : ''}`);
            poly.style.fill = room.id === selectedRoomId ? room.color + '44' : room.color + '22';
            poly.style.stroke = room.color;
            if (room.id === selectedRoomId) poly.style.strokeWidth = '3';
            poly.addEventListener('click', () => selectRoom(room.id));

            const cx = room.points.reduce((s, p) => s + p.x, 0) / room.points.length * W;
            const cy = room.points.reduce((s, p) => s + p.y, 0) / room.points.length * H;

            const lbl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            lbl.setAttribute('x', cx); lbl.setAttribute('y', cy - 8);
            lbl.setAttribute('class', 'room-label'); lbl.textContent = room.name;

            const ico = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            ico.setAttribute('x', cx); ico.setAttribute('y', cy + 12);
            ico.setAttribute('text-anchor', 'middle'); ico.setAttribute('dominant-baseline', 'central');
            ico.setAttribute('font-size', '13'); ico.setAttribute('pointer-events', 'none');
            ico.textContent = Object.values(room.appliances).filter(a => a.value).map(a => a.icon).slice(0, 3).join('');

            svg.appendChild(poly); svg.appendChild(lbl); svg.appendChild(ico);
        });
        updateHeaderStatus();
    }

    function roomStatus(room) {
        const apps = Object.values(room.appliances);
        const on = apps.filter(a => a.value).length;
        if (on === 0) return ''; if (on === apps.length) return 'active'; return 'partial';
    }

    function updateHeaderStatus() {
        const rooms = Store.getRooms();
        const dot = document.getElementById('statusDot');
        const label = document.getElementById('statusLabel');
        const plan = Store.getActivePlan();
        const planName = plan ? plan.name : '';
        const anyOn = rooms.some(r => Object.values(r.appliances).some(a => a.value));
        const allOn = rooms.length > 0 && rooms.every(r => Object.values(r.appliances).every(a => a.value));
        if (allOn) { dot.className = 'status-dot active'; label.textContent = `${planName} — all on`; }
        else if (anyOn) { dot.className = 'status-dot partial'; label.textContent = `${planName} — some on`; }
        else { dot.className = 'status-dot'; label.textContent = `${planName} — ${rooms.length} room(s)`; }
    }

    // ── Room Selection ────────────────────────────────────────
    function selectRoom(id) {
        selectedRoomId = id;
        renderSvgOverlay();
        renderRoomsList();
        renderPanel(id);
    }

    function renderPanel(id) {
        const room = Store.getRooms().find(r => r.id === id);
        if (!room) return;
        document.getElementById('panelPlaceholder').style.display = 'none';
        document.getElementById('panelRoom').style.display = 'flex';
        document.getElementById('panelRoomName').textContent = room.name;
        const onCount = Object.values(room.appliances).filter(a => a.value).length;
        document.getElementById('panelRoomStatus').textContent =
            onCount === 0 ? 'All off' : `${onCount} appliance${onCount > 1 ? 's' : ''} on`;
        const allOn = Object.values(room.appliances).every(a => a.value);
        document.getElementById('btnMasterToggle').className = `btn-icon-lg ${allOn ? 'master-on' : ''}`;
        renderAppliances(room);
        renderSchedules(room);
        renderSchedAppliances(room);
    }

    // ── Appliance Cards ───────────────────────────────────────
    function renderAppliances(room) {
        const grid = document.getElementById('appliancesGrid');
        grid.innerHTML = '';
        Object.values(room.appliances).forEach((app, idx) => {
            const card = document.createElement('div');
            card.className = `appliance-card ${app.value ? 'on' : ''}`;
            card.style.animationDelay = `${idx * 45}ms`;
            let extra = '';
            if (app.type === 'temp') extra = `<div class="appliance-row"><span class="appliance-value" id="val_${app.id}">${app.temp ?? 22}°C</span></div><input class="appliance-slider" type="range" min="16" max="32" step="1" value="${app.temp ?? 22}" data-room="${room.id}" data-app="${app.id}" data-key="temp"/>`;
            if (app.type === 'dimmer') extra = `<div class="appliance-row"><span class="appliance-value" id="val_${app.id}">${app.level ?? 80}%</span></div><input class="appliance-slider" type="range" min="0" max="100" step="5" value="${app.level ?? 80}" data-room="${room.id}" data-app="${app.id}" data-key="level"/>`;
            if (app.type === 'speed') extra = `<div class="appliance-row"><span class="appliance-value" id="val_${app.id}">${SPEED_LABELS[app.speed ?? 2]}</span></div><input class="appliance-slider" type="range" min="0" max="4" step="1" value="${app.speed ?? 2}" data-room="${room.id}" data-app="${app.id}" data-key="speed"/>`;
            card.innerHTML = `
        <div class="appliance-row">
          <span class="appliance-icon">${app.icon}</span>
          <div class="appliance-toggle"></div>
        </div>
        <div><div class="appliance-name">${app.name}</div><div class="appliance-status">${app.value ? 'On' : 'Off'}</div></div>
        ${extra}`;

            card.addEventListener('click', e => {
                if (e.target.classList.contains('appliance-slider')) return;
                toggleAppliance(room.id, app.id);
            });
            card.querySelectorAll('.appliance-slider').forEach(sl => {
                sl.addEventListener('click', e => e.stopPropagation());
                sl.addEventListener('input', e => setLevel(e.target.dataset.room, e.target.dataset.app, e.target.dataset.key, e.target.value));
            });
            grid.appendChild(card);
        });
    }

    function toggleAppliance(roomId, appId) {
        const room = Store.getRooms().find(r => r.id === roomId);
        if (!room) return;
        const app = room.appliances[appId];
        Store.updateAppliance(roomId, appId, { value: !app.value });
        renderPanel(roomId); renderSvgOverlay(); renderRoomsList();
        Toast.show(`${app.icon} ${app.name} ${!app.value ? 'OFF' : 'ON'}`, 'info');
    }

    function setLevel(roomId, appId, key, val) {
        val = parseFloat(val);
        Store.updateAppliance(roomId, appId, { [key]: val });
        const el = document.getElementById(`val_${appId}`);
        if (el) {
            if (key === 'temp') el.textContent = `${val}°C`;
            if (key === 'level') el.textContent = `${val}%`;
            if (key === 'speed') el.textContent = SPEED_LABELS[Math.round(val)] || val;
        }
    }

    function masterToggle() {
        const room = Store.getRooms().find(r => r.id === selectedRoomId);
        if (!room) return;
        const allOn = Object.values(room.appliances).every(a => a.value);
        Object.keys(room.appliances).forEach(aid => Store.updateAppliance(selectedRoomId, aid, { value: !allOn }));
        renderPanel(selectedRoomId); renderSvgOverlay(); renderRoomsList();
        Toast.show(`All ${!allOn ? 'ON' : 'OFF'} — ${room.name}`, 'info');
    }

    // ── Schedules ─────────────────────────────────────────────
    let selectedSchedApps = new Set();

    function renderSchedAppliances(room) {
        const el = document.getElementById('schedAppliances');
        el.innerHTML = '';
        Object.values(room.appliances).forEach(a => {
            const chip = document.createElement('span');
            chip.className = `sched-chip ${selectedSchedApps.has(a.id) ? 'selected' : ''}`;
            chip.textContent = `${a.icon} ${a.name}`;
            chip.addEventListener('click', () => {
                if (selectedSchedApps.has(a.id)) { selectedSchedApps.delete(a.id); chip.classList.remove('selected'); }
                else { selectedSchedApps.add(a.id); chip.classList.add('selected'); }
            });
            el.appendChild(chip);
        });
    }

    function saveSchedule() {
        if (!selectedRoomId) return;
        const onTime = document.getElementById('schedOnTime').value;
        const offTime = document.getElementById('schedOffTime').value;
        if (!onTime && !offTime) { Toast.show('Set at least one time', 'error'); return; }
        if (!selectedSchedApps.size) { Toast.show('Select appliances to schedule', 'error'); return; }
        Store.addSchedule(selectedRoomId, { onTime, offTime, appliances: [...selectedSchedApps] });
        selectedSchedApps = new Set();
        document.getElementById('schedOnTime').value = '';
        document.getElementById('schedOffTime').value = '';
        const room = Store.getRooms().find(r => r.id === selectedRoomId);
        renderSchedules(room); renderSchedAppliances(room);
        Toast.show('Schedule saved!', 'success');
    }

    function renderSchedules(room) {
        const el = document.getElementById('scheduleList');
        if (!room.schedules.length) { el.innerHTML = ''; return; }
        el.innerHTML = '';
        room.schedules.forEach(s => {
            const icons = (s.appliances || []).map(aid => room.appliances[aid]?.icon || '').join('');
            const row = document.createElement('div');
            row.className = 'schedule-entry';
            row.innerHTML = `<span>${icons} ${s.onTime ? '🟢' + s.onTime : ''} ${s.offTime ? '🔴' + s.offTime : ''}</span>`;
            const btn = document.createElement('button');
            btn.className = 'del-btn'; btn.textContent = '✕';
            btn.addEventListener('click', () => deleteSchedule(room.id, s.id));
            row.appendChild(btn); el.appendChild(row);
        });
    }

    function deleteSchedule(roomId, schedId) {
        Store.deleteSchedule(roomId, schedId);
        const room = Store.getRooms().find(r => r.id === roomId);
        if (room) renderSchedules(room);
        Toast.show('Schedule deleted', 'info');
    }

    // expose toggleSchedApp for existing inline usage (now unused but safe to keep)
    function toggleSchedApp() { }

    return {
        mount, renderSvgOverlay, renderRoomsList, selectRoom,
        masterToggle, saveSchedule, deleteSchedule, setLevel, toggleSchedApp,
    };
})();
