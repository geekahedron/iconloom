import { shapeLoops } from './shapes.js';
import { outlineLoops } from './outline.js';
import { fromJSON as tilesFromJSON, tileList } from './tiles.js';

// A design is a list of shape objects drawn in order on a square grid:
//
//   { size: 24, palette: [{ color, hole }], objects: [object, ...] }
//
//   object: { id, paths: [{ closed, nodes: [{ x, y, in, out }] }], color, style, width, op, group }
//     nodes   points on the grid; `in` and `out` are curve handles relative to the point ([dx, dy]) or null
//     color   index into the palette
//     style   'fill' or 'stroke' (a stroke is `width` grid units wide, with round ends and joins)
//     op      'add' draws the shape; 'subtract' cuts it out of everything drawn before it
//     group   objects sharing a group id are selected and moved together
//
// A palette colour with `hole: true` is cut out of the single-colour version instead of filled.
//
// Saved as JSON: { format: 'iconloom', version: 2, size, palette, objects } with the same fields.
// Version 1 files (tile grids) are converted on opening.

export const DEFAULT_SIZE = 24;
export const DEFAULT_COLOR = '#f4623a';
export const SNAP = 0.5;

const COLOR = /^(#[0-9a-f]{6}|currentColor)$/i;

export function isColor(value) {
    return typeof value === 'string' && COLOR.test(value);
}

export function snap(v, step = SNAP) {
    return Math.round(v / step) * step;
}

let counter = 0;
export function newId() {
    counter = (counter + 1) % 1e6;
    return Date.now().toString(36).slice(-5) + counter.toString(36);
}

export function createDesign({ size = DEFAULT_SIZE, palette = [{ color: DEFAULT_COLOR }] } = {}) {
    return { size, palette: palette.map((p) => ({ color: p.color, hole: !!p.hole })), objects: [] };
}

export function makeObject(paths, { color = 0, style = 'fill', width = 1, op = 'add', group = null } = {}) {
    return { id: newId(), paths, color, style, width, op, group };
}

export function node(x, y, inH = null, outH = null) {
    return { x, y, in: inH, out: outH };
}

// ---- reading objects ----------------------------------------------------------------------------------------

const fmt = (n) => String(Math.round(n * 1000) / 1000);

/** SVG path data for an object's own outline (before any adding or cutting). */
export function objectPath(obj) {
    let d = '';
    for (const path of obj.paths) {
        const ns = path.nodes;
        if (!ns.length) continue;
        d += `M${fmt(ns[0].x)} ${fmt(ns[0].y)}`;
        const count = path.closed ? ns.length : ns.length - 1;
        for (let i = 0; i < count; i++) {
            const a = ns[i];
            const b = ns[(i + 1) % ns.length];
            // Z draws a straight closing line by itself.
            if (path.closed && i === count - 1 && !a.out && !b.in) break;
            d += segment(a, b);
        }
        if (path.closed) d += 'Z';
    }
    return d;
}

function segment(a, b) {
    if (!a.out && !b.in) return `L${fmt(b.x)} ${fmt(b.y)}`;
    const c1 = a.out ? [a.x + a.out[0], a.y + a.out[1]] : [a.x, a.y];
    const c2 = b.in ? [b.x + b.in[0], b.y + b.in[1]] : [b.x, b.y];
    return `C${fmt(c1[0])} ${fmt(c1[1])} ${fmt(c2[0])} ${fmt(c2[1])} ${fmt(b.x)} ${fmt(b.y)}`;
}

/** The cubic pieces of a path: [{ a, b, p0, p1, p2, p3 }] where a and b index its nodes. */
export function segments(path) {
    const ns = path.nodes;
    const out = [];
    const count = path.closed ? ns.length : ns.length - 1;
    for (let i = 0; i < count; i++) {
        const j = (i + 1) % ns.length;
        const A = ns[i];
        const B = ns[j];
        out.push({
            a: i, b: j,
            p0: [A.x, A.y],
            p1: A.out ? [A.x + A.out[0], A.y + A.out[1]] : [A.x, A.y],
            p2: B.in ? [B.x + B.in[0], B.y + B.in[1]] : [B.x, B.y],
            p3: [B.x, B.y],
        });
    }
    return out;
}

export function bounds(objs) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const o of objs) {
        for (const p of o.paths) {
            for (const n of p.nodes) {
                for (const [x, y] of [[n.x, n.y], n.in && [n.x + n.in[0], n.y + n.in[1]], n.out && [n.x + n.out[0], n.y + n.out[1]]].filter(Boolean)) {
                    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
                }
            }
        }
    }
    return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// ---- changing a design (every function returns a new design) ------------------------------------------------

function mapObjects(design, ids, fn) {
    const set = new Set(ids);
    return { ...design, objects: design.objects.map((o) => (set.has(o.id) ? fn(o) : o)) };
}

function mapNodes(obj, fn) {
    return { ...obj, paths: obj.paths.map((p) => ({ ...p, nodes: p.nodes.map(fn) })) };
}

export function addObjects(design, objs) {
    return { ...design, objects: [...design.objects, ...objs] };
}

export function updateObjects(design, ids, patch) {
    return mapObjects(design, ids, (o) => ({ ...o, ...patch }));
}

export function replaceObject(design, obj) {
    return { ...design, objects: design.objects.map((o) => (o.id === obj.id ? obj : o)) };
}

export function removeObjects(design, ids) {
    const set = new Set(ids);
    return { ...design, objects: design.objects.filter((o) => !set.has(o.id)) };
}

export function moveObjects(design, ids, dx, dy) {
    if (!dx && !dy) return design;
    return mapObjects(design, ids, (o) => mapNodes(o, (n) => ({ ...n, x: n.x + dx, y: n.y + dy })));
}

/** A copy of these objects, moved by (dx, dy); groups among them become new groups. */
export function duplicateObjects(design, ids, dx = 1, dy = 1) {
    const regroup = new Map();
    const copies = design.objects.filter((o) => ids.includes(o.id)).map((o) => {
        let group = o.group;
        if (group) {
            if (!regroup.has(group)) regroup.set(group, newId());
            group = regroup.get(group);
        }
        return mapNodes({ ...o, id: newId(), group }, (n) => ({ ...n, x: n.x + dx, y: n.y + dy }));
    });
    return { design: addObjects(design, copies), ids: copies.map((c) => c.id) };
}

export function groupObjects(design, ids) {
    if (ids.length < 2) return design;
    return updateObjects(design, ids, { group: newId() });
}

export function ungroupObjects(design, ids) {
    return updateObjects(design, ids, { group: null });
}

/** The ids that select together with these (whole groups). */
export function withGroups(design, ids) {
    const groups = new Set(design.objects.filter((o) => ids.includes(o.id) && o.group).map((o) => o.group));
    return design.objects.filter((o) => ids.includes(o.id) || (o.group && groups.has(o.group))).map((o) => o.id);
}

/** Move objects one step up (+1) or down (-1) the drawing order, or to the top / bottom (+/-Infinity). */
export function reorderObjects(design, ids, step) {
    const set = new Set(ids);
    const picked = design.objects.filter((o) => set.has(o.id));
    const rest = design.objects.filter((o) => !set.has(o.id));
    if (!picked.length) return design;
    if (step === Infinity) return { ...design, objects: [...rest, ...picked] };
    if (step === -Infinity) return { ...design, objects: [...picked, ...rest] };
    const first = design.objects.findIndex((o) => set.has(o.id));
    const before = design.objects.slice(0, first).filter((o) => !set.has(o.id)).length;
    const at = Math.max(0, Math.min(rest.length, before + step));
    return { ...design, objects: [...rest.slice(0, at), ...picked, ...rest.slice(at)] };
}

/** Mirror objects across the centre of their shared bounds ('h' left-right, 'v' top-bottom). */
export function flipObjects(design, ids, axis) {
    const b = bounds(design.objects.filter((o) => ids.includes(o.id)));
    if (!b) return design;
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const fx = (h) => h && [axis === 'h' ? -h[0] : h[0], axis === 'v' ? -h[1] : h[1]];
    return mapObjects(design, ids, (o) => {
        const flipped = mapNodes(o, (n) => ({
            x: axis === 'h' ? 2 * cx - n.x : n.x,
            y: axis === 'v' ? 2 * cy - n.y : n.y,
            in: fx(n.in),
            out: fx(n.out),
        }));
        // Mirroring reverses winding; reverse the paths so the result winds the same way as before.
        return { ...flipped, paths: flipped.paths.map(reversePath) };
    });
}

/** Turn objects a quarter turn clockwise about the centre of their shared bounds, kept on the half-grid. */
export function rotateObjects(design, ids) {
    const b = bounds(design.objects.filter((o) => ids.includes(o.id)));
    if (!b) return design;
    const cx = snap(b.x + b.w / 2);
    const cy = snap(b.y + b.h / 2);
    const rh = (h) => h && [-h[1], h[0]];
    return mapObjects(design, ids, (o) => mapNodes(o, (n) => ({ x: cx - (n.y - cy), y: cy + (n.x - cx), in: rh(n.in), out: rh(n.out) })));
}

export function reversePath(path) {
    const nodes = [...path.nodes].reverse().map((n) => ({ ...n, in: n.out, out: n.in }));
    return { ...path, nodes };
}

// ---- nodes --------------------------------------------------------------------------------------------------

export function setNode(design, id, pathIndex, nodeIndex, patch) {
    return mapObjects(design, [id], (o) => ({
        ...o,
        paths: o.paths.map((p, pi) => (pi !== pathIndex ? p : { ...p, nodes: p.nodes.map((n, ni) => (ni === nodeIndex ? { ...n, ...patch } : n)) })),
    }));
}

/** Remove a node; a path left with too few nodes is removed, and an object left with no paths too. */
export function removeNode(design, id, pathIndex, nodeIndex) {
    const obj = design.objects.find((o) => o.id === id);
    if (!obj) return design;
    const paths = obj.paths
        .map((p, pi) => (pi !== pathIndex ? p : { ...p, nodes: p.nodes.filter((_, ni) => ni !== nodeIndex) }))
        .filter((p) => p.nodes.length >= (p.closed ? 3 : 2));
    return paths.length ? replaceObject(design, { ...obj, paths }) : removeObjects(design, [id]);
}

/** A corner node becomes smooth (handles along the line between its neighbours) and a smooth one a corner. */
export function toggleSmooth(design, id, pathIndex, nodeIndex) {
    const obj = design.objects.find((o) => o.id === id);
    const path = obj.paths[pathIndex];
    const n = path.nodes[nodeIndex];
    if (n.in || n.out) return setNode(design, id, pathIndex, nodeIndex, { in: null, out: null });
    const len = path.nodes.length;
    const prev = path.nodes[(nodeIndex - 1 + len) % len];
    const next = path.nodes[(nodeIndex + 1) % len];
    const hasPrev = path.closed || nodeIndex > 0;
    const hasNext = path.closed || nodeIndex < len - 1;
    const a = hasPrev ? prev : n;
    const b = hasNext ? next : n;
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    const reach = Math.max(SNAP, snap(Math.min(Math.hypot(prev.x - n.x, prev.y - n.y), Math.hypot(next.x - n.x, next.y - n.y)) / 3) || SNAP);
    dx = snap((dx / d) * reach);
    dy = snap((dy / d) * reach);
    if (!dx && !dy) dx = SNAP;
    return setNode(design, id, pathIndex, nodeIndex, { in: hasPrev ? [-dx, -dy] : null, out: hasNext ? [dx, dy] : null });
}

/** Split the segment after node `nodeIndex` at t (0..1), keeping the curve's shape; returns { design, index }. */
export function insertNode(design, id, pathIndex, nodeIndex, t) {
    const obj = design.objects.find((o) => o.id === id);
    const path = obj.paths[pathIndex];
    const seg = segments(path)[nodeIndex];
    const lerp = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    const curved = path.nodes[seg.a].out || path.nodes[seg.b].in;
    const nodes = [...path.nodes];
    let mid;
    if (!curved) {
        const m = lerp(seg.p0, seg.p3);
        mid = node(snap(m[0]), snap(m[1]));
    } else {
        const p01 = lerp(seg.p0, seg.p1), p12 = lerp(seg.p1, seg.p2), p23 = lerp(seg.p2, seg.p3);
        const p012 = lerp(p01, p12), p123 = lerp(p12, p23), m = lerp(p012, p123);
        const mx = snap(m[0]);
        const my = snap(m[1]);
        nodes[seg.a] = { ...nodes[seg.a], out: nodes[seg.a].out ? [snap(p01[0] - seg.p0[0]), snap(p01[1] - seg.p0[1])] : null };
        nodes[seg.b] = { ...nodes[seg.b], in: nodes[seg.b].in ? [snap(p23[0] - seg.p3[0]), snap(p23[1] - seg.p3[1])] : null };
        mid = node(mx, my, [snap(p012[0] - mx), snap(p012[1] - my)], [snap(p123[0] - mx), snap(p123[1] - my)]);
    }
    nodes.splice(seg.a + 1, 0, mid);
    const next = mapObjects(design, [id], (o) => ({ ...o, paths: o.paths.map((p, pi) => (pi === pathIndex ? { ...p, nodes } : p)) }));
    return { design: next, index: seg.a + 1 };
}

// ---- palette ------------------------------------------------------------------------------------------------

export function setPaletteColor(design, index, patch) {
    return { ...design, palette: design.palette.map((p, i) => (i === index ? { ...p, ...patch } : p)) };
}

export function addPaletteColor(design, color) {
    return { ...design, palette: [...design.palette, { color, hole: false }] };
}

/** Remove a palette colour along with its objects; later colours move down one. */
export function removePaletteColor(design, index) {
    if (design.palette.length <= 1) return design;
    return {
        ...design,
        palette: design.palette.filter((_, i) => i !== index),
        objects: design.objects.filter((o) => o.color !== index).map((o) => (o.color > index ? { ...o, color: o.color - 1 } : o)),
    };
}

// ---- making shapes ------------------------------------------------------------------------------------------

/**
 * Nodes for an SVG-style circular arc from (x1, y1) to (x2, y2), radius r, small arc, as cubic curves of a quarter
 * turn or less. Returns the handle leaving the start and the nodes after it.
 */
function arcNodes(x1, y1, r, sweep, x2, y2) {
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const dx = x2 - x1, dy = y2 - y1;
    const half = Math.hypot(dx, dy) / 2;
    const h = Math.sqrt(Math.max(0, r * r - half * half));
    // Centre on the side that makes a small arc in the sweep direction (y down: sweep 1 turns clockwise on screen).
    const ux = -dy / (2 * half || 1), uy = dx / (2 * half || 1);
    const sign = sweep ? 1 : -1;
    const cx = mx + sign * ux * h, cy = my + sign * uy * h;
    let a0 = Math.atan2(y1 - cy, x1 - cx);
    let a1 = Math.atan2(y2 - cy, x2 - cx);
    let span = a1 - a0;
    if (sweep && span < 0) span += 2 * Math.PI;
    if (!sweep && span > 0) span -= 2 * Math.PI;
    const pieces = Math.max(1, Math.ceil(Math.abs(span) / (Math.PI / 2) - 1e-9));
    const step = span / pieces;
    const k = (4 / 3) * Math.tan(step / 4) * r;
    const firstOut = [-Math.sin(a0) * k, Math.cos(a0) * k];
    const nodes = [];
    for (let i = 1; i <= pieces; i++) {
        const a = a0 + step * i;
        const px = cx + r * Math.cos(a), py = cy + r * Math.sin(a);
        const tangent = [-Math.sin(a) * k, Math.cos(a) * k];
        nodes.push(node(px, py, [-tangent[0], -tangent[1]], i < pieces ? tangent : null));
    }
    return { firstOut, nodes };
}

/** Paths from loops of { x1, y1, x2, y2, arc } segments (as outline.js and shapes.js give), scaled by `scale`. */
function loopsToPaths(loops, scale, ox = 0, oy = 0) {
    const tidy = (v) => Math.round(v * 1e6) / 1e6;
    return loops.map((loop) => {
        const nodes = [];
        for (const s of loop) {
            const x1 = ox + s.x1 * scale, y1 = oy + s.y1 * scale, x2 = ox + s.x2 * scale, y2 = oy + s.y2 * scale;
            if (!nodes.length) nodes.push(node(x1, y1));
            if (s.arc) {
                const { firstOut, nodes: more } = arcNodes(x1, y1, s.arc.r * scale, s.arc.sweep, x2, y2);
                nodes[nodes.length - 1].out = firstOut;
                nodes.push(...more);
            } else {
                nodes.push(node(x2, y2));
            }
        }
        // The last node is the first again: fold its incoming handle into the first and drop it.
        const last = nodes.pop();
        if (last.in) nodes[0].in = last.in;
        const clean = nodes.map((n) => ({ x: tidy(n.x), y: tidy(n.y), in: n.in && n.in.map(tidy), out: n.out && n.out.map(tidy) }));
        return { closed: true, nodes: dropStraightPoints(clean) };
    });
}

// A corner with no handles in the middle of a straight run adds nothing.
function dropStraightPoints(nodes) {
    if (nodes.length < 4) return nodes;
    return nodes.filter((n, i) => {
        const a = nodes[(i - 1 + nodes.length) % nodes.length];
        const b = nodes[(i + 1) % nodes.length];
        if (n.in || n.out || a.out || b.in) return true;
        return Math.abs((n.x - a.x) * (b.y - n.y) - (n.y - a.y) * (b.x - n.x)) > 1e-9;
    });
}

/** A tile shape (shapes.js) stretched over the rectangle from (x0, y0) to (x1, y1), as one object's paths. */
export function stampPaths(shape, rot, x0, y0, x1, y1) {
    const left = Math.min(x0, x1), top = Math.min(y0, y1);
    const w = Math.abs(x1 - x0) || 1, h = Math.abs(y1 - y0) || 1;
    const loops = shapeLoops(shape, rot).map((loop) => {
        const out = [];
        let x = loop.start.x, y = loop.start.y;
        for (const step of loop.steps) {
            out.push({ x1: x, y1: y, x2: step.x, y2: step.y, arc: step.arc || null });
            x = step.x;
            y = step.y;
        }
        return out;
    });
    // Arcs are drawn for a square; stretch the finished curves instead of the radius.
    const unit = loopsToPaths(loops, 1);
    return unit.map((p) => ({
        ...p,
        nodes: p.nodes.map((n) => ({
            x: left + n.x * w, y: top + n.y * h,
            in: n.in && [n.in[0] * w, n.in[1] * h], out: n.out && [n.out[0] * w, n.out[1] * h],
        })),
    }));
}

/**
 * Drop corner points that sit within `epsilon` of the straight line their neighbours make (Douglas-Peucker), so
 * staircase edges become diagonals while real corners stay. Points on curves are kept as they are.
 */
export function simplifyPath(path, epsilon) {
    const ns = path.nodes;
    if (!path.closed || ns.length < 4 || !(epsilon > 0)) return path;
    const fixed = ns.map((n, i) => !!(n.in || n.out || ns[(i - 1 + ns.length) % ns.length].out || ns[(i + 1) % ns.length].in));
    let anchors = fixed.map((f, i) => (f ? i : -1)).filter((i) => i >= 0);
    if (anchors.length === 0) {
        // No curves: anchor on the two points farthest apart.
        let best = [0, 0, -1];
        for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) {
            const d = (ns[i].x - ns[j].x) ** 2 + (ns[i].y - ns[j].y) ** 2;
            if (d > best[2]) best = [i, j, d];
        }
        anchors = [best[0], best[1]];
    } else if (anchors.length === 1) {
        anchors.push((anchors[0] + Math.floor(ns.length / 2)) % ns.length);
        anchors.sort((a, b) => a - b);
    }
    const keep = new Uint8Array(ns.length);
    anchors.forEach((i) => { keep[i] = 1; });
    const dist = (p, a, b) => {
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        return len ? Math.abs(dx * (a.y - p.y) - dy * (a.x - p.x)) / len : Math.hypot(p.x - a.x, p.y - a.y);
    };
    const reduce = (run) => {
        if (run.length < 3) return;
        const a = ns[run[0]], b = ns[run[run.length - 1]];
        let far = -1, farD = 0;
        for (let k = 1; k < run.length - 1; k++) {
            const d = dist(ns[run[k]], a, b);
            if (d > farD) { farD = d; far = k; }
        }
        if (farD > epsilon) {
            keep[run[far]] = 1;
            reduce(run.slice(0, far + 1));
            reduce(run.slice(far));
        }
    };
    for (let k = 0; k < anchors.length; k++) {
        const from = anchors[k];
        const to = anchors[(k + 1) % anchors.length];
        const run = [from];
        for (let i = (from + 1) % ns.length; ; i = (i + 1) % ns.length) {
            run.push(i);
            if (i === to) break;
        }
        // A run that holds a curve keeps every point.
        if (run.slice(0, -1).some((i) => ns[i].out)) run.forEach((i) => { keep[i] = 1; });
        else reduce(run);
    }
    const nodes = ns.filter((_, i) => keep[i]);
    return nodes.length >= 3 ? { ...path, nodes } : path;
}

/**
 * Objects from a tile design (version 1, or what auto-fill makes): one object per colour, outlines merged.
 * `simplify` smooths staircase edges (see simplifyPath).
 */
export function objectsFromTiles(tileDesign, { simplify = 0 } = {}) {
    const tiles = tileList(tileDesign);
    const objects = [];
    tileDesign.palette.forEach((_, color) => {
        const own = tiles.filter((t) => t.color === color);
        if (!own.length) return;
        // outlineLoops works in half-tile units.
        const paths = loopsToPaths(outlineLoops(own), 0.5).map((p) => simplifyPath(p, simplify));
        objects.push(makeObject(paths, { color }));
    });
    return { ...createDesign({ size: tileDesign.size, palette: tileDesign.palette }), objects };
}

// ---- saving -------------------------------------------------------------------------------------------------

const round = (v) => Math.round(v * 1000) / 1000;
const handle = (h) => (h ? [round(h[0]), round(h[1])] : null);

export function toJSON(design) {
    return {
        format: 'iconloom',
        version: 2,
        size: design.size,
        palette: design.palette.map((p) => (p.hole ? { color: p.color, hole: true } : { color: p.color })),
        objects: design.objects.map((o) => {
            const out = {
                paths: o.paths.map((p) => ({ closed: !!p.closed, nodes: p.nodes.map((n) => {
                    const row = [round(n.x), round(n.y)];
                    if (n.in || n.out) row.push(handle(n.in), handle(n.out));
                    return row;
                }) })),
                color: o.color,
            };
            if (o.style === 'stroke') {
                out.style = 'stroke';
                out.width = o.width;
            }
            if (o.op === 'subtract') out.op = 'subtract';
            if (o.group) out.group = o.group;
            return out;
        }),
    };
}

/** Read a saved design (object or JSON text), version 1 or 2. Throws on anything malformed. */
export function fromJSON(input) {
    const data = typeof input === 'string' ? JSON.parse(input) : input;
    if (!data || data.format !== 'iconloom') throw new Error('Not an Iconloom design');
    if (data.version === 1) return objectsFromTiles(tilesFromJSON(data));
    if (data.version !== 2) throw new Error('Unknown Iconloom version');
    const size = Number(data.size);
    if (!Number.isInteger(size) || size < 1 || size > 128) throw new Error('Bad grid size');
    if (!Array.isArray(data.palette) || !data.palette.length || !data.palette.every((p) => p && isColor(p.color))) throw new Error('Bad palette');
    const num = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 4 * size;
    const pair = (h) => h === null || h === undefined ? null : Array.isArray(h) && h.length === 2 && num(h[0]) && num(h[1]) ? [h[0], h[1]] : bad('handle');
    const objects = (data.objects || []).map((o) => {
        if (!o || !Array.isArray(o.paths) || !(Number.isInteger(o.color) && o.color >= 0 && o.color < data.palette.length)) bad('object');
        const paths = o.paths.map((p) => {
            if (!p || !Array.isArray(p.nodes) || p.nodes.length < 2) bad('path');
            return { closed: !!p.closed, nodes: p.nodes.map((n) => (Array.isArray(n) && num(n[0]) && num(n[1]) ? node(n[0], n[1], pair(n[2]), pair(n[3])) : bad('node'))) };
        });
        const width = o.style === 'stroke' ? Number(o.width) : 1;
        if (!(width > 0 && width <= size)) bad('width');
        return makeObject(paths, {
            color: o.color,
            style: o.style === 'stroke' ? 'stroke' : 'fill',
            width,
            op: o.op === 'subtract' ? 'subtract' : 'add',
            group: typeof o.group === 'string' && o.group.length <= 40 ? o.group : null,
        });
    });
    return { ...createDesign({ size, palette: data.palette }), objects };
}

function bad(what) {
    throw new Error(`Bad ${what}`);
}
