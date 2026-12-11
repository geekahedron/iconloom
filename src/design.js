import { SHAPES, rotations } from './shapes.js';

// A design is a square grid of tiles plus a palette:
//   { size: 24, palette: [{ color: '#f4623a', hole: false }], tiles: { 'x,y': { shape, rot, color } } }
// `color` on a tile is an index into the palette. A palette entry with `hole: true` is cut out of the
// single-colour version instead of filled.
//
// Saved as JSON: { format: 'iconloom', version: 1, size, palette, tiles: [[x, y, shape, rot, color], ...] }.

export const DEFAULT_SIZE = 24;
export const DEFAULT_COLOR = '#f4623a';

const COLOR = /^(#[0-9a-f]{6}|currentColor)$/i;

export function createDesign({ size = DEFAULT_SIZE, palette = [{ color: DEFAULT_COLOR, hole: false }] } = {}) {
    return { size, palette: palette.map((p) => ({ color: p.color, hole: !!p.hole })), tiles: {} };
}

export function isColor(value) {
    return typeof value === 'string' && COLOR.test(value);
}

const key = (x, y) => `${x},${y}`;

export function getTile(design, x, y) {
    return design.tiles[key(x, y)] || null;
}

/** A copy of the design with tile (x, y) set, or cleared when `tile` is null. Out-of-range cells are ignored. */
export function setTile(design, x, y, tile) {
    if (x < 0 || y < 0 || x >= design.size || y >= design.size) return design;
    const tiles = { ...design.tiles };
    if (tile) {
        tiles[key(x, y)] = { shape: tile.shape, rot: (tile.rot || 0) % rotations(tile.shape), color: tile.color || 0 };
    } else {
        delete tiles[key(x, y)];
    }
    return { ...design, tiles };
}

/** Tiles as a list of {x, y, shape, rot, color}, top to bottom, left to right. */
export function tileList(design) {
    return Object.entries(design.tiles)
        .map(([k, t]) => {
            const [x, y] = k.split(',').map(Number);
            return { x, y, ...t };
        })
        .sort((a, b) => a.y - b.y || a.x - b.x);
}

export function setPaletteColor(design, index, patch) {
    const palette = design.palette.map((p, i) => (i === index ? { ...p, ...patch } : p));
    return { ...design, palette };
}

export function addPaletteColor(design, color) {
    return { ...design, palette: [...design.palette, { color, hole: false }] };
}

/** Remove a palette colour along with its tiles; later colours move down one. */
export function removePaletteColor(design, index) {
    if (design.palette.length <= 1) return design;
    const tiles = {};
    for (const [k, t] of Object.entries(design.tiles)) {
        if (t.color === index) continue;
        tiles[k] = t.color > index ? { ...t, color: t.color - 1 } : t;
    }
    return { ...design, palette: design.palette.filter((_, i) => i !== index), tiles };
}

export function toJSON(design) {
    return {
        format: 'iconloom',
        version: 1,
        size: design.size,
        palette: design.palette.map((p) => (p.hole ? { color: p.color, hole: true } : { color: p.color })),
        tiles: tileList(design).map((t) => [t.x, t.y, t.shape, t.rot, t.color]),
    };
}

/** Read a saved design (object or JSON text). Throws on anything malformed. */
export function fromJSON(input) {
    const data = typeof input === 'string' ? JSON.parse(input) : input;
    if (!data || data.format !== 'iconloom' || data.version !== 1) throw new Error('Not an Iconloom design');
    const size = Number(data.size);
    if (!Number.isInteger(size) || size < 1 || size > 128) throw new Error('Bad grid size');
    if (!Array.isArray(data.palette) || !data.palette.length || !data.palette.every((p) => p && isColor(p.color))) {
        throw new Error('Bad palette');
    }
    let design = createDesign({ size, palette: data.palette });
    for (const t of data.tiles || []) {
        const [x, y, shape, rot, color] = t;
        if (!SHAPES[shape] || !Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(rot) || !(color >= 0 && color < data.palette.length)) {
            throw new Error('Bad tile');
        }
        design = setTile(design, x, y, { shape, rot, color });
    }
    return design;
}
