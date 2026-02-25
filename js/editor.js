/**
 * editor.js — Room drawing tool on the floor plan canvas
 * Fix: uses addEventListener (not inline onclick) so delete always works.
 */
const Editor = (() => {
    let canvas, ctx, img;
    let tool = 'draw';
    let currentPoints = [];
    let selectedRoomId = null;
    let isDrawing = false;
    let rectStart = null;
    let mousePos = null;

    const PALETTE = [
        '#4f8ef7', '#7c5dff', '#06b6d4', '#22c55e',
        '#f59e0b', '#ef4444', '#ec4899', '#14b8a6',
        '#8b5cf6', '#f97316', '#84cc16', '#6366f1',
    ];
    let colorIdx = 0;

    // ── Init ──────────────────────────────────────────────────
    function init() {
        canvas = document.getElementById('editorCanvas');
        img = document.getElementById('floorPlanImg');

        // Clone to remove stale listeners
        const fresh = canvas.cloneNode(false);
        canvas.parentNode.replaceChild(fresh, canvas);
        canvas = fresh;
        ctx = canvas.getContext('2d');

        canvas.addEventListener('click', onCanvasClick);
        canvas.addEventListener('dblclick', onCanvasDblClick);
        canvas.addEventListener('mousemove', onCanvasMove);
        canvas.addEventListener('mousedown', onMouseDown);
        canvas.addEventListener('mouseup', onMouseUp);

        syncSize();
        redraw();
    }

    function syncSize() {
        if (!canvas || !img) return;
        const w = img.offsetWidth;
        const h = img.offsetHeight;
        if (w > 0 && h > 0) { canvas.width = w; canvas.height = h; }
    }

    function pos(e) {
        const r = canvas.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    function toFrac(x, y) { return { x: x / canvas.width, y: y / canvas.height }; }
    function toPx(fx, fy) { return { x: fx * canvas.width, y: fy * canvas.height }; }

    // ── Canvas Events ─────────────────────────────────────────
    function onCanvasClick(e) {
        if (tool === 'draw') drawClick(e);
        else if (tool === 'select') selectClick(e);
        else if (tool === 'smart') smartClick(e);
    }
    function onCanvasDblClick(e) {
        if (tool !== 'draw' || currentPoints.length < 3) return;
        currentPoints.pop();
        closePolygon();
    }
    function onCanvasMove(e) {
        mousePos = pos(e);
        if ((tool === 'draw' && isDrawing) || (tool === 'rect' && rectStart)) redraw();
    }
    function onMouseDown(e) { if (tool === 'rect') rectStart = pos(e); }
    function onMouseUp(e) {
        if (tool !== 'rect' || !rectStart) return;
        const end = pos(e);
        const x1 = Math.min(rectStart.x, end.x), y1 = Math.min(rectStart.y, end.y);
        const x2 = Math.max(rectStart.x, end.x), y2 = Math.max(rectStart.y, end.y);
        rectStart = null;
        if (x2 - x1 < 8 || y2 - y1 < 8) { Toast.show('Drag to draw a rectangle', 'error'); redraw(); return; }
        finishRoom([toFrac(x1, y1), toFrac(x2, y1), toFrac(x2, y2), toFrac(x1, y2)]);
    }

    // ── Draw Tool ─────────────────────────────────────────────
    function drawClick(e) {
        const p = pos(e);
        if (currentPoints.length >= 3) {
            const fp = currentPoints[0];
            if (Math.hypot(p.x - fp.x, p.y - fp.y) < 16) { closePolygon(); return; }
        }
        currentPoints.push(p);
        isDrawing = true;
        redraw();
    }
    function closePolygon() {
        if (currentPoints.length < 3) return;
        const fracs = currentPoints.map(p => toFrac(p.x, p.y));
        currentPoints = []; isDrawing = false; mousePos = null;
        finishRoom(fracs);
    }

    // ── Select Tool ───────────────────────────────────────────
    function selectClick(e) {
        const { x, y } = pos(e);
        let found = null;
        for (const room of Store.getRooms()) {
            if (ptInPoly(x, y, room.points.map(p => toPx(p.x, p.y)))) { found = room.id; break; }
        }
        selectedRoomId = found;
        renderRoomList();
        redraw();
    }

    // ── Smart Detect Tool ─────────────────────────────────────
    function smartClick(e) {
        const { x, y } = pos(e);
        setHint('🔍 Detecting room boundary…');
        setTimeout(() => {
            try {
                const fracs = floodDetect(x, y);
                if (fracs) finishRoom(fracs);
            } catch (err) { Toast.show('Smart detect failed: ' + err.message, 'error'); }
            updateHint();
        }, 30);
    }

    function floodDetect(canvasX, canvasY) {
        const natW = img.naturalWidth || img.offsetWidth;
        const natH = img.naturalHeight || img.offsetHeight;
        const SCALE = Math.min(1, 700 / Math.max(natW, natH));
        const W = Math.max(1, Math.round(natW * SCALE));
        const H = Math.max(1, Math.round(natH * SCALE));

        const off = document.createElement('canvas');
        off.width = W; off.height = H;
        const octx = off.getContext('2d');
        octx.drawImage(img, 0, 0, W, H);
        const { data } = octx.getImageData(0, 0, W, H);

        const sx = Math.min(W - 1, Math.max(0, Math.round((canvasX / canvas.width) * W)));
        const sy = Math.min(H - 1, Math.max(0, Math.round((canvasY / canvas.height) * H)));

        function lum(x, y) { const i = (y * W + x) * 4; return data[i] * .299 + data[i + 1] * .587 + data[i + 2] * .114; }
        const startLum = lum(sx, sy);
        if (startLum < 80) { Toast.show('Click inside a light room area', 'error'); return null; }

        const DIFF = 55;
        const visited = new Uint8Array(W * H);
        const q = [[sx, sy]], region = [];
        visited[sy * W + sx] = 1;
        let head = 0;
        while (head < q.length) {
            const [x, y] = q[head++];
            region.push([x, y]);
            if (region.length > 100000) break;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const nx = x + dx, ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                const idx = ny * W + nx;
                if (visited[idx]) continue;
                visited[idx] = 1;
                if (Math.abs(lum(nx, ny) - startLum) < DIFF) q.push([nx, ny]);
            }
        }
        if (region.length < 50) { Toast.show('Region too small — click inside a room', 'error'); return null; }

        let sumX = 0, sumY = 0;
        region.forEach(([x, y]) => { sumX += x; sumY += y; });
        const cx = sumX / region.length, cy = sumY / region.length;

        const rSet = new Set(region.map(([x, y]) => y * W + x));
        const boundary = region.filter(([x, y]) =>
            [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some(([nx, ny]) => nx < 0 || ny < 0 || nx >= W || ny >= H || !rSet.has(ny * W + nx))
        );

        const N = 28, step = (Math.PI * 2) / N, sectors = new Map();
        boundary.forEach(([x, y]) => {
            const angle = Math.atan2(y - cy, x - cx);
            const sec = Math.floor(((angle + Math.PI * 2) % (Math.PI * 2)) / step);
            const dist = Math.hypot(x - cx, y - cy);
            if (!sectors.has(sec) || dist > sectors.get(sec).dist) sectors.set(sec, { x, y, dist });
        });
        const pts = [];
        for (let s = 0; s < N; s++) if (sectors.has(s)) pts.push(sectors.get(s));
        if (pts.length < 3) { Toast.show('Could not trace room boundary', 'error'); return null; }
        Toast.show('✅ Room auto-detected!', 'success');
        return pts.map(({ x, y }) => ({ x: x / W, y: y / H }));
    }

    // ── Finish Room ───────────────────────────────────────────
    function finishRoom(points) {
        const color = PALETTE[colorIdx % PALETTE.length];
        colorIdx++;
        const n = Store.getRooms().length + 1;
        const room = Store.addRoom({ id: 'room_' + Date.now(), name: `Room ${n}`, color, points });
        if (!room) { Toast.show('No active plan — upload a floor plan first', 'error'); return; }
        selectedRoomId = room.id;
        renderRoomList();
        redraw();
        const btn = document.getElementById('btnGoDashboard');
        if (btn) btn.disabled = false;
        Toast.show('🏠 Room added', 'success');
    }

    // ── Redraw ────────────────────────────────────────────────
    function redraw() {
        if (!canvas || !ctx) return;
        syncSize();
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        Store.getRooms().forEach(room => {
            if (!room.points || !room.points.length) return;
            const pts = room.points.map(p => toPx(p.x, p.y));
            const sel = room.id === selectedRoomId;

            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
            ctx.closePath();
            ctx.fillStyle = room.color + '30';
            ctx.fill();
            ctx.strokeStyle = sel ? '#ffffff' : room.color;
            ctx.lineWidth = sel ? 2.5 : 1.8;
            ctx.stroke();

            if (sel) pts.forEach((p, i) => {
                ctx.beginPath(); ctx.arc(p.x, p.y, i === 0 ? 6 : 4, 0, Math.PI * 2);
                ctx.fillStyle = room.color; ctx.fill();
            });

            const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
            const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
            ctx.font = '600 13px "Space Grotesk",sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 3; ctx.strokeText(room.name, cx, cy);
            ctx.fillStyle = '#f0f4ff'; ctx.fillText(room.name, cx, cy);
        });

        // Polygon in-progress
        if (tool === 'draw' && currentPoints.length > 0) {
            ctx.beginPath(); ctx.moveTo(currentPoints[0].x, currentPoints[0].y);
            currentPoints.forEach(p => ctx.lineTo(p.x, p.y));
            if (mousePos) ctx.lineTo(mousePos.x, mousePos.y);
            ctx.strokeStyle = '#4f8ef7'; ctx.lineWidth = 2;
            ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(79,142,247,.1)'; ctx.fill();
            currentPoints.forEach((p, i) => {
                ctx.beginPath(); ctx.arc(p.x, p.y, i === 0 ? 9 : 5, 0, Math.PI * 2);
                ctx.fillStyle = i === 0 ? '#4f8ef7' : '#fff'; ctx.fill();
                ctx.strokeStyle = '#4f8ef7'; ctx.lineWidth = 1.5; ctx.stroke();
            });
            if (currentPoints.length >= 3) {
                ctx.beginPath(); ctx.arc(currentPoints[0].x, currentPoints[0].y, 14, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(79,142,247,.5)'; ctx.lineWidth = 1;
                ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
            }
        }

        // Rectangle in-progress
        if (tool === 'rect' && rectStart && mousePos) {
            const x1 = Math.min(rectStart.x, mousePos.x), y1 = Math.min(rectStart.y, mousePos.y);
            const w = Math.abs(mousePos.x - rectStart.x), h = Math.abs(mousePos.y - rectStart.y);
            ctx.beginPath(); ctx.rect(x1, y1, w, h);
            ctx.strokeStyle = '#4f8ef7'; ctx.lineWidth = 2;
            ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(79,142,247,.1)'; ctx.fill();
        }
    }

    // ── Tool Management ───────────────────────────────────────
    function setTool(t) {
        tool = t; currentPoints = []; isDrawing = false; rectStart = null; mousePos = null;
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        const map = { draw: 'toolDraw', rect: 'toolRect', smart: 'toolSmart', select: 'toolSelect' };
        if (map[t]) document.getElementById(map[t])?.classList.add('active');
        if (canvas) canvas.style.cursor = { draw: 'crosshair', rect: 'crosshair', smart: 'cell', select: 'default' }[t] || 'default';
        updateHint(); redraw();
    }
    function updateHint() {
        setHint({
            draw: 'Click to place corners · Double-click or click first vertex to close',
            rect: 'Click and drag to draw a rectangular room',
            smart: 'Click anywhere inside a room — boundary auto-detected',
            select: 'Click a room on the canvas to select it',
        }[tool] || '');
    }
    function setHint(msg) { const el = document.getElementById('canvasHint'); if (el) el.textContent = msg; }

    // ── Room CRUD ─────────────────────────────────────────────
    function deleteSelected() {
        if (!selectedRoomId) { Toast.show('Select a room first', 'error'); return; }
        deleteRoom(selectedRoomId);
    }

    function deleteRoom(id) {
        Store.deleteRoom(id);
        if (selectedRoomId === id) selectedRoomId = null;
        renderRoomList();
        redraw();
        const btn = document.getElementById('btnGoDashboard');
        if (btn && !Store.getRooms().length) btn.disabled = true;
        Toast.show('Room deleted', 'info');
    }

    function clearAllRooms() {
        if (!Store.getRooms().length) { Toast.show('No rooms to clear', 'info'); return; }
        if (!confirm('Clear ALL rooms?')) return;
        Store.clearAllRooms();
        selectedRoomId = null; colorIdx = 0; currentPoints = []; isDrawing = false;
        renderRoomList(); redraw();
        const btn = document.getElementById('btnGoDashboard');
        if (btn) btn.disabled = true;
        Toast.show('All rooms cleared', 'info');
    }

    function renameRoom(id, name) {
        Store.updateRoom(id, { name: name.trim() || 'Room' });
        redraw();
    }

    function selectRoom(id) {
        selectedRoomId = id;
        renderRoomList();
        redraw();
    }

    // ── Room List ─────────────────────────────────────────────
    // Uses addEventListener — NOT inline onclick — to avoid scope/parse issues
    function renderRoomList() {
        const el = document.getElementById('roomList');
        if (!el) return;
        const rooms = Store.getRooms();

        if (!rooms.length) {
            el.innerHTML = '<p class="empty-hint">No rooms yet — use a draw tool above!</p>';
            return;
        }

        el.innerHTML = rooms.map((r, i) => `
      <div class="room-list-item ${r.id === selectedRoomId ? 'selected' : ''}" data-id="${r.id}">
        <span class="room-num">${i + 1}</span>
        <div class="room-color-swatch" style="background:${r.color}"></div>
        <input class="room-name-input" type="text" value="${r.name.replace(/"/g, '&quot;')}"
               data-id="${r.id}" placeholder="Room name" />
        <button class="room-delete-btn" data-id="${r.id}" title="Delete room">✕</button>
      </div>
    `).join('');

        // Attach events via addEventListener (reliable, no inline onclick issues)
        el.querySelectorAll('.room-list-item').forEach(item => {
            const id = item.dataset.id;
            item.addEventListener('click', () => selectRoom(id));

            item.querySelector('.room-name-input').addEventListener('click', e => e.stopPropagation());
            item.querySelector('.room-name-input').addEventListener('change', e => renameRoom(id, e.target.value));

            item.querySelector('.room-delete-btn').addEventListener('click', e => {
                e.stopPropagation();
                deleteRoom(id);
            });
        });
    }

    // ── Mount ─────────────────────────────────────────────────
    function mount() {
        const plan = Store.getActivePlan();
        if (!plan) return;
        img = document.getElementById('floorPlanImg');
        img.src = plan.imageDataUrl;
        colorIdx = Store.getRooms().length % PALETTE.length;

        function onReady() {
            syncSize();
            renderRoomList();
            redraw();
            updateHint();
            const btn = document.getElementById('btnGoDashboard');
            if (btn) btn.disabled = !Store.getRooms().length;
        }

        if (img.complete && img.naturalWidth > 0) {
            onReady();
        } else {
            img.onload = onReady;
        }
    }

    // ── Utils ─────────────────────────────────────────────────
    function ptInPoly(x, y, pts) {
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
            if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
        }
        return inside;
    }

    window.addEventListener('resize', () => { syncSize(); redraw(); });

    return {
        init, mount, setTool,
        deleteSelected, deleteRoom, clearAllRooms,
        selectRoom, renameRoom,
        redraw,
    };
})();
