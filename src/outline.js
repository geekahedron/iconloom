import { shapeLoops } from './shapes.js';

// Merging tiles into one outline.
//
// Every tile contributes its edges, all running clockwise, so an edge two filled neighbours share appears once in
// each direction. Dropping those pairs leaves only the outside of the filled area (and the inside of any holes),
// which chains back into closed loops. Coordinates are kept in half-tile units so every corner is a whole number;
// straight edges are cut into half-tile steps so a half square's side still cancels against a full square's.

/** Outline loops for these tiles ({x, y, shape, rot}), in half-tile units. */
export function outlineLoops(tiles) {
    const segments = [];
    const open = new Map();

    function addStraight(x1, y1, x2, y2) {
        const back = open.get(`${x2},${y2},${x1},${y1}`);
        if (back && back.length) {
            segments[back.pop()] = null;
            return;
        }
        const key = `${x1},${y1},${x2},${y2}`;
        if (!open.has(key)) open.set(key, []);
        open.get(key).push(segments.length);
        segments.push({ x1, y1, x2, y2, arc: null });
    }

    for (const tile of tiles) {
        for (const loop of shapeLoops(tile.shape, tile.rot)) {
            let x = 2 * tile.x + 2 * loop.start.x;
            let y = 2 * tile.y + 2 * loop.start.y;
            for (const step of loop.steps) {
                const nx = 2 * tile.x + 2 * step.x;
                const ny = 2 * tile.y + 2 * step.y;
                if (step.arc) {
                    segments.push({ x1: x, y1: y, x2: nx, y2: ny, arc: { r: 2 * step.arc.r, sweep: step.arc.sweep } });
                } else {
                    const n = Math.max(Math.abs(nx - x), Math.abs(ny - y));
                    const sx = Math.sign(nx - x);
                    const sy = Math.sign(ny - y);
                    for (let i = 0; i < n; i++) addStraight(x + i * sx, y + i * sy, x + (i + 1) * sx, y + (i + 1) * sy);
                }
                x = nx;
                y = ny;
            }
        }
    }

    const live = segments.filter(Boolean);
    const from = new Map();
    live.forEach((s, i) => {
        const key = `${s.x1},${s.y1}`;
        if (!from.has(key)) from.set(key, []);
        from.get(key).push(i);
    });
    const used = new Uint8Array(live.length);
    const loops = [];
    for (let i = 0; i < live.length; i++) {
        if (used[i]) continue;
        const loop = [];
        let cur = i;
        while (cur !== undefined && !used[cur]) {
            used[cur] = 1;
            const s = live[cur];
            loop.push(s);
            cur = (from.get(`${s.x2},${s.y2}`) || []).find((j) => !used[j]);
        }
        loops.push(loop);
    }
    return loops;
}

const num = (n) => String(n / 2);

function sameDirection(a, b) {
    return !a.arc && !b.arc && Math.sign(a.x2 - a.x1) === Math.sign(b.x2 - b.x1) && Math.sign(a.y2 - a.y1) === Math.sign(b.y2 - b.y1);
}

/** SVG path data for loops from outlineLoops, in tile units. Straight runs are joined. */
export function loopsToPath(loops) {
    let d = '';
    for (const raw of loops) {
        // Start where the outline turns, so no straight run is split across the start.
        let k = raw.findIndex((s, i) => !sameDirection(raw[(i + raw.length - 1) % raw.length], s));
        if (k < 0) k = 0;
        const loop = raw.slice(k).concat(raw.slice(0, k));
        const runs = [];
        for (const s of loop) {
            const last = runs[runs.length - 1];
            if (last && sameDirection(last, s)) {
                last.x2 = s.x2;
                last.y2 = s.y2;
            } else {
                runs.push({ ...s });
            }
        }
        d += `M${num(runs[0].x1)} ${num(runs[0].y1)}`;
        runs.forEach((r, i) => {
            const closing = i === runs.length - 1 && r.x2 === runs[0].x1 && r.y2 === runs[0].y1;
            if (r.arc) {
                d += `A${num(r.arc.r)} ${num(r.arc.r)} 0 0 ${r.arc.sweep} ${num(r.x2)} ${num(r.y2)}`;
            } else if (closing) {
                return;
            } else if (r.y1 === r.y2) {
                d += `H${num(r.x2)}`;
            } else if (r.x1 === r.x2) {
                d += `V${num(r.y2)}`;
            } else {
                d += `L${num(r.x2)} ${num(r.y2)}`;
            }
        });
        d += 'Z';
    }
    return d;
}

/** Path data covering all these tiles as one merged shape. */
export function tilesToPath(tiles) {
    return loopsToPath(outlineLoops(tiles));
}
