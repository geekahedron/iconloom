import { SHAPE_NAMES, insideShape, rotations, coveredSides } from './shapes.js';
import { createDesign, setTile } from './tiles.js';
import { objectsFromTiles } from './model.js';

// A first draft of a design from a picture: sample each tile on a small grid of points, sort the points into
// background and a few colours, then give each tile the one shape, turn and colour that agrees with the most points.
//
// `image` is { data, width, height } (an ImageData, or anything shaped like one) covering exactly the grid's area.
// `background` says what to leave empty: 'transparent' (only see-through pixels), a '#rrggbb' colour (that colour
// and see-through pixels), or left out to guess. imageBackground() works it out from the source picture.

const ORDER = ['full', ...SHAPE_NAMES.filter((s) => s !== 'full')];

// How much better (as a share of a tile's points) a shape must fit to beat a plainer one. Without this, round
// shapes win near-ties along straight edges and the outline comes out scalloped.
const COST = { full: 0, bar: 0.03, triangle: 0.04, quarter: 0.08, notch: 0.12, half: 0.12, circle: 0.14 };

/**
 * A draft design of shape objects (one per colour) from a picture, with staircase edges smoothed into diagonals.
 * See autofillTiles for the options; `simplify` (default 0.75 grid units) sets how much to smooth, 0 for none.
 */
export function autofill(image, { simplify = 0.75, ...options } = {}) {
    // Straight pieces only: smoothing turns their staircases into clean edges, where tile curves would leave bumps.
    return objectsFromTiles(autofillTiles(image, { shapes: ['full', 'triangle', 'bar'], ...options }), { simplify });
}

/** The same draft as a tile grid (version 1 design). */
export function autofillTiles(image, { size = 24, colors = 3, samples = 8, palette = null, background = null, shapes = null } = {}) {
    const order = shapes ? ORDER.filter((s) => shapes.includes(s)) : ORDER;
    const points = samplePoints(image, size, samples);
    const empty = backgroundTest(points, size, samples, background);
    const filled = [];
    for (let i = 0; i < points.length; i++) if (!empty[i]) filled.push(points[i]);

    const centres = palette ? palette.map(hexToRgb) : kmeans(filled, Math.max(1, Math.min(colors, 8)));
    const labels = new Int8Array(points.length).fill(-1);
    for (let i = 0; i < points.length; i++) if (!empty[i]) labels[i] = nearest(points[i], centres);

    const masks = {};
    for (const shape of order) {
        masks[shape] = [];
        for (let rot = 0; rot < rotations(shape); rot++) {
            const m = new Uint8Array(samples * samples);
            for (let sy = 0; sy < samples; sy++) {
                for (let sx = 0; sx < samples; sx++) {
                    m[sy * samples + sx] = insideShape(shape, rot, (sx + 0.5) / samples, (sy + 0.5) / samples) ? 1 : 0;
                }
            }
            masks[shape].push(m);
        }
    }

    let design = createDesign({ size, palette: centres.map((c) => ({ color: rgbToHex(c) })) });
    const choices = new Map();
    const per = samples * samples;
    const counts = new Int32Array(centres.length);
    for (let ty = 0; ty < size; ty++) {
        for (let tx = 0; tx < size; tx++) {
            const base = (ty * size + tx) * per;
            counts.fill(0);
            let blank = 0;
            for (let k = 0; k < per; k++) {
                const l = labels[base + k];
                if (l < 0) blank++;
                else counts[l]++;
            }
            if (blank === per) continue;
            const ranked = [{ score: blank, tile: null }];
            const present = [...counts.keys()].filter((c) => counts[c] > 0).sort((a, b) => counts[b] - counts[a]);
            for (const color of present) {
                for (const shape of order) {
                    masks[shape].forEach((m, rot) => {
                        let score = -(COST[shape] ?? 0.1) * per;
                        for (let k = 0; k < per; k++) {
                            const l = labels[base + k];
                            if (m[k] ? l === color : l < 0) score++;
                        }
                        ranked.push({ score, tile: { shape, rot, color } });
                    });
                }
            }
            // Stable sort keeps the earlier (plainer) candidate first on equal scores.
            ranked.sort((a, b) => b.score - a.score);
            choices.set(`${tx},${ty}`, ranked);
            if (ranked[0].tile) design = setTile(design, tx, ty, ranked[0].tile);
        }
    }
    return dropUnused(settle(design, choices));
}

// An inside curve only reads as one in an inside corner, with filled tiles along both of its straight sides; a
// half circle only as the rounded end of something. Elsewhere their points stick out, so take the next best fit.
const NEEDS_SUPPORT = new Set(['notch', 'half']);
const STEP = { top: [0, -1, 'bottom'], right: [1, 0, 'left'], bottom: [0, 1, 'top'], left: [-1, 0, 'right'] };

function supported(design, x, y, tile) {
    return coveredSides(tile.shape, tile.rot).every((side) => {
        const [dx, dy, facing] = STEP[side];
        const next = design.tiles[`${x + dx},${y + dy}`];
        return next && next.color === tile.color && coveredSides(next.shape, next.rot).includes(facing);
    });
}

function settle(design, choices) {
    for (let pass = 0; pass < 3; pass++) {
        let changed = false;
        for (const [key, tile] of Object.entries(design.tiles)) {
            if (!NEEDS_SUPPORT.has(tile.shape)) continue;
            const [x, y] = key.split(',').map(Number);
            if (supported(design, x, y, tile)) continue;
            const next = choices.get(key).find((c) => !c.tile || !NEEDS_SUPPORT.has(c.tile.shape));
            design = setTile(design, x, y, next.tile);
            changed = true;
        }
        if (!changed) break;
    }
    return design;
}

// Points ordered tile by tile (row-major tiles, then row-major points within each tile), as [r, g, b, a].
function samplePoints({ data, width, height }, size, samples) {
    const out = [];
    for (let ty = 0; ty < size; ty++) {
        for (let tx = 0; tx < size; tx++) {
            for (let sy = 0; sy < samples; sy++) {
                for (let sx = 0; sx < samples; sx++) {
                    const px = Math.min(width - 1, Math.floor(((tx + (sx + 0.5) / samples) / size) * width));
                    const py = Math.min(height - 1, Math.floor(((ty + (sy + 0.5) / samples) / size) * height));
                    const i = (py * width + px) * 4;
                    out.push([data[i], data[i + 1], data[i + 2], data[i + 3]]);
                }
            }
        }
    }
    return out;
}

const dist2 = (a, b) => 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2;

// Transparent pixels are background. In an opaque picture the background is the colour most common around its edge.
function backgroundTest(points, size, samples, background) {
    const empty = new Uint8Array(points.length);
    let clear = 0;
    points.forEach((p, i) => {
        if (p[3] < 128) {
            empty[i] = 1;
            clear++;
        }
    });
    if (background === 'transparent' || (!background && clear > points.length * 0.02)) return empty;
    if (background) {
        const bg = hexToRgb(background);
        points.forEach((p, i) => {
            if (dist2(p, bg) < 9 * 40 * 40) empty[i] = 1;
        });
        return empty;
    }

    const per = samples * samples;
    const tally = new Map();
    for (let ty = 0; ty < size; ty++) {
        for (let tx = 0; tx < size; tx++) {
            if (tx > 0 && ty > 0 && tx < size - 1 && ty < size - 1) continue;
            for (let k = 0; k < per; k++) {
                const p = points[(ty * size + tx) * per + k];
                const q = `${p[0] >> 4},${p[1] >> 4},${p[2] >> 4}`;
                const t = tally.get(q) || { n: 0, sum: [0, 0, 0] };
                t.n++;
                t.sum[0] += p[0];
                t.sum[1] += p[1];
                t.sum[2] += p[2];
                tally.set(q, t);
            }
        }
    }
    let top = null;
    for (const t of tally.values()) if (!top || t.n > top.n) top = t;
    const bg = top.sum.map((v) => v / top.n);
    points.forEach((p, i) => {
        if (dist2(p, bg) < 9 * 40 * 40) empty[i] = 1;
    });
    return empty;
}

// k-means with farthest-point seeding, so the same picture always gives the same colours.
function kmeans(points, k) {
    if (!points.length) return [[0, 0, 0]];
    const sample = points.length > 6000 ? points.filter((_, i) => i % Math.ceil(points.length / 6000) === 0) : points;
    const centres = [average(sample)];
    while (centres.length < k) {
        let far = null;
        let farD = -1;
        for (const p of sample) {
            const d = Math.min(...centres.map((c) => dist2(p, c)));
            if (d > farD) {
                farD = d;
                far = p;
            }
        }
        if (farD < 9 * 24 * 24) break;
        centres.push(far.slice(0, 3));
    }
    for (let iter = 0; iter < 12; iter++) {
        const sums = centres.map(() => [0, 0, 0, 0]);
        for (const p of sample) {
            const s = sums[nearest(p, centres)];
            s[0] += p[0];
            s[1] += p[1];
            s[2] += p[2];
            s[3]++;
        }
        sums.forEach((s, i) => {
            if (s[3]) centres[i] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
        });
    }
    return centres;
}

function average(points) {
    const s = [0, 0, 0];
    for (const p of points) {
        s[0] += p[0];
        s[1] += p[1];
        s[2] += p[2];
    }
    return s.map((v) => v / points.length);
}

function nearest(p, centres) {
    let best = 0;
    let bestD = Infinity;
    centres.forEach((c, i) => {
        const d = dist2(p, c);
        if (d < bestD) {
            bestD = d;
            best = i;
        }
    });
    return best;
}

// Palette colours no tile ended up using are removed.
function dropUnused(design) {
    const used = new Set(Object.values(design.tiles).map((t) => t.color));
    if (used.size === design.palette.length || used.size === 0) return design;
    const map = new Map();
    const palette = [];
    design.palette.forEach((p, i) => {
        if (used.has(i)) {
            map.set(i, palette.length);
            palette.push(p);
        }
    });
    const tiles = {};
    for (const [k, t] of Object.entries(design.tiles)) tiles[k] = { ...t, color: map.get(t.color) };
    return { ...design, palette, tiles };
}

/**
 * What counts as background in a source picture: 'transparent' when it has see-through pixels, otherwise the
 * colour most common along its edge.
 */
export function imageBackground({ data, width, height }) {
    const tally = new Map();
    let clear = 0;
    let edge = 0;
    const visit = (x, y) => {
        const i = (y * width + x) * 4;
        edge++;
        if (data[i + 3] < 128) {
            clear++;
            return;
        }
        const q = `${data[i] >> 4},${data[i + 1] >> 4},${data[i + 2] >> 4}`;
        const t = tally.get(q) || { n: 0, sum: [0, 0, 0] };
        t.n++;
        t.sum[0] += data[i];
        t.sum[1] += data[i + 1];
        t.sum[2] += data[i + 2];
        tally.set(q, t);
    };
    for (let x = 0; x < width; x++) {
        visit(x, 0);
        visit(x, height - 1);
    }
    for (let y = 1; y < height - 1; y++) {
        visit(0, y);
        visit(width - 1, y);
    }
    if (clear > edge * 0.1) return 'transparent';
    let top = null;
    for (const t of tally.values()) if (!top || t.n > top.n) top = t;
    return top ? rgbToHex(top.sum.map((v) => v / top.n)) : 'transparent';
}

export function hexToRgb(hex) {
    const n = parseInt(String(hex).slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(c) {
    return '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}
