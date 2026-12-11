import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHAPE_NAMES, insideShape, rotations, coveredSides } from '../src/shapes.js';

test('a turned shape covers the turned area', () => {
    // A diagonal half starts in the top-left corner and moves round clockwise.
    assert.equal(insideShape('triangle', 0, 0.1, 0.1), true);
    assert.equal(insideShape('triangle', 1, 0.9, 0.1), true);
    assert.equal(insideShape('triangle', 2, 0.9, 0.9), true);
    assert.equal(insideShape('triangle', 3, 0.1, 0.9), true);
    assert.equal(insideShape('triangle', 1, 0.1, 0.9), false);
    assert.equal(insideShape('bar', 1, 0.9, 0.5), true);
    assert.equal(insideShape('bar', 1, 0.1, 0.5), false);
});

test('area of each shape is about right', () => {
    const area = (shape) => {
        let n = 0;
        const N = 200;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (insideShape(shape, 0, (x + 0.5) / N, (y + 0.5) / N)) n++;
        return n / (N * N);
    };
    const expected = { full: 1, triangle: 0.5, quarter: Math.PI / 4, notch: 1 - Math.PI / 4, half: Math.PI / 8, bar: 0.5, circle: Math.PI / 4 };
    for (const name of SHAPE_NAMES) assert.ok(Math.abs(area(name) - expected[name]) < 0.01, name);
});

test('symmetric shapes have one turn', () => {
    assert.equal(rotations('full'), 1);
    assert.equal(rotations('circle'), 1);
    assert.equal(rotations('quarter'), 4);
});

test('covered sides follow the turn', () => {
    assert.deepEqual(coveredSides('notch', 0), ['top', 'left']);
    assert.deepEqual(coveredSides('notch', 2), ['bottom', 'right']);
    assert.deepEqual(coveredSides('bar', 1), ['right']);
    assert.deepEqual(coveredSides('circle', 3), []);
    // The covered sides really are covered all along.
    for (const shape of SHAPE_NAMES) {
        for (let rot = 0; rot < 4; rot++) {
            for (const side of coveredSides(shape, rot)) {
                const pts = [0.3, 0.5, 0.7].map((t) => ({ top: [t, 0.01], right: [0.99, t], bottom: [t, 0.99], left: [0.01, t] })[side]);
                assert.ok(pts.every(([u, v]) => insideShape(shape, rot, u, v)), `${shape} ${rot} ${side}`);
            }
        }
    }
});
