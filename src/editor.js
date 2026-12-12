import { SHAPES, SHAPE_NAMES, rotations } from './shapes.js';
import { tilesToPath } from './outline.js';
import {
    createDesign, makeObject, node, snap, objectPath, segments, bounds, addObjects, updateObjects, removeObjects,
    moveObjects, duplicateObjects, groupObjects, ungroupObjects, withGroups, reorderObjects, flipObjects, rotateObjects,
    setNode, removeNode, toggleSmooth, insertNode, stampPaths, setPaletteColor, addPaletteColor, removePaletteColor,
    toJSON, fromJSON, isColor,
} from './model.js';
import { compose } from './compose.js';
import { toSvg } from './svg.js';
import { autofill, imageBackground } from './autofill.js';
import { ready } from './ready.js';

const TEXT = {
    tools: 'Tools',
    select: 'Select',
    pen: 'Pen',
    turnStamp: 'Turn shape',
    undo: 'Undo',
    redo: 'Redo',
    shape: 'Shape',
    fill: 'Fill',
    stroke: 'Stroke',
    width: 'Width',
    add: 'Add',
    subtract: 'Subtract',
    duplicate: 'Duplicate',
    remove: 'Delete',
    group: 'Group',
    ungroup: 'Ungroup',
    forward: 'Forward',
    backward: 'Back',
    flipH: 'Flip ↔',
    flipV: 'Flip ↕',
    turn: 'Turn ↻',
    smooth: 'Curve / corner',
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
    autofillConfirm: 'Replace the drawing with a draft from the image?',
    preview: 'Preview',
    fullColor: 'Full color',
    singleColor: 'Single color',
    exportColor: 'Download SVG (full color)',
    exportSingle: 'Download SVG (single color)',
    save: 'Save design',
    open: 'Open design',
    openError: 'That file is not an Iconloom design.',
    canvas: 'Drawing grid',
    hintSelect: 'Click a shape to select it, drag to move. Drag its points and handles; double-click a point to switch between curve and corner, double-click an edge to add a point.',
    hintPen: 'Click to add corners, drag to pull out a curve. Click the first point to close the shape; Enter finishes an open line.',
    hintStamp: 'Drag across the grid to place the shape at that size, or click for one square. R turns it.',
};

/**
 * Mount an editor in `root`. Resolves once paper.js has loaded.
 *
 * Options:
 *   design        a design to start from (object or saved JSON, version 1 or 2)
 *   size          grid size for a new design (default 24)
 *   singleColor   colour the single-colour previews and export use
 *   previewSizes  pixel sizes for previews (default [16, 24, 48])
 *   files         show download / save / open buttons (default true)
 *   paperUrl      where to load paper.js from, if the page has not loaded it
 *   text          replacement wording, keyed as TEXT above
 *   onChange      called with the design after every change
 *
 * Resolves to { getDesign, setDesign, toSvg, toJSON, loadImage, destroy }.
 */
export async function createEditor(root, options = {}) {
    await ready(options.paperUrl);

    const text = { ...TEXT, ...(options.text || {}) };
    const previewSizes = options.previewSizes || [16, 24, 48];
    const singleColor = isColor(options.singleColor) ? options.singleColor : '#f4623a';
    const doc = root.ownerDocument;
    const win = doc.defaultView;
    const NS = 'http://www.w3.org/2000/svg';
    const PAD = 1;

    let design = options.design ? load(options.design) : createDesign({ size: options.size || 24 });
    let composed = { layers: [], single: '' };
    const undo = [];
    const redo = [];
    const state = {
        tool: 'select',
        stamp: { shape: 'full', rot: 0 },
        sel: [],
        node: null,
        pen: null,
        color: 0,
        style: 'fill',
        width: 1,
        op: 'add',
        hover: null,
        gesture: null,
    };
    const ref = { img: null, url: null, background: null, zoom: 1, dx: 0, dy: 0, opacity: 0.5, visible: true };

    function load(input) {
        return input && Array.isArray(input.objects) && !('format' in input) ? input : fromJSON(input);
    }

    // ---- markup --------------------------------------------------------------------------------------------
    const el = (tag, attrs = {}, ...kids) => {
        const n = doc.createElement(tag);
        for (const [k, v] of Object.entries(attrs)) {
            if (k === 'class') n.className = v;
            else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
            else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
        }
        for (const kid of kids) if (kid != null) n.append(kid);
        return n;
    };
    const svgEl = (tag, attrs = {}) => {
        const n = doc.createElementNS(NS, tag);
        for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
        return n;
    };
    const button = (label, onclick, extra = {}) => el('button', { type: 'button', class: 'il-btn', onclick, ...extra }, label);
    const icon = (d, viewBox = '0 0 1 1') => {
        const s = svgEl('svg', { viewBox, 'aria-hidden': 'true' });
        s.append(svgEl('path', { d }));
        return s;
    };

    const selectBtn = button(null, () => setTool('select'), { class: 'il-btn il-tool', title: `${text.select} (V)`, 'aria-label': text.select });
    selectBtn.append(icon('M4 2l13 9.5-6 1 3.5 7-2.6 1.3-3.5-7L4 18z', '0 0 22 22'));
    const penBtn = button(null, () => setTool('pen'), { class: 'il-btn il-tool', title: `${text.pen} (P)`, 'aria-label': text.pen });
    penBtn.append(icon('M11 2l6 9-4 9h-4l-4-9zM11 8a1.6 1.6 0 1 0 0.01 0z', '0 0 22 22'));
    const stampBtns = SHAPE_NAMES.map((name, i) => {
        const b = button(null, () => { state.stamp.shape = name; setTool('stamp'); }, { title: `${SHAPES[name].label} (${i + 1})`, 'aria-label': SHAPES[name].label, class: 'il-btn il-tool' });
        b.dataset.shape = name;
        return b;
    });
    const turnStampBtn = button(text.turnStamp, () => turnStamp(), { title: `${text.turnStamp} (R)` });
    const undoBtn = button(text.undo, () => step(undo, redo), { title: `${text.undo} (Ctrl+Z)` });
    const redoBtn = button(text.redo, () => step(redo, undo), { title: `${text.redo} (Ctrl+Shift+Z)` });

    const stage = svgEl('svg', { class: 'il-grid', role: 'application', 'aria-label': text.canvas, tabindex: '0' });
    const L = {};
    for (const name of ['ref', 'art', 'cuts', 'lines', 'hit', 'sel', 'draft']) {
        L[name] = svgEl(name === 'lines' ? 'path' : 'g', { class: `il-${name}` });
        stage.append(L[name]);
    }
    const refImage = svgEl('image', { preserveAspectRatio: 'none' });
    L.ref.append(refImage);
    const hint = el('div', { class: 'il-hint' });

    const swatches = el('div', { class: 'il-swatches' });
    const seg = (choices) => {
        const box = el('div', { class: 'il-seg', role: 'group' });
        const btns = choices.map(([value, label, onpick]) => {
            const b = button(label, () => onpick(value));
            b.dataset.value = value;
            box.append(b);
            return b;
        });
        return { wrap: box, set(v) { btns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === v))); } };
    };
    const styleSeg = seg([['fill', text.fill, (v) => setProp('style', v)], ['stroke', text.stroke, (v) => setProp('style', v)]]);
    const opSeg = seg([['add', text.add, (v) => setProp('op', v)], ['subtract', text.subtract, (v) => setProp('op', v)]]);
    const widthSelect = el('select', { class: 'il-select', 'aria-label': text.width, onchange: (e) => setProp('width', Number(e.target.value)) },
        ...[0.5, 1, 1.5, 2, 3, 4].map((w) => el('option', { value: w }, String(w))));
    const widthRow = el('label', { class: 'il-check' }, text.width, widthSelect);
    const actions = {
        duplicate: button(text.duplicate, () => duplicate(), { title: `${text.duplicate} (Ctrl+D)` }),
        remove: button(text.remove, () => deleteSelection(), { title: `${text.remove} (Delete)` }),
        group: button(text.group, () => apply((d, ids) => groupObjects(d, ids)), { title: `${text.group} (Ctrl+G)` }),
        ungroup: button(text.ungroup, () => apply((d, ids) => ungroupObjects(d, ids)), { title: `${text.ungroup} (Ctrl+Shift+G)` }),
        forward: button(text.forward, () => apply((d, ids) => reorderObjects(d, ids, 1)), { title: `${text.forward} (])` }),
        backward: button(text.backward, () => apply((d, ids) => reorderObjects(d, ids, -1)), { title: `${text.backward} ([)` }),
        flipH: button(text.flipH, () => apply((d, ids) => flipObjects(d, ids, 'h'))),
        flipV: button(text.flipV, () => apply((d, ids) => flipObjects(d, ids, 'v'))),
        turn: button(text.turn, () => apply((d, ids) => rotateObjects(d, ids)), { title: `${text.turn} (R)` }),
        smooth: button(text.smooth, () => toggleNode()),
    };

    const colorInput = el('input', { type: 'color', 'aria-label': text.colors, oninput: (e) => editColor(e.target.value) });
    colorInput.addEventListener('change', () => { editColor.active = false; });
    const holeInput = el('input', { type: 'checkbox', onchange: (e) => change(setPaletteColor(design, state.color, { hole: e.target.checked })) });
    const removeColorBtn = button(text.removeColor, () => {
        if (design.palette.length < 2) return;
        change(removePaletteColor(design, state.color));
        state.color = Math.max(0, state.color - 1);
        refresh();
    });

    const fileInput = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => e.target.files[0] && api.loadImage(e.target.files[0]) });
    const ranges = {};
    const range = (label, min, max, stepSize, key) => {
        ranges[key] = el('input', { type: 'range', min, max, step: stepSize, value: ref[key], oninput: (e) => { ref[key] = Number(e.target.value); renderReference(); } });
        return el('label', { class: 'il-range' }, label, ranges[key]);
    };
    const showRef = el('input', { type: 'checkbox', checked: true, onchange: (e) => { ref.visible = e.target.checked; renderReference(); } });
    const colorsInput = el('input', { type: 'number', min: '1', max: '8', value: '3', class: 'il-num', 'aria-label': text.autofillColors });
    const refControls = el('div', { class: 'il-ref-controls', hidden: true },
        el('label', { class: 'il-check' }, showRef, text.showImage),
        range(text.opacity, 0, 1, 0.05, 'opacity'),
        range(text.zoom, 0.25, 4, 0.05, 'zoom'),
        range(text.moveX, -12, 12, 0.25, 'dx'),
        range(text.moveY, -12, 12, 0.25, 'dy'),
        el('div', { class: 'il-row' }, button(text.autofill, () => fillFromImage(), { class: 'il-btn il-primary' }), el('label', { class: 'il-check' }, text.autofillColors, colorsInput)),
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
        el('div', { class: 'il-toolbar', role: 'toolbar', 'aria-label': text.tools }, selectBtn, penBtn, el('span', { class: 'il-sep' }), ...stampBtns, turnStampBtn, el('span', { class: 'il-sep' }), undoBtn, redoBtn),
        el('div', { class: 'il-main' },
            el('div', {}, el('div', { class: 'il-stage' }, stage), hint),
            el('div', { class: 'il-side' },
                el('div', { class: 'il-section' }, el('h3', {}, text.shape), swatches,
                    el('div', { class: 'il-row' }, styleSeg.wrap, widthRow), opSeg.wrap,
                    el('div', { class: 'il-row il-actions' }, ...Object.values(actions))),
                el('div', { class: 'il-section' }, el('h3', {}, text.colors),
                    el('div', { class: 'il-row' }, colorInput, button(text.addColor, () => {
                        change(addPaletteColor(design, '#333333'));
                        pickColor(design.palette.length - 1);
                    }), removeColorBtn),
                    el('label', { class: 'il-check' }, holeInput, text.hole)),
                el('div', { class: 'il-section' }, el('h3', {}, text.trace), button(text.chooseImage, () => fileInput.click()), fileInput, refControls),
                el('div', { class: 'il-section' }, el('h3', {}, text.preview), previews),
                fileButtons)));
    root.append(wrap);

    // ---- drawing -------------------------------------------------------------------------------------------
    let previewTimer = null;

    function render({ previews: withPreviews = true } = {}) {
        const n = design.size;
        stage.setAttribute('viewBox', `${-PAD} ${-PAD} ${n + 2 * PAD} ${n + 2 * PAD}`);
        try {
            composed = compose(design);
        } catch (err) {
            composed = { layers: [], single: '' };
            if (win.console) win.console.warn('Iconloom: could not draw', err);
        }
        L.art.replaceChildren(...composed.layers.map((l) => svgEl('path', { d: l.d, fill: colorOf(l.color) })));
        // Cutting shapes stay visible as dashed outlines so they can be found and picked.
        L.cuts.replaceChildren(...design.objects.filter((o) => o.op === 'subtract').map((o) => svgEl('path', { d: objectPath(o) })));
        let d = `M0 0H${n}V${n}H0Z`;
        for (let i = 1; i < n; i++) d += `M${i} 0V${n}M0 ${i}H${n}`;
        L.lines.setAttribute('d', d);
        L.hit.replaceChildren(...design.objects.map((o) => {
            const p = svgEl('path', { d: objectPath(o), 'data-obj': o.id });
            if (o.style === 'stroke' || o.op === 'subtract' || o.paths.some((q) => !q.closed)) p.setAttribute('stroke-width', String(Math.max(0.6, o.style === 'stroke' ? o.width : 0.6)));
            return p;
        }));
        renderSelection();
        renderDraft();
        undoBtn.disabled = !undo.length;
        redoBtn.disabled = !redo.length;
        if (withPreviews) {
            clearTimeout(previewTimer);
            previewTimer = setTimeout(renderPreviews, 60);
        }
    }

    function colorOf(index) {
        const c = design.palette[index]?.color;
        return c === 'currentColor' ? 'currentColor' : c || '#000000';
    }

    function renderPreviews() {
        previews.replaceChildren();
        for (const mode of ['color', 'single']) {
            const row = el('div', { class: 'il-preview-row' }, el('span', {}, mode === 'color' ? text.fullColor : text.singleColor));
            for (const bg of ['light', 'dark']) {
                const cell = el('div', { class: `il-preview il-${bg}` });
                for (const size of previewSizes) {
                    const span = el('span');
                    span.innerHTML = toSvg(design, { mode, size, fill: singleColor, composed });
                    cell.append(span);
                }
                row.append(cell);
            }
            previews.append(row);
        }
    }

    function editing() {
        return state.sel.length === 1 ? design.objects.find((o) => o.id === state.sel[0]) || null : null;
    }

    function renderSelection() {
        const kids = [];
        const picked = design.objects.filter((o) => state.sel.includes(o.id));
        const b = bounds(picked);
        if (b) kids.push(svgEl('rect', { class: 'il-box', x: b.x - 0.15, y: b.y - 0.15, width: b.w + 0.3, height: b.h + 0.3 }));
        const obj = editing();
        if (obj && state.tool === 'select') {
            kids.push(svgEl('path', { class: 'il-outline', d: objectPath(obj) }));
            obj.paths.forEach((path, pi) => {
                path.nodes.forEach((n, ni) => {
                    for (const side of ['in', 'out']) {
                        if (!n[side]) continue;
                        const hx = n.x + n[side][0], hy = n.y + n[side][1];
                        kids.push(svgEl('line', { class: 'il-arm', x1: n.x, y1: n.y, x2: hx, y2: hy }));
                        kids.push(svgEl('circle', { class: 'il-handle', cx: hx, cy: hy, r: 0.22, 'data-handle': `${pi},${ni},${side}` }));
                    }
                });
                path.nodes.forEach((n, ni) => {
                    const on = state.node && state.node.path === pi && state.node.index === ni;
                    const s = 0.4;
                    kids.push(svgEl('rect', { class: `il-node${on ? ' il-on' : ''}${n.in || n.out ? ' il-smooth' : ''}`, x: n.x - s / 2, y: n.y - s / 2, width: s, height: s, 'data-node': `${pi},${ni}` }));
                });
            });
        }
        L.sel.replaceChildren(...kids);
    }

    function renderDraft() {
        const kids = [];
        const g = state.gesture;
        if (state.pen && state.pen.nodes.length) {
            kids.push(svgEl('path', { class: 'il-pen', d: objectPath({ paths: [{ closed: false, nodes: state.pen.nodes }] }) }));
            const last = state.pen.nodes[state.pen.nodes.length - 1];
            if (state.hover && !g) kids.push(svgEl('line', { class: 'il-band', x1: last.x, y1: last.y, x2: state.hover.x, y2: state.hover.y }));
            state.pen.nodes.forEach((n, i) => kids.push(svgEl('rect', { class: `il-node${i === 0 ? ' il-first' : ''}`, x: n.x - 0.2, y: n.y - 0.2, width: 0.4, height: 0.4 })));
        }
        if (g && (g.kind === 'stamp' || g.kind === 'marquee')) {
            const x = Math.min(g.x0, g.x1), y = Math.min(g.y0, g.y1);
            const w = Math.abs(g.x1 - g.x0), h = Math.abs(g.y1 - g.y0);
            if (g.kind === 'stamp' && w && h) kids.push(svgEl('path', { class: 'il-stamp', d: objectPath({ paths: stampPaths(state.stamp.shape, state.stamp.rot, g.x0, g.y0, g.x1, g.y1) }) }));
            kids.push(svgEl('rect', { class: 'il-marquee', x, y, width: w, height: h }));
        } else if (state.tool === 'stamp' && state.hover && !g) {
            const cx = Math.floor(state.hover.rx), cy = Math.floor(state.hover.ry);
            kids.push(svgEl('path', { class: 'il-stamp', d: objectPath({ paths: stampPaths(state.stamp.shape, state.stamp.rot, cx, cy, cx + 1, cy + 1) }) }));
        } else if (state.tool === 'pen' && state.hover && !state.pen) {
            kids.push(svgEl('circle', { class: 'il-dot', cx: state.hover.x, cy: state.hover.y, r: 0.15 }));
        }
        L.draft.replaceChildren(...kids);
    }

    function refresh() {
        // The panel shows what is selected, or what the next new shape will be.
        const picked = design.objects.filter((o) => state.sel.includes(o.id));
        const first = picked[0];
        // New shapes take the selected one's colour and style, but always start out adding.
        if (first) {
            state.color = first.color;
            state.style = first.style;
            state.width = first.width;
        }
        state.op = first ? first.op : 'add';
        state.color = Math.max(0, Math.min(state.color, design.palette.length - 1));
        swatches.replaceChildren(...design.palette.map((p, i) => {
            const b = button(null, () => pickColor(i), {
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
        styleSeg.set(state.style);
        opSeg.set(state.op);
        widthSelect.value = String(state.width);
        widthRow.hidden = state.style !== 'stroke';
        const none = !picked.length;
        for (const k of ['duplicate', 'remove', 'forward', 'backward', 'flipH', 'flipV', 'turn']) actions[k].disabled = none;
        actions.group.disabled = picked.length < 2;
        actions.ungroup.disabled = !picked.some((o) => o.group);
        actions.smooth.disabled = !state.node;
        selectBtn.setAttribute('aria-pressed', String(state.tool === 'select'));
        penBtn.setAttribute('aria-pressed', String(state.tool === 'pen'));
        for (const b of stampBtns) {
            const name = b.dataset.shape;
            b.setAttribute('aria-pressed', String(state.tool === 'stamp' && state.stamp.shape === name));
            b.replaceChildren(icon(tilesToPath([{ x: 0, y: 0, shape: name, rot: state.stamp.rot % rotations(name) }])));
        }
        hint.textContent = { select: text.hintSelect, pen: text.hintPen, stamp: text.hintStamp }[state.tool];
        wrap.dataset.tool = state.tool;
    }

    // ---- changes -------------------------------------------------------------------------------------------
    function change(next, { record = true } = {}) {
        if (next === design) return;
        if (record) remember();
        design = next;
        state.sel = state.sel.filter((id) => design.objects.some((o) => o.id === id));
        if (state.node && !editing()) state.node = null;
        render();
        refresh();
        options.onChange?.(design);
    }

    function remember(snapshot = design) {
        undo.push(snapshot);
        if (undo.length > 200) undo.shift();
        redo.length = 0;
    }

    function step(from, to) {
        if (!from.length) return;
        to.push(design);
        design = from.pop();
        state.sel = state.sel.filter((id) => design.objects.some((o) => o.id === id));
        state.node = null;
        render();
        refresh();
        options.onChange?.(design);
    }

    function apply(fn) {
        if (!state.sel.length) return;
        change(fn(design, state.sel));
    }

    function setProp(key, value) {
        state[key] = value;
        if (state.sel.length) change(updateObjects(design, state.sel, { [key]: value }));
        else refresh();
    }

    function pickColor(i) {
        state.color = i;
        if (state.sel.length) change(updateObjects(design, state.sel, { color: i }));
        else refresh();
    }

    function editColor(value) {
        change(setPaletteColor(design, state.color, { color: value }), { record: !editColor.active });
        editColor.active = true;
    }

    function setTool(tool) {
        if (state.pen) finishPen();
        state.tool = tool;
        if (tool !== 'select') state.node = null;
        render({ previews: false });
        refresh();
    }

    function turnStamp() {
        state.stamp.rot = (state.stamp.rot + 1) % 4;
        refresh();
        renderDraft();
    }

    function select(ids, { add = false } = {}) {
        const full = withGroups(design, ids);
        if (add) {
            const allIn = full.every((id) => state.sel.includes(id));
            state.sel = allIn ? state.sel.filter((id) => !full.includes(id)) : [...new Set([...state.sel, ...full])];
        } else {
            state.sel = full;
        }
        state.node = null;
        renderSelection();
        refresh();
    }

    function duplicate() {
        if (!state.sel.length) return;
        const out = duplicateObjects(design, state.sel, 1, 1);
        state.sel = out.ids;
        change(out.design);
    }

    function deleteSelection() {
        const obj = editing();
        if (obj && state.node) {
            const at = state.node;
            state.node = null;
            change(removeNode(design, obj.id, at.path, at.index));
            return;
        }
        if (state.sel.length) change(removeObjects(design, state.sel));
    }

    function toggleNode() {
        const obj = editing();
        if (obj && state.node) change(toggleSmooth(design, obj.id, state.node.path, state.node.index));
    }

    // ---- pen -----------------------------------------------------------------------------------------------
    function finishPen({ close = false } = {}) {
        const pen = state.pen;
        state.pen = null;
        if (!pen) return;
        const nodes = pen.nodes;
        const curved = nodes.some((n) => n.in || n.out);
        if (nodes.length < 2 || (close && nodes.length < 3 && !curved)) {
            renderDraft();
            return;
        }
        const obj = makeObject([{ closed: close, nodes }], { color: state.color, style: close ? state.style : 'stroke', width: state.width });
        state.sel = [obj.id];
        change(addObjects(design, [obj]));
    }

    // ---- pointer -------------------------------------------------------------------------------------------
    function toGrid(e) {
        const r = stage.getBoundingClientRect();
        const span = design.size + 2 * PAD;
        const rx = ((e.clientX - r.left) / r.width) * span - PAD;
        const ry = ((e.clientY - r.top) / r.height) * span - PAD;
        return { rx, ry, x: snap(rx), y: snap(ry) };
    }

    function hitObjectAt(e) {
        const t = e.target.closest && e.target.closest('[data-obj]');
        return t ? t.getAttribute('data-obj') : null;
    }

    stage.addEventListener('contextmenu', (e) => e.preventDefault());

    stage.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const p = toGrid(e);
        e.preventDefault();
        stage.focus({ preventScroll: true });
        stage.setPointerCapture(e.pointerId);
        const base = design;

        if (state.tool === 'pen') {
            if (!state.pen) state.pen = { nodes: [] };
            const first = state.pen.nodes[0];
            if (first && state.pen.nodes.length >= 2 && first.x === p.x && first.y === p.y) {
                finishPen({ close: true });
                return;
            }
            state.pen.nodes.push(node(p.x, p.y));
            state.gesture = { kind: 'pen' };
            renderDraft();
            return;
        }

        if (state.tool === 'stamp') {
            state.gesture = { kind: 'stamp', x0: p.x, y0: p.y, x1: p.x, y1: p.y, cell: { x: Math.floor(p.rx), y: Math.floor(p.ry) } };
            renderDraft();
            return;
        }

        const t = e.target;
        const obj = editing();
        if (obj && t.dataset && t.dataset.handle) {
            const [pi, ni, side] = t.dataset.handle.split(',');
            state.gesture = { kind: 'handle', base, id: obj.id, path: +pi, index: +ni, side, alt: e.altKey };
            remember(base);
            return;
        }
        if (obj && t.dataset && t.dataset.node) {
            const [pi, ni] = t.dataset.node.split(',').map(Number);
            state.node = { path: pi, index: ni };
            state.gesture = { kind: e.altKey ? 'pull' : 'node', base, id: obj.id, path: pi, index: ni };
            remember(base);
            renderSelection();
            refresh();
            return;
        }
        const id = hitObjectAt(e);
        if (id) {
            if (e.shiftKey) select([id], { add: true });
            else if (!state.sel.includes(id)) select([id]);
            else {
                state.node = null;
                renderSelection();
                refresh();
            }
            state.gesture = { kind: 'move', base, start: p, ids: [...state.sel] };
            remember(base);
            return;
        }
        if (!e.shiftKey) select([]);
        state.gesture = { kind: 'marquee', x0: p.rx, y0: p.ry, x1: p.rx, y1: p.ry, add: e.shiftKey };
    });

    stage.addEventListener('pointermove', (e) => {
        const p = toGrid(e);
        state.hover = p;
        const g = state.gesture;
        if (!g) {
            if (state.tool !== 'select') renderDraft();
            return;
        }
        if (g.kind === 'pen') {
            const n = state.pen.nodes[state.pen.nodes.length - 1];
            const out = [p.x - n.x, p.y - n.y];
            if (out[0] || out[1]) {
                n.out = out;
                n.in = [-out[0], -out[1]];
            } else {
                n.out = n.in = null;
            }
            renderDraft();
        } else if (g.kind === 'stamp' || g.kind === 'marquee') {
            g.x1 = g.kind === 'stamp' ? p.x : p.rx;
            g.y1 = g.kind === 'stamp' ? p.y : p.ry;
            renderDraft();
        } else if (g.kind === 'move') {
            design = moveObjects(g.base, g.ids, p.x - g.start.x, p.y - g.start.y);
            render({ previews: false });
        } else if (g.kind === 'node') {
            design = setNode(g.base, g.id, g.path, g.index, { x: p.x, y: p.y });
            render({ previews: false });
        } else if (g.kind === 'pull') {
            const n = g.base.objects.find((o) => o.id === g.id).paths[g.path].nodes[g.index];
            const out = [p.x - n.x, p.y - n.y];
            design = setNode(g.base, g.id, g.path, g.index, out[0] || out[1] ? { out, in: [-out[0], -out[1]] } : { out: null, in: null });
            render({ previews: false });
        } else if (g.kind === 'handle') {
            const n = g.base.objects.find((o) => o.id === g.id).paths[g.path].nodes[g.index];
            const h = [p.x - n.x, p.y - n.y];
            const other = g.side === 'in' ? 'out' : 'in';
            const patch = { [g.side]: h[0] || h[1] ? h : null };
            // Handles stay opposite each other (a smooth curve) unless Alt was held.
            if (n[other] && !g.alt && !e.altKey) patch[other] = h[0] || h[1] ? [-h[0], -h[1]] : null;
            design = setNode(g.base, g.id, g.path, g.index, patch);
            render({ previews: false });
        }
    });

    const endGesture = () => {
        const g = state.gesture;
        state.gesture = null;
        if (!g) return;
        if (g.kind === 'pen') {
            renderDraft();
            return;
        }
        if (g.kind === 'stamp') {
            let { x0, y0, x1, y1 } = g;
            if (x0 === x1 || y0 === y1) {
                x0 = g.cell.x; y0 = g.cell.y; x1 = x0 + 1; y1 = y0 + 1;
            }
            const obj = makeObject(stampPaths(state.stamp.shape, state.stamp.rot, x0, y0, x1, y1), { color: state.color, style: 'fill', width: state.width });
            state.sel = [obj.id];
            change(addObjects(design, [obj]));
            return;
        }
        if (g.kind === 'marquee') {
            const x = Math.min(g.x0, g.x1), y = Math.min(g.y0, g.y1), x2 = Math.max(g.x0, g.x1), y2 = Math.max(g.y0, g.y1);
            if (x2 - x > 0.1 || y2 - y > 0.1) {
                const inside = design.objects.filter((o) => o.paths.some((p) => p.nodes.some((n) => n.x >= x && n.x <= x2 && n.y >= y && n.y <= y2))).map((o) => o.id);
                select(inside, { add: g.add });
            }
            renderDraft();
            return;
        }
        if (design === g.base) {
            undo.pop();
            return;
        }
        render();
        refresh();
        options.onChange?.(design);
    };
    stage.addEventListener('pointerup', endGesture);
    stage.addEventListener('pointercancel', endGesture);
    stage.addEventListener('pointerleave', () => {
        state.hover = null;
        if (!state.gesture) renderDraft();
    });

    stage.addEventListener('dblclick', (e) => {
        if (state.tool !== 'select') return;
        const t = e.target;
        const obj = editing();
        if (obj && t.dataset && t.dataset.node) {
            const [pi, ni] = t.dataset.node.split(',').map(Number);
            state.node = { path: pi, index: ni };
            change(toggleSmooth(design, obj.id, pi, ni));
            return;
        }
        const p = toGrid(e);
        if (obj) {
            const near = nearestOn(obj, p.rx, p.ry);
            if (near && near.dist < 0.4) {
                const out = insertNode(design, obj.id, near.path, near.seg, near.t);
                state.node = { path: near.path, index: out.index };
                change(out.design);
                return;
            }
        }
        // Double-clicking a grouped shape picks it alone, for editing its points.
        const id = hitObjectAt(e);
        if (id) {
            state.sel = [id];
            state.node = null;
            renderSelection();
            refresh();
        }
    });

    function nearestOn(obj, x, y) {
        let best = null;
        obj.paths.forEach((path, pi) => {
            segments(path).forEach((s, si) => {
                for (let i = 1; i < 40; i++) {
                    const t = i / 40, u = 1 - t;
                    const px = u * u * u * s.p0[0] + 3 * u * u * t * s.p1[0] + 3 * u * t * t * s.p2[0] + t * t * t * s.p3[0];
                    const py = u * u * u * s.p0[1] + 3 * u * u * t * s.p1[1] + 3 * u * t * t * s.p2[1] + t * t * t * s.p3[1];
                    const dist = Math.hypot(px - x, py - y);
                    if (!best || dist < best.dist) best = { dist, path: pi, seg: si, t };
                }
            });
        });
        return best;
    }

    // ---- keys ----------------------------------------------------------------------------------------------
    wrap.addEventListener('keydown', (e) => {
        if (e.target.closest('input, textarea, select')) return;
        const mod = e.ctrlKey || e.metaKey;
        const k = e.key.toLowerCase();
        const done = () => e.preventDefault();
        if (mod && k === 'z') { done(); if (e.shiftKey) step(redo, undo); else step(undo, redo); return; }
        if (mod && k === 'y') { done(); step(redo, undo); return; }
        if (mod && k === 'd') { done(); duplicate(); return; }
        if (mod && k === 'g') { done(); apply((d, ids) => (e.shiftKey ? ungroupObjects(d, ids) : groupObjects(d, ids))); return; }
        if (mod && k === 'a') { done(); setTool('select'); select(design.objects.map((o) => o.id)); return; }
        if (mod || e.altKey) return;
        if (state.pen) {
            if (k === 'enter' || k === 'escape') { done(); finishPen(); return; }
            if (k === 'backspace' || k === 'delete') {
                done();
                state.pen.nodes.pop();
                if (!state.pen.nodes.length) state.pen = null;
                renderDraft();
                return;
            }
        }
        if (k === 'v') setTool('select');
        else if (k === 'p') setTool('pen');
        else if (/^[1-9]$/.test(k) && SHAPE_NAMES[Number(k) - 1]) { state.stamp.shape = SHAPE_NAMES[Number(k) - 1]; setTool('stamp'); }
        else if (k === 'r') { if (state.tool === 'stamp') turnStamp(); else apply((d, ids) => rotateObjects(d, ids)); }
        else if (k === 'escape') select([]);
        else if (k === 'delete' || k === 'backspace') { done(); deleteSelection(); }
        else if (k === ']') apply((d, ids) => reorderObjects(d, ids, e.shiftKey ? Infinity : 1));
        else if (k === '[') apply((d, ids) => reorderObjects(d, ids, e.shiftKey ? -Infinity : -1));
        else if (k.startsWith('arrow') && state.sel.length) {
            done();
            const size = e.shiftKey ? 2 : 0.5;
            const [dx, dy] = { arrowleft: [-size, 0], arrowright: [size, 0], arrowup: [0, -size], arrowdown: [0, size] }[k];
            const obj = editing();
            if (obj && state.node) {
                const n = obj.paths[state.node.path].nodes[state.node.index];
                change(setNode(design, obj.id, state.node.path, state.node.index, { x: n.x + dx, y: n.y + dy }));
            } else {
                change(moveObjects(design, state.sel, dx, dy));
            }
        }
    });

    // ---- reference image -----------------------------------------------------------------------------------
    function showImage(img, url) {
        if (ref.url && ref.url.startsWith('blob:') && ref.url !== url) URL.revokeObjectURL(ref.url);
        Object.assign(ref, { img, url, zoom: 1, dx: 0, dy: 0, visible: true, background: sourceBackground(img) });
        showRef.checked = true;
        refControls.hidden = false;
        for (const [k, input] of Object.entries(ranges)) input.value = ref[k];
        refImage.setAttribute('href', url);
        renderReference();
    }

    function clearImage() {
        if (ref.url && ref.url.startsWith('blob:')) URL.revokeObjectURL(ref.url);
        Object.assign(ref, { img: null, url: null });
        refImage.removeAttribute('href');
        refControls.hidden = true;
        fileInput.value = '';
    }

    function placement() {
        const n = design.size;
        // An SVG with no size of its own can report zero; treat it as square.
        const nw = ref.img.naturalWidth || 100;
        const nh = ref.img.naturalHeight || nw;
        const fit = n / Math.max(nw, nh);
        const w = nw * fit * ref.zoom;
        const h = nh * fit * ref.zoom;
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
        try {
            const c = doc.createElement('canvas');
            c.width = Math.max(1, Math.min(256, img.naturalWidth || 100));
            c.height = Math.max(1, Math.min(256, img.naturalHeight || img.naturalWidth || 100));
            const ctx = c.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(img, 0, 0, c.width, c.height);
            return imageBackground(ctx.getImageData(0, 0, c.width, c.height));
        } catch {
            return null; // an image from another site that does not allow reading it
        }
    }

    function fillFromImage() {
        if (!ref.img) return;
        if (design.objects.length && !win.confirm(text.autofillConfirm)) return;
        const px = design.size * 10;
        const c = doc.createElement('canvas');
        c.width = px;
        c.height = px;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        const p = placement();
        const k = px / design.size;
        ctx.drawImage(ref.img, p.x * k, p.y * k, p.w * k, p.h * k);
        let data;
        try {
            data = ctx.getImageData(0, 0, px, px);
        } catch {
            return;
        }
        const colors = Math.max(1, Math.min(8, Number(colorsInput.value) || 3));
        state.sel = [];
        state.color = 0;
        change(autofill(data, { size: design.size, colors, background: ref.background }));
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
                const next = fromJSON(body);
                state.sel = [];
                change(next);
            } catch {
                win.alert(text.openError);
            }
            openInput.value = '';
        });
    }

    // ---- start ---------------------------------------------------------------------------------------------
    render();
    refresh();

    const api = {
        getDesign: () => design,
        setDesign(next) {
            const d = load(next);
            state.sel = [];
            state.node = null;
            change(d);
        },
        toSvg: (opts = {}) => toSvg(design, { fill: singleColor, ...opts }),
        toJSON: () => toJSON(design),
        /** Put a picture under the grid to trace or fill from: a File or Blob, or an image URL or data URL. */
        loadImage(src) {
            return new Promise((resolve, reject) => {
                const url = typeof src === 'string' ? src : URL.createObjectURL(src);
                const img = new Image();
                if (typeof src === 'string' && !/^(data|blob):/.test(src)) img.crossOrigin = 'anonymous';
                img.onload = () => { showImage(img, url); resolve(); };
                img.onerror = () => reject(new Error('Could not load that image'));
                img.src = url;
            });
        },
        destroy() {
            clearImage();
            clearTimeout(previewTimer);
            wrap.remove();
        },
    };
    return api;
}
