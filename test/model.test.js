import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    createDesign, makeObject, node, objectPath, addObjects, moveObjects, duplicateObjects, groupObjects, withGroups,
    reorderObjects, flipObjects, rotateObjects, removeNode, toggleSmooth, insertNode, stampPaths, objectsFromTiles,
    toJSON, fromJSON, removePaletteColor, addPaletteColor, snap, bounds,
} from '../src/model.js';
import { createDesign as createTiles, setTile } from '../src/tiles.js';

const square = (x, y, s = 2, opts) => makeObject([{ closed: true, nodes: [node(x, y), node(x + s, y), node(x + s, y + s), node(x, y + s)] }], opts);

test('points snap to the half-grid', () => {
    assert.equal(snap(3.26), 3.5);
    assert.equal(snap(3.24), 3);
    assert.equal(snap(-0.3), -0.5);
});

test('an object becomes path data with lines and curves', () => {
    assert.equal(objectPath(square(1, 1)), 'M1 1L3 1L3 3L1 3Z');
    const curve = makeObject([{ closed: false, nodes: [node(0, 0, null, [1, 0]), node(2, 2, [0, -1], null)] }]);
    assert.equal(objectPath(curve), 'M0 0C1 0 2 1 2 2');
});

test('moving, duplicating, grouping and ordering', () => {
    let d = addObjects(createDesign(), [square(0, 0), square(4, 0), square(8, 0)]);
    const [a, b, c] = d.objects.map((o) => o.id);
    d = moveObjects(d, [a], 0.5, 1);
    assert.deepEqual(d.objects[0].paths[0].nodes[0], { x: 0.5, y: 1, in: null, out: null });
    d = groupObjects(d, [a, b]);
    assert.deepEqual(withGroups(d, [a]).sort(), [a, b].sort());
    const dup = duplicateObjects(d, [a, b]);
    assert.equal(dup.design.objects.length, 5);
    assert.notEqual(dup.design.objects[3].group, d.objects[0].group, 'copies form their own group');
    assert.equal(dup.design.objects[3].group, dup.design.objects[4].group);
    assert.deepEqual(reorderObjects(d, [c], -Infinity).objects.map((o) => o.id), [c, a, b]);
    assert.deepEqual(reorderObjects(d, [a], 1).objects.map((o) => o.id), [b, a, c]);
});

test('flipping and turning keep shapes on the grid', () => {
    const tri = makeObject([{ closed: true, nodes: [node(0, 0), node(4, 0), node(0, 2)] }]);
    let d = addObjects(createDesign(), [tri]);
    const flipped = flipObjects(d, [tri.id], 'h');
    assert.deepEqual(bounds(flipped.objects), { x: 0, y: 0, w: 4, h: 2 });
    assert.ok(flipped.objects[0].paths[0].nodes.some((n) => n.x === 4 && n.y === 2));
    const turned = rotateObjects(d, [tri.id]);
    const b = bounds(turned.objects);
    assert.equal(b.w, 2);
    assert.equal(b.h, 4);
});

test('editing nodes', () => {
    let d = addObjects(createDesign(), [square(0, 0, 4)]);
    const id = d.objects[0].id;
    d = toggleSmooth(d, id, 0, 1);
    const n = d.objects[0].paths[0].nodes[1];
    assert.ok(n.in && n.out, 'a corner becomes smooth');
    assert.deepEqual(n.in, [-n.out[0], -n.out[1]]);
    d = toggleSmooth(d, id, 0, 1);
    assert.equal(d.objects[0].paths[0].nodes[1].in, null);
    const ins = insertNode(d, id, 0, 0, 0.5);
    assert.equal(ins.index, 1);
    assert.deepEqual(ins.design.objects[0].paths[0].nodes[1], { x: 2, y: 0, in: null, out: null });
    let small = ins.design;
    for (let i = 0; i < 3; i++) small = removeNode(small, id, 0, 0);
    assert.equal(small.objects.length, 0, 'a closed path needs three points');
});

test('stamps cover their rectangle', () => {
    assert.equal(objectPath({ paths: stampPaths('full', 0, 2, 2, 6, 4) }), 'M2 2L6 2L6 4L2 4Z');
    const circle = stampPaths('circle', 0, 0, 0, 4, 4)[0].nodes;
    assert.equal(circle.length, 4);
    assert.ok(circle.every((p) => Math.abs(Math.hypot(p.x - 2, p.y - 2) - 2) < 1e-9 && p.in && p.out));
    const quarter = stampPaths('quarter', 0, 0, 0, 2, 2)[0].nodes;
    assert.deepEqual([quarter[0].x, quarter[0].y, quarter[1].x, quarter[1].y, quarter[2].x, quarter[2].y], [0, 0, 2, 0, 0, 2]);
});

test('tile designs turn into one merged object per colour', () => {
    let t = createTiles({ palette: [{ color: '#ff0000' }, { color: '#0000ff' }] });
    for (let x = 0; x < 3; x++) t = setTile(t, x, 0, { shape: 'full', color: 0 });
    t = setTile(t, 5, 5, { shape: 'quarter', color: 1 });
    const d = objectsFromTiles(t);
    assert.equal(d.objects.length, 2);
    assert.equal(objectPath(d.objects[0]), 'M0 0L3 0L3 1L0 1Z');
    assert.match(objectPath(d.objects[1]), /^M5 5L6 5C/);
});

test('saving and opening, version 1 included', () => {
    let d = addObjects(createDesign({ palette: [{ color: '#000000' }, { color: '#ffffff', hole: true }] }), [
        square(0, 0, 2, { style: 'stroke', width: 1.5 }),
        makeObject([{ closed: false, nodes: [node(0, 0, null, [1, 0]), node(2, 2, [0, -1], null)] }], { op: 'subtract', group: 'g1', color: 1 }),
    ]);
    const again = fromJSON(JSON.stringify(toJSON(d)));
    assert.deepEqual(toJSON(again), toJSON(d));
    assert.equal(again.objects[0].style, 'stroke');
    assert.equal(again.objects[1].op, 'subtract');
    const v1 = fromJSON({ format: 'iconloom', version: 1, size: 24, palette: [{ color: '#000000' }], tiles: [[0, 0, 'full', 0, 0], [1, 0, 'full', 0, 0]] });
    assert.equal(objectPath(v1.objects[0]), 'M0 0L2 0L2 1L0 1Z');
    for (const bad of [{ format: 'x' }, { format: 'iconloom', version: 3 },
        { format: 'iconloom', version: 2, size: 24, palette: [{ color: '#000000' }], objects: [{ paths: [{ nodes: [[0, 0]] }], color: 0 }] },
        { format: 'iconloom', version: 2, size: 24, palette: [{ color: '#000000' }], objects: [{ paths: [{ nodes: [[0, 0], [1e9, 0]] }], color: 0 }] },
        { format: 'iconloom', version: 2, size: 24, palette: [{ color: '#000000' }], objects: [{ paths: [], color: 4 }] }]) {
        assert.throws(() => fromJSON(bad));
    }
});

test('removing a colour removes its objects', () => {
    let d = addPaletteColor(createDesign(), '#00ff00');
    d = addObjects(d, [square(0, 0, 2, { color: 0 }), square(4, 0, 2, { color: 1 })]);
    d = removePaletteColor(d, 0);
    assert.equal(d.objects.length, 1);
    assert.equal(d.objects[0].color, 0);
});

test('staircase edges smooth into diagonals and real corners stay', async () => {
    const { simplifyPath } = await import('../src/model.js');
    const stairs = { closed: true, nodes: [[0, 0], [4, 0], [4, 1], [3, 1], [3, 2], [2, 2], [2, 3], [1, 3], [1, 4], [0, 4]].map(([x, y]) => node(x, y)) };
    assert.deepEqual(simplifyPath(stairs, 0.75).nodes.map((n) => [n.x, n.y]), [[0, 0], [4, 0], [0, 4]]);
    const box = { closed: true, nodes: [[0, 0], [2, 0], [4, 0], [4, 4], [0, 4]].map(([x, y]) => node(x, y)) };
    assert.deepEqual(simplifyPath(box, 0.75).nodes.map((n) => [n.x, n.y]), [[0, 0], [4, 0], [4, 4], [0, 4]]);
});
