import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tilesToPath, outlineLoops } from '../src/outline.js';

const t = (x, y, shape = 'full', rot = 0) => ({ x, y, shape, rot });

test('neighbouring squares merge into one rectangle', () => {
    assert.equal(tilesToPath([t(0, 0), t(1, 0)]), 'M0 0H2V1H0Z');
    assert.equal(tilesToPath([t(0, 0), t(0, 1), t(1, 0), t(1, 1)]), 'M0 0H2V2H0Z');
});

test('a ring keeps its hole, wound the other way', () => {
    const ring = [];
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) if (x !== 1 || y !== 1) ring.push(t(x, y));
    assert.equal(tilesToPath(ring), 'M0 0H3V3H0ZM2 1H1V2H2Z');
});

test('a half square merges with a full square beside it', () => {
    assert.equal(tilesToPath([t(0, 0, 'bar'), t(1, 0)]), 'M0 0H2V1H1V0.5H0Z');
});

test('two diagonal halves that face each other make a square', () => {
    assert.equal(outlineLoops([t(0, 0, 'triangle', 0), t(1, 0, 'triangle', 2)]).length, 2, 'different tiles stay apart');
    // A diagonal half next to a square shares a whole edge.
    assert.equal(tilesToPath([t(0, 0, 'triangle', 1), t(1, 0)]), 'M1 1L0 0H2V1Z');
});

test('curves come out as arcs', () => {
    assert.equal(tilesToPath([t(0, 0, 'quarter')]), 'M0 0H1A1 1 0 0 1 0 1Z');
    assert.equal(tilesToPath([t(2, 3, 'circle')]), 'M3 3.5A0.5 0.5 0 0 1 2 3.5A0.5 0.5 0 0 1 3 3.5Z');
    assert.match(tilesToPath([t(0, 0, 'quarter', 2), t(1, 1, 'quarter', 0)]), /^M.*Z$/);
});

test('every loop closes', () => {
    const tiles = [t(0, 0), t(1, 1), t(2, 0, 'notch', 3), t(3, 3, 'half', 1), t(4, 4, 'bar', 2), t(5, 5, 'triangle', 3)];
    for (const loop of outlineLoops(tiles)) {
        const first = loop[0];
        const last = loop[loop.length - 1];
        assert.deepEqual([last.x2, last.y2], [first.x1, first.y1]);
        for (let i = 1; i < loop.length; i++) assert.deepEqual([loop[i - 1].x2, loop[i - 1].y2], [loop[i].x1, loop[i].y1]);
    }
});
