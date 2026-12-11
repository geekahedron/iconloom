// Tile shapes. Each is drawn in a unit tile (0..1, y down) as closed loops running clockwise on screen, so the
// filled side is always on the right. Straight edges only ever run along tile edges, half-tile marks or diagonals,
// which is what lets neighbouring tiles merge exactly (see outline.js).

export const SHAPES = {
    full: {
        label: 'Square',
        loops: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
        sides: ['top', 'right', 'bottom', 'left'],
        inside: () => true,
    },
    triangle: {
        label: 'Diagonal half',
        loops: [[[0, 0], [1, 0], [0, 1], [0, 0]]],
        sides: ['top', 'left'],
        inside: (u, v) => u + v < 1,
    },
    quarter: {
        label: 'Quarter circle',
        loops: [[[0, 0], [1, 0], { to: [0, 1], r: 1, sweep: 1 }, [0, 0]]],
        sides: ['top', 'left'],
        inside: (u, v) => u * u + v * v < 1,
    },
    notch: {
        label: 'Inside curve',
        loops: [[[0, 0], [1, 0], { to: [0, 1], r: 1, sweep: 0 }, [0, 0]]],
        sides: ['top', 'left'],
        inside: (u, v) => (u - 1) ** 2 + (v - 1) ** 2 > 1,
    },
    half: {
        label: 'Half circle',
        loops: [[[0, 0], [1, 0], { to: [0, 0], r: 0.5, sweep: 1 }]],
        sides: ['top'],
        inside: (u, v) => (u - 0.5) ** 2 + v * v < 0.25,
    },
    bar: {
        label: 'Half square',
        loops: [[[0, 0], [1, 0], [1, 0.5], [0, 0.5], [0, 0]]],
        sides: ['top'],
        inside: (u, v) => v < 0.5,
    },
    circle: {
        label: 'Circle',
        loops: [[[1, 0.5], { to: [0, 0.5], r: 0.5, sweep: 1 }, { to: [1, 0.5], r: 0.5, sweep: 1 }]],
        sides: [],
        inside: (u, v) => (u - 0.5) ** 2 + (v - 0.5) ** 2 < 0.25,
    },
};

export const SHAPE_NAMES = Object.keys(SHAPES);

const SIDE_ORDER = ['top', 'right', 'bottom', 'left'];

/** The tile edges the shape covers from end to end, after `rot` quarter turns clockwise. */
export function coveredSides(shape, rot = 0) {
    return SHAPES[shape].sides.map((side) => SIDE_ORDER[(SIDE_ORDER.indexOf(side) + rot) % 4]);
}

/** Shapes that look the same whichever way they are turned. */
const SYMMETRIC = new Set(['full', 'circle']);

export function rotations(shape) {
    return SYMMETRIC.has(shape) ? 1 : 4;
}

// A quarter turn clockwise about the tile's centre.
function turn([x, y]) {
    return [1 - y, x];
}

function turnBack([x, y]) {
    return [y, 1 - x];
}

/** The shape's loops in tile units after `rot` quarter turns: lists of {x, y, arc?} where each entry is the next point. */
export function shapeLoops(shape, rot = 0) {
    const def = SHAPES[shape];
    if (!def) throw new Error(`Unknown shape: ${shape}`);
    return def.loops.map((loop) => {
        const start = rotate(loop[0], rot);
        const steps = loop.slice(1).map((step) => {
            const point = rotate(Array.isArray(step) ? step : step.to, rot);
            return Array.isArray(step) ? { x: point[0], y: point[1] } : { x: point[0], y: point[1], arc: { r: step.r, sweep: step.sweep } };
        });
        return { start: { x: start[0], y: start[1] }, steps };
    });
}

function rotate(point, rot) {
    let p = point;
    for (let i = 0; i < (rot & 3); i++) p = turn(p);
    return p;
}

/** Whether the point (u, v) of a tile (0..1 each way) is covered by the shape turned `rot` times. */
export function insideShape(shape, rot, u, v) {
    let p = [u, v];
    for (let i = 0; i < (rot & 3); i++) p = turnBack(p);
    return SHAPES[shape].inside(p[0], p[1]);
}
