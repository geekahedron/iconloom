import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createDesign, makeObject, node, addObjects } from '../src/model.js';
import { compose } from '../src/compose.js';
import { toSvg } from '../src/svg.js';

const paper = createRequire(import.meta.url)('./support/paper.cjs');

const rect = (x, y, w, h, opts) => makeObject([{ closed: true, nodes: [node(x, y), node(x + w, y), node(x + w, y + h), node(x, y + h)] }], opts);

function area(d) {
    const ps = new paper.PaperScope();
    ps.setup([1, 1]);
    const item = new ps.CompoundPath({ pathData: d, insert: false });
    return Math.abs(item.area);
}

test('same-colour neighbours merge into one layer', () => {
    const d = addObjects(createDesign(), [rect(0, 0, 4, 4), rect(4, 0, 4, 4)]);
    const out = compose(d, { paper });
    assert.equal(out.layers.length, 1);
    assert.equal(area(out.layers[0].d), 32);
});

test('a subtract shape cuts every layer below it', () => {
    const d = addObjects(createDesign({ palette: [{ color: '#ff0000' }, { color: '#0000ff' }] }), [
        rect(0, 0, 4, 4, { color: 0 }), rect(4, 0, 4, 4, { color: 1 }), rect(2, 1, 4, 2, { op: 'subtract' }),
    ]);
    const out = compose(d, { paper });
    assert.deepEqual(out.layers.map((l) => area(l.d)), [12, 12]);
    assert.equal(area(out.single), 24);
});

test('hole colours cut the single-colour version but draw in full colour', () => {
    const d = addObjects(createDesign({ palette: [{ color: '#ff0000' }, { color: '#ffffff', hole: true }] }), [
        rect(0, 0, 6, 6, { color: 0 }), rect(2, 2, 2, 2, { color: 1 }),
    ]);
    const out = compose(d, { paper });
    assert.equal(out.layers.length, 2);
    assert.equal(area(out.single), 32);
    const svg = toSvg(d, { paper });
    assert.match(svg, /<path fill="#ff0000" d="[^"]+"\/><path fill="#ffffff"/);
    assert.match(toSvg(d, { paper, mode: 'single', fill: '#f4623a' }), /^<svg [^>]*viewBox="0 0 24 24"[^>]*><path fill="#f4623a" d="M/);
});

test('strokes become filled outlines with round ends', () => {
    const line = makeObject([{ closed: false, nodes: [node(2, 2), node(10, 2)] }], { style: 'stroke', width: 2 });
    const out = compose(addObjects(createDesign(), [line]), { paper });
    const a = area(out.single);
    assert.ok(Math.abs(a - (8 * 2 + Math.PI)) < 0.1, `area ${a}`);
});

test('nothing left gives empty output', () => {
    const d = addObjects(createDesign(), [rect(0, 0, 2, 2), rect(0, 0, 2, 2, { op: 'subtract' })]);
    const out = compose(d, { paper });
    assert.deepEqual(out, { layers: [], single: '' });
});
