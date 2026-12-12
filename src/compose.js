import { objectPath } from './model.js';

// Turning a design into finished outlines, with paper.js doing the adding and cutting.
//
// Objects are drawn in order. An 'add' object joins the layer below it when it is the same colour, otherwise it
// starts a new layer on top. A 'subtract' object cuts its shape out of every layer below it. Strokes are turned
// into filled outlines first, so everything that comes out is a plain filled path.
//
// The single-colour version is one silhouette built the same way, except that objects in a palette colour marked
// as a hole cut out instead of adding.

let scope = null;

/** paper.js, from the page (window.paper) or passed in. Loading it is the caller's job; see ready() in index.js. */
function getPaper(paper) {
    const p = paper || globalThis.paper;
    if (!p || !p.PaperScope) throw new Error('Iconloom needs paper.js (window.paper) to draw shapes.');
    return p;
}

function withScope(paper, fn) {
    if (!scope || scope.__paper !== paper) {
        scope = new paper.PaperScope();
        scope.__paper = paper;
        scope.setup([1, 1]);
        scope.settings.insertItems = false;
    }
    scope.activate();
    try {
        return fn(scope);
    } finally {
        // Leave the page's own paper.js scope active, if it has one.
        if (paper.activate && paper !== scope) paper.activate();
    }
}

/** A stroke as a filled outline: round-ended pieces along the flattened line, joined. */
function strokeOutline(ps, item, width) {
    const r = width / 2;
    let out = null;
    const add = (shape) => {
        out = out ? out.unite(shape, { insert: false }) : shape;
    };
    const paths = item instanceof ps.CompoundPath ? item.children : [item];
    for (const path of paths) {
        const flat = path.clone({ insert: false });
        flat.flatten(Math.max(0.02, width / 20));
        const pts = flat.segments.map((s) => s.point);
        if (flat.closed && pts.length) pts.push(pts[0]);
        if (pts.length === 1) add(new ps.Path.Circle({ center: pts[0], radius: r, insert: false }));
        for (let i = 0; i + 1 < pts.length; i++) {
            const a = pts[i];
            const b = pts[i + 1];
            const v = b.subtract(a);
            if (v.length < 1e-9) continue;
            const n = new ps.Point(-v.y, v.x).normalize(r);
            add(new ps.Path({ segments: [a.add(n), b.add(n), b.subtract(n), a.subtract(n)], closed: true, insert: false }));
            add(new ps.Path.Circle({ center: b, radius: r, insert: false }));
            if (i === 0) add(new ps.Path.Circle({ center: a, radius: r, insert: false }));
        }
    }
    return out;
}

function itemFor(ps, obj) {
    const d = objectPath(obj);
    if (!d) return null;
    const item = new ps.CompoundPath({ pathData: d, insert: false });
    if (obj.style === 'stroke') return strokeOutline(ps, item, obj.width || 1);
    // A fill closes open paths.
    item.children.forEach((c) => { c.closed = true; });
    return item;
}

const tidy = (d) => d.replace(/-?\d*\.\d+/g, (n) => String(Math.round(parseFloat(n) * 1000) / 1000));

function pathData(item) {
    if (!item || item.isEmpty()) return '';
    return tidy(item.pathData || '');
}

/**
 * The finished outlines: { layers: [{ color, d }], single: d } where `color` indexes the palette and `d` is SVG
 * path data, in drawing order; `single` is the one-colour silhouette ('' when nothing is left).
 */
export function compose(design, { paper } = {}) {
    const p = getPaper(paper);
    return withScope(p, (ps) => {
        const layers = [];
        let mono = null;
        for (const obj of design.objects) {
            const shape = itemFor(ps, obj);
            if (!shape) continue;
            if (obj.op === 'subtract') {
                for (const l of layers) l.item = l.item.subtract(shape, { insert: false });
                if (mono) mono = mono.subtract(shape, { insert: false });
                continue;
            }
            const top = layers[layers.length - 1];
            if (top && top.color === obj.color) top.item = top.item.unite(shape, { insert: false });
            else layers.push({ color: obj.color, item: shape });
            if (design.palette[obj.color]?.hole) {
                if (mono) mono = mono.subtract(shape, { insert: false });
            } else {
                mono = mono ? mono.unite(shape, { insert: false }) : shape;
            }
        }
        return {
            layers: layers.map((l) => ({ color: l.color, d: pathData(l.item) })).filter((l) => l.d),
            single: pathData(mono),
        };
    });
}
