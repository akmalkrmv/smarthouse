/**
 * app.js — Screen routing, file upload, plans management
 */
const App = (() => {
    const SCREENS = { upload: 'screenUpload', editor: 'screenEditor', dashboard: 'screenDashboard' };
    const NAVBTNS = { upload: 'navUpload', editor: 'navEditor', dashboard: 'navDashboard' };

    // ── Navigation ────────────────────────────────────────────
    function goTo(name) {
        if (!SCREENS[name]) return;
        Object.values(SCREENS).forEach(id => {
            const el = document.getElementById(id);
            if (el) el.classList.remove('active');
        });
        document.getElementById(SCREENS[name]).classList.add('active');
        Object.entries(NAVBTNS).forEach(([k, id]) => {
            const btn = document.getElementById(id);
            if (btn) btn.classList.toggle('active', k === name);
        });
        if (name === 'editor') { Editor.init(); Editor.mount(); }
        if (name === 'dashboard') Dashboard.mount();
        if (name === 'upload') renderPlans();
    }

    // ── Upload ────────────────────────────────────────────────
    function initUpload() {
        const fileInput = document.getElementById('fileInput');
        const dropZone = document.getElementById('dropZone');
        fileInput.addEventListener('change', e => { if (e.target.files[0]) handleFile(e.target.files[0]); });
        dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
        dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
        dropZone.addEventListener('drop', e => {
            e.preventDefault(); dropZone.classList.remove('drag-over');
            const f = e.dataTransfer.files[0];
            if (f && f.type.startsWith('image/')) handleFile(f);
            else Toast.show('Please drop an image file', 'error');
        });
    }

    function handleFile(file) {
        const reader = new FileReader();
        reader.onload = e => {
            const dataUrl = e.target.result;
            const img = new Image();
            img.onload = () => {
                // Always create a NEW plan from a new upload
                const planName = file.name.replace(/\.[^.]+$/, '') || `House ${Store.getPlans().length + 1}`;
                Store.createPlan(dataUrl, img.naturalWidth, img.naturalHeight, planName);
                unlockNav();
                Toast.show('✅ New floor plan created!', 'success');
                goTo('editor');
            };
            img.src = dataUrl;
        };
        reader.readAsDataURL(file);
    }

    // ── Demo ──────────────────────────────────────────────────
    function loadDemo() {
        const c = document.createElement('canvas');
        c.width = 800; c.height = 600;
        const ctx = c.getContext('2d');

        ctx.fillStyle = '#1e2a3a'; ctx.fillRect(0, 0, 800, 600);
        ctx.strokeStyle = '#7ca4d4'; ctx.lineWidth = 6; ctx.strokeRect(40, 40, 720, 520);
        ctx.lineWidth = 4;
        [[340, 40, 340, 560], [560, 40, 560, 320], [40, 320, 760, 320]].forEach(([x1, y1, x2, y2]) => {
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        });
        ctx.fillStyle = 'rgba(79,142,247,.15)';
        [[60, 100, 120, 50], [360, 50, 80, 120], [580, 50, 80, 120], [100, 360, 100, 60]].forEach(([x, y, w, h]) => {
            ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.fill();
        });
        ctx.strokeStyle = 'rgba(255,255,255,.03)'; ctx.lineWidth = 1;
        for (let x = 40; x <= 760; x += 40) { ctx.beginPath(); ctx.moveTo(x, 40); ctx.lineTo(x, 560); ctx.stroke(); }
        for (let y = 40; y <= 560; y += 40) { ctx.beginPath(); ctx.moveTo(40, y); ctx.lineTo(760, y); ctx.stroke(); }
        ctx.fillStyle = '#8a97b8'; ctx.font = '12px Inter,sans-serif';
        ctx.textAlign = 'left'; ctx.fillText('Demo Floor Plan — 1 square = 1m²', 48, 580);
        const dataUrl = c.toDataURL('image/png');

        Store.createPlan(dataUrl, 800, 600, 'Demo House');
        const demoRooms = [
            { name: 'Living Room', color: '#4f8ef7', points: [{ x: .05, y: .07 }, { x: .425, y: .07 }, { x: .425, y: .53 }, { x: .05, y: .53 }] },
            { name: 'Bedroom 1', color: '#7c5dff', points: [{ x: .425, y: .07 }, { x: .7, y: .07 }, { x: .7, y: .33 }, { x: .425, y: .33 }] },
            { name: 'Bedroom 2', color: '#06b6d4', points: [{ x: .7, y: .07 }, { x: .95, y: .07 }, { x: .95, y: .53 }, { x: .7, y: .53 }] },
            { name: 'Kitchen', color: '#22c55e', points: [{ x: .05, y: .53 }, { x: .425, y: .53 }, { x: .425, y: .93 }, { x: .05, y: .93 }] },
            { name: 'Bathroom', color: '#f59e0b', points: [{ x: .425, y: .53 }, { x: .7, y: .53 }, { x: .7, y: .93 }, { x: .425, y: .93 }] },
            { name: 'Hallway', color: '#ef4444', points: [{ x: .7, y: .53 }, { x: .95, y: .53 }, { x: .95, y: .93 }, { x: .7, y: .93 }] },
        ];
        demoRooms.forEach(r => Store.addRoom({ id: 'room_' + Date.now() + '_' + Math.random(), ...r, points: r.points }));

        unlockNav();
        Toast.show('🏠 Demo house loaded with 6 rooms!', 'success');
        goTo('dashboard');
    }

    // ── Plans List ────────────────────────────────────────────
    function renderPlans() {
        const section = document.getElementById('plansSection');
        const grid = document.getElementById('plansGrid');
        const plans = Store.getPlans();

        if (!plans.length) { section.style.display = 'none'; return; }
        section.style.display = 'block';
        grid.innerHTML = '';

        plans.forEach(plan => {
            const rooms = plan.rooms.length;
            const isActive = Store.getActivePlan()?.id === plan.id;
            const card = document.createElement('div');
            card.className = `plan-card ${isActive ? 'active' : ''}`;

            const thumb = document.createElement('img');
            thumb.src = plan.imageDataUrl;
            thumb.className = 'plan-thumb';
            thumb.alt = plan.name;

            card.innerHTML = `
        <div class="plan-card-body">
          <div class="plan-card-name">${plan.name}</div>
          <div class="plan-card-meta">${rooms} room${rooms !== 1 ? 's' : ''}</div>
          <div class="plan-card-actions">
            <button class="btn-plan-open">Open</button>
            <button class="btn-plan-delete">🗑</button>
          </div>
        </div>`;
            card.insertBefore(thumb, card.firstChild);

            card.querySelector('.btn-plan-open').addEventListener('click', () => openPlan(plan.id));
            card.querySelector('.btn-plan-delete').addEventListener('click', e => {
                e.stopPropagation();
                if (!confirm(`Delete "${plan.name}"?`)) return;
                Store.deletePlan(plan.id);
                renderPlans();
                if (!Store.getPlans().length) { lockNav(); }
                Toast.show('Plan deleted', 'info');
            });
            grid.appendChild(card);
        });
    }

    function openPlan(id) {
        Store.setActivePlan(id);
        unlockNav();
        const plan = Store.getActivePlan();
        Toast.show(`📂 Opened: ${plan.name}`, 'success');
        goTo(plan.rooms.length ? 'dashboard' : 'editor');
    }

    // ── Nav Lock/Unlock ───────────────────────────────────────
    function unlockNav() {
        document.getElementById('navEditor').disabled = false;
        document.getElementById('navDashboard').disabled = false;
    }
    function lockNav() {
        document.getElementById('navEditor').disabled = true;
        document.getElementById('navDashboard').disabled = true;
    }

    // ── Reset ─────────────────────────────────────────────────
    function reset() {
        if (!confirm('Reset everything? All plans and rooms will be deleted.')) return;
        Store.reset();
        lockNav();
        document.getElementById('fileInput').value = '';
        goTo('upload');
        Toast.show('Everything reset', 'info');
    }

    // ── Init ─────────────────────────────────────────────────
    function init() {
        initUpload();
        renderPlans();
        const plan = Store.getActivePlan();
        if (plan) {
            unlockNav();
            goTo(plan.rooms.length ? 'dashboard' : 'editor');
        }
        Store.startScheduler();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    return { goTo, loadDemo, reset };
})();
