import { SHAPES, SHAPE_NAMES, rotations } from './shapes.js';
import { tilesToPath } from './outline.js';
import {
    createDesign, getTile, setTile, isColor, setPaletteColor, addPaletteColor, removePaletteColor, toJSON, fromJSON,
} from './design.js';
import { toSvg } from './svg.js';
import { autofill, imageBackground } from './autofill.js';

const TEXT = {
    shapes: 'Shapes',
    erase: 'Eraser',
    rotate: 'Turn',
    undo: 'Undo',
    redo: 'Redo',
    clear: 'Clear',
    clearConfirm: 'Clear the whole grid?',
    colors: 'Colors',
    addColor: 'Add color',
    removeColor: 'Remove color',
    hole: 'Cut out in single color',
    trace: 'Trace an image',
    chooseImage: 'Choose image',
    removeImage: 'Remove',
    showImage: 'Show',
    opacity: 'Opacity',
    zoom: 'Zoom',
    moveX: 'Left / right',
    moveY: 'Up / down',
    autofill: 'Fill from image',
    autofillColors: 'Colors',
    autofillConfirm: 'Replace the grid with a draft from the image?',
    preview: 'Preview',
    fullColor: 'Full color',
    singleColor: 'Single color',
    exportColor: 'Download SVG (full color)',
    exportSingle: 'Download SVG (single color)',
    save: 'Save design',
    open: 'Open design',
    openError: 'That file is not an Iconloom design.',
    grid: 'Icon grid. Arrow keys move, Space paints, Delete erases, R turns the shape.',
};

/**
 * Mount an editor in `root`.
 *
 * Options:
 *   design        a design to start from (object or saved JSON)
 *   size          grid size for a new design (default 24)
 *   singleColor   colour the single-colour previews are drawn in
 *   previewSizes  pixel sizes for previews (default [16, 24, 48])
 *   files         show download / save / open buttons (default true)
 *   text          replacement wording, keyed as TEXT above
 *   onChange      called with the design after every change
 *
 * Returns { getDesign, setDesign, toSvg, toJSON, destroy }.
 */
export function createEditor(root, options = {}) {
    const text = { ...TEXT, ...(options.text || {}) };
    const previewSizes = options.previewSizes || [16, 24, 48];
    const singleColor = isColor(options.singleColor) ? options.singleColor : '#f4623a';
    const doc = root.ownerDocument;
    const NS = 'http://www.w3.org/2000/svg';

    let design = options.design ? load(options.design) : createDesign({ size: options.size || 24 });
    const state = { shape: 'full', rot: 0, color: 0, erase: false, cursor: { x: 0, y: 0 }, keyboard: false };
    const undo = [];
    const redo = [];
    const ref = { img: null, url: null, background: null, zoom: 1, dx: 0, dy: 0, opacity: 0.5, visible: true };

    function load(input) {
        return input && input.tiles && !Array.isArray(input.tiles) ? input : fromJSON(input);
    }

    // ---- markup --------------------------------------------------------------------------------------------
    const el = (tag, attrs = {}, ...kids) => {
        const node = doc.createElement(tag);
        for (const [k, v] of Object.entries(attrs)) {
            if (k === 'class') node.className = v;
            else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
            else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
        }
        for (const kid of kids) if (kid != null) node.append(kid);
        return node;
    };
    const svgEl = (tag, attrs = {}) => {
        const node = doc.createElementNS(NS, tag);
        for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
        return node;
    };
    const button = (label, onclick, extra = {}) => el('button', { type: 'button', class: 'il-btn', onclick, ...extra }, label);

    const shapeButtons = SHAPE_NAMES.map((name, i) => {
        const b = button(null, () => pickShape(name), { title: `${SHAPES[name].label} (${i + 1})`, 'aria-label': SHAPES[name].label, class: 'il-btn il-shape' });
        b.dataset.shape = name;
        return b;
    });
    const eraseBtn = button(text.erase, () => { state.erase = !state.erase; refreshTools(); }, { title: `${text.erase} (E)` });
    const rotateBtn = button(text.rotate, () => turnShape(), { title: `${text.rotate} (R)` });
    const undoBtn = button(text.undo, () => step(undo, redo), { title: `${text.undo} (Ctrl+Z)` });
    const redoBtn = button(text.redo, () => step(redo, undo), { title: `${text.redo} (Ctrl+Shift+Z)` });
    const clearBtn = button(text.clear, () => {
        if (Object.keys(design.tiles).length && root.ownerDocument.defaultView.confirm(text.clearConfirm)) change({ ...design, tiles: {} });
    });

    const stage = svgEl('svg', { class: 'il-grid', role: 'application', 'aria-label': text.grid, tabindex: '0' });
    const refImage = svgEl('image', { preserveAspectRatio: 'none' });
    const art = svgEl('g');
    const lines = svgEl('path', { class: 'il-lines' });
    const ghost = svgEl('path', { class: 'il-ghost' });
    const cursor = svgEl('rect', { class: 'il-cursor', width: '1', height: '1' });
    stage.append(refImage, art, lines, ghost, cursor);

    const swatches = el('div', { class: 'il-swatches' });
    const colorInput = el('input', { type: 'color', 'aria-label': text.colors, oninput: (e) => editColor(e.target.value) });
    const holeInput = el('input', { type: 'checkbox', onchange: (e) => change(setPaletteColor(design, state.color, { hole: e.target.checked })) });
    const removeColorBtn = button(text.removeColor, () => {
        if (design.palette.length < 2) return;
        change(removePaletteColor(design, state.color));
        state.color = Math.max(0, state.color - 1);
        renderPalette();
    });

    const fileInput = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => e.target.files[0] && loadImage(e.target.files[0]) });
    const range = (label, min, max, stepSize, key) =>
        el('label', { class: 'il-range' }, label, el('input', {
            type: 'range', min, max, step: stepSize, value: ref[key],
            oninput: (e) => { ref[key] = Number(e.target.value); renderReference(); },
        }));
    const showRef = el('input', { type: 'checkbox', checked: true, onchange: (e) => { ref.visible = e.target.checked; renderReference(); } });
    const colorsInput = el('input', { type: 'number', min: '1', max: '8', value: '3', class: 'il-num', 'aria-label': text.autofillColors });
    const refControls = el('div', { class: 'il-ref-controls', hidden: true },
        el('label', { class: 'il-check' }, showRef, text.showImage),
        range(text.opacity, 0, 1, 0.05, 'opacity'),
        range(text.zoom, 0.25, 4, 0.05, 'zoom'),
        range(text.moveX, -12, 12, 0.25, 'dx'),
        range(text.moveY, -12, 12, 0.25, 'dy'),
        el('div', { class: 'il-row' },
            button(text.autofill, () => fillFromImage(), { class: 'il-btn il-primary' }),
            el('label', { class: 'il-check' }, text.autofillColors, colorsInput)),
        button(text.removeImage, () => clearImage()));

    const previews = el('div', { class: 'il-previews' });
    const openInput = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: (e) => e.target.files[0] && openDesign(e.target.files[0]) });
    const fileButtons = options.files === false ? null : el('div', { class: 'il-section' },
        button(text.exportColor, () => download('icon.svg', api.toSvg({ mode: 'color' }), 'image/svg+xml')),
        button(text.exportSingle, () => download('icon-single.svg', api.toSvg({ mode: 'single' }), 'image/svg+xml')),
        button(text.save, () => download('icon.iconloom.json', JSON.stringify(toJSON(design)), 'application/json')),
        button(text.open, () => openInput.click()),
        openInput);

    const wrap = el('div', { class: 'il' },
        el('div', { class: 'il-toolbar', role: 'toolbar', 'aria-label': text.shapes }, ...shapeButtons, rotateBtn, eraseBtn, undoBtn, redoBtn, clearBtn),
        el('div', { class: 'il-main' },
            el('div', { class: 'il-stage' }, stage),
            el('div', { class: 'il-side' },
                el('div', { class: 'il-section' }, el('h3', {}, text.colors), swatches,
                    el('div', { class: 'il-row' }, colorInput, button(text.addColor, () => {
                        change(addPaletteColor(design, '#333333'));
                        state.color = design.palette.length - 1;
                        renderPalette();
                    }), removeColorBtn),
                    el('label', { class: 'il-check' }, holeInput, text.hole)),
                el('div', { class: 'il-section' }, el('h3', {}, text.trace), button(text.chooseImage, () => fileInput.click()), fileInput, refControls),
                el('div', { class: 'il-section' }, el('h3', {}, text.preview), previews),
                fileButtons)));
    root.append(wrap);

    // ---- drawing -------------------------------------------------------------------------------------------
    function render() {
        const n = design.size;
        stage.setAttribute('viewBox', `0 0 ${n} ${n}`);
        const holder = doc.createElementNS(NS, 'svg');
        holder.innerHTML = toSvg(design, { mode: 'color' }).replace(/^<svg[^>]*>|<\/svg>$/g, '');
        art.replaceChildren(...holder.childNodes);
        let d = '';
        for (let i = 1; i < n; i++) d += `M${i} 0V${n}M0 ${i}H${n}`;
        lines.setAttribute('d', d);
        renderPreviews();
        undoBtn.disabled = !undo.length;
        redoBtn.disabled = !redo.length;
    }

    function renderPreviews() {
        previews.replaceChildren();
        for (const mode of ['color', 'single']) {
            const row = el('div', { class: 'il-preview-row' }, el('span', {}, mode === 'color' ? text.fullColor : text.singleColor));
            for (const bg of ['light', 'dark']) {
                const cell = el('div', { class: `il-preview il-${bg}` });
                for (const size of previewSizes) {
                    const span = el('span');
                    span.innerHTML = toSvg(design, { mode, size, fill: singleColor });
                    cell.append(span);
                }
                row.append(cell);
            }
            previews.append(row);
        }
    }

    function renderPalette() {
        state.color = Math.min(state.color, design.palette.length - 1);
        swatches.replaceChildren(...design.palette.map((p, i) => {
            const b = button(null, () => { state.color = i; renderPalette(); refreshTools(); }, {
                class: 'il-swatch', 'aria-label': `${text.colors} ${i + 1}${p.hole ? ` (${text.hole})` : ''}`, 'aria-pressed': String(i === state.color),
            });
            b.style.background = p.color === 'currentColor' ? 'currentColor' : p.color;
            if (p.hole) b.classList.add('il-hole');
            return b;
        }));
        const current = design.palette[state.color];
        colorInput.value = /^#/.test(current.color) ? current.color : '#000000';
        holeInput.checked = !!current.hole;
        removeColorBtn.disabled = design.palette.length < 2;
    }

    function refreshTools() {
        for (const b of shapeButtons) {
            const on = !state.erase && b.dataset.shape === state.shape;
            b.setAttribute('aria-pressed', String(on));
            b.innerHTML = `<svg viewBox="0 0 1 1" aria-hidden="true"><path d="${tilesToPath([{ x: 0, y: 0, shape: b.dataset.shape, rot: state.rot % rotations(b.dataset.shape) }])}"/></svg>`;
        }
        eraseBtn.setAttribute('aria-pressed', String(state.erase));
        wrap.style.setProperty('--il-paint', design.palette[state.color].color);
    }

    function showGhost(x, y) {
        if (x < 0 || state.erase) {
            ghost.setAttribute('d', '');
            return;
        }
        ghost.setAttribute('d', tilesToPath([{ x, y, shape: state.shape, rot: state.rot % rotations(state.shape) }]));
    }

    function showCursor() {
        cursor.style.display = state.keyboard ? '' : 'none';
        cursor.setAttribute('x', state.cursor.x);
        cursor.setAttribute('y', state.cursor.y);
    }

    // ---- changes -------------------------------------------------------------------------------------------
    function change(next, { record = true } = {}) {
        if (next === design) return;
        if (record) {
            undo.push(design);
            if (undo.length > 200) undo.shift();
            redo.length = 0;
        }
        design = next;
        render();
        renderPalette();
        options.onChange?.(design);
    }

    function step(from, to) {
        if (!from.length) return;
        to.push(design);
        design = from.pop();
        render();
        renderPalette();
        options.onChange?.(design);
    }

    function pickShape(name) {
        state.erase = false;
        state.shape = name;
        refreshTools();
    }

    function turnShape() {
        state.rot = (state.rot + 1) % 4;
        refreshTools();
    }

    function editColor(value) {
        // One undo step per colour-picker session, not one per drag of the picker.
        change(setPaletteColor(design, state.color, { color: value }), { record: !editColor.active });
        editColor.active = true;
    }
    colorInput.addEventListener('change', () => { editColor.active = false; });

    function paint(x, y, { tap = false } = {}) {
        if (state.erase) {
            change(setTile(design, x, y, null), { record: false });
            return;
        }
        const tile = getTile(design, x, y);
        const rot = state.rot % rotations(state.shape);
        if (tap && tile && tile.shape === state.shape && tile.color === state.color) {
            // Tapping a tile that already has this shape turns it.
            change(setTile(design, x, y, { ...tile, rot: (tile.rot + 1) % rotations(tile.shape) }), { record: false });
            return;
        }
        if (tile && tile.shape === state.shape && tile.color === state.color && tile.rot === rot) return;
        change(setTile(design, x, y, { shape: state.shape, rot, color: state.color }), { record: false });
    }

    // ---- pointer and keys ----------------------------------------------------------------------------------
    function cellAt(e) {
        const r = stage.getBoundingClientRect();
        const x = Math.floor(((e.clientX - r.left) / r.width) * design.size);
        const y = Math.floor(((e.clientY - r.top) / r.height) * design.size);
        return x >= 0 && y >= 0 && x < design.size && y < design.size ? { x, y } : null;
    }

    let stroke = null;
    stage.addEventListener('contextmenu', (e) => e.preventDefault());
    stage.addEventListener('pointerdown', (e) => {
        const cell = cellAt(e);
        if (!cell) return;
        e.preventDefault();
        stage.focus({ preventScroll: true });
        state.keyboard = false;
        showCursor();
        stage.setPointerCapture(e.pointerId);
        undo.push(design);
        redo.length = 0;
        const wasErasing = state.erase;
        if (e.button === 2) state.erase = true;
        stroke = { last: `${cell.x},${cell.y}`, start: design, restoreErase: e.button === 2 ? wasErasing : null };
        paint(cell.x, cell.y, { tap: true });
    });
    stage.addEventListener('pointermove', (e) => {
        const cell = cellAt(e);
        showGhost(cell ? cell.x : -1, cell ? cell.y : -1);
        if (!stroke || !cell) return;
        const k = `${cell.x},${cell.y}`;
        if (k === stroke.last) return;
        stroke.last = k;
        paint(cell.x, cell.y);
    });
    const endStroke = () => {
        if (!stroke) return;
        if (design === stroke.start) undo.pop();
        if (stroke.restoreErase !== null) state.erase = stroke.restoreErase;
        stroke = null;
        render();
    };
    stage.addEventListener('pointerup', endStroke);
    stage.addEventListener('pointercancel', endStroke);
    stage.addEventListener('pointerleave', () => showGhost(-1, -1));

    const onKey = (e) => {
        const mod = e.ctrlKey || e.metaKey;
        const k = e.key.toLowerCase();
        if (mod && k === 'z') {
            e.preventDefault();
            e.shiftKey ? step(redo, undo) : step(undo, redo);
        } else if (mod && k === 'y') {
            e.preventDefault();
            step(redo, undo);
        } else if (mod || e.altKey || e.target.closest('input, textarea, select')) {
            return;
        } else if (k === 'r') {
            turnShape();
        } else if (k === 'e') {
            state.erase = !state.erase;
            refreshTools();
        } else if (/^[1-9]$/.test(k) && SHAPE_NAMES[Number(k) - 1]) {
            pickShape(SHAPE_NAMES[Number(k) - 1]);
        } else if (e.target === stage && k.startsWith('arrow')) {
            e.preventDefault();
            const d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
            state.keyboard = true;
            state.cursor.x = Math.max(0, Math.min(design.size - 1, state.cursor.x + d[0]));
            state.cursor.y = Math.max(0, Math.min(design.size - 1, state.cursor.y + d[1]));
            showCursor();
            showGhost(state.cursor.x, state.cursor.y);
        } else if (e.target === stage && (k === ' ' || k === 'enter' || k === 'delete' || k === 'backspace')) {
            e.preventDefault();
            const erasing = state.erase;
            if (k === 'delete' || k === 'backspace') state.erase = true;
            undo.push(design);
            redo.length = 0;
            const before = design;
            paint(state.cursor.x, state.cursor.y, { tap: true });
            if (design === before) undo.pop();
            state.erase = erasing;
            render();
        }
    };
    wrap.addEventListener('keydown', onKey);

    // ---- reference image -----------------------------------------------------------------------------------
    function loadImage(file) {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            if (ref.url) URL.revokeObjectURL(ref.url);
            Object.assign(ref, { img, url, zoom: 1, dx: 0, dy: 0, visible: true, background: sourceBackground(img) });
            showRef.checked = true;
            refControls.hidden = false;
            refControls.querySelectorAll('input[type=range]').forEach((input, i) => { input.value = [ref.opacity, 1, 0, 0][i]; });
            refImage.setAttribute('href', url);
            renderReference();
        };
        img.src = url;
    }

    function clearImage() {
        if (ref.url) URL.revokeObjectURL(ref.url);
        Object.assign(ref, { img: null, url: null });
        refImage.removeAttribute('href');
        refControls.hidden = true;
        fileInput.value = '';
    }

    // Where the picture sits on the grid, in grid units: fitted inside it, then zoomed and moved.
    function placement() {
        const n = design.size;
        const fit = n / Math.max(ref.img.naturalWidth, ref.img.naturalHeight);
        const w = ref.img.naturalWidth * fit * ref.zoom;
        const h = ref.img.naturalHeight * fit * ref.zoom;
        return { x: (n - w) / 2 + ref.dx, y: (n - h) / 2 + ref.dy, w, h };
    }

    function renderReference() {
        if (!ref.img) return;
        const p = placement();
        refImage.setAttribute('x', p.x);
        refImage.setAttribute('y', p.y);
        refImage.setAttribute('width', p.w);
        refImage.setAttribute('height', p.h);
        refImage.setAttribute('opacity', ref.visible ? ref.opacity : 0);
    }

    function sourceBackground(img) {
        const c = doc.createElement('canvas');
        c.width = Math.min(256, img.naturalWidth);
        c.height = Math.min(256, img.naturalHeight);
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, c.width, c.height);
        return imageBackground(ctx.getImageData(0, 0, c.width, c.height));
    }

    function fillFromImage() {
        if (!ref.img) return;
        if (Object.keys(design.tiles).length && !doc.defaultView.confirm(text.autofillConfirm)) return;
        const px = design.size * 10;
        const c = doc.createElement('canvas');
        c.width = px;
        c.height = px;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        const p = placement();
        const k = px / design.size;
        ctx.drawImage(ref.img, p.x * k, p.y * k, p.w * k, p.h * k);
        const colors = Math.max(1, Math.min(8, Number(colorsInput.value) || 3));
        const next = autofill(ctx.getImageData(0, 0, px, px), { size: design.size, colors, background: ref.background });
        state.color = 0;
        change(next);
        refreshTools();
    }

    // ---- files ---------------------------------------------------------------------------------------------
    function download(name, body, type) {
        const url = URL.createObjectURL(new Blob([body], { type }));
        const a = el('a', { href: url, download: name });
        doc.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function openDesign(file) {
        file.text().then((body) => {
            try {
                change(fromJSON(body));
                state.color = 0;
                renderPalette();
                refreshTools();
            } catch {
                doc.defaultView.alert(text.openError);
            }
            openInput.value = '';
        });
    }

    // ---- start ---------------------------------------------------------------------------------------------
    render();
    renderPalette();
    refreshTools();
    showCursor();

    const api = {
        getDesign: () => design,
        setDesign(next) {
            change(load(next));
        },
        toSvg: (opts = {}) => toSvg(design, { fill: singleColor, ...opts }),
        toJSON: () => toJSON(design),
        destroy() {
            clearImage();
            wrap.remove();
        },
    };
    return api;
}
