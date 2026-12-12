import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDesign, setTile, getTile, toJSON, fromJSON, removePaletteColor, addPaletteColor } from '../src/tiles.js';
import { tilesToSvg as toSvg } from '../src/tiles-svg.js';

function ringWithEye() {
    let d = createDesign({ palette: [{ color: '#ff0000' }, { color: '#000000', hole: true }] });
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) if (x !== 1 || y !== 1) d = setTile(d, x, y, { shape: 'full', color: 0 });
    return setTile(d, 1, 1, { shape: 'circle', color: 1 });
}

test('tiles are set, turned within range and cleared', () => {
    let d = setTile(createDesign(), 2, 3, { shape: 'triangle', rot: 5, color: 0 });
    assert.deepEqual(getTile(d, 2, 3), { shape: 'triangle', rot: 1, color: 0 });
    assert.equal(setTile(d, 40, 0, { shape: 'full' }), d, 'outside the grid');
    d = setTile(d, 2, 3, null);
    assert.equal(getTile(d, 2, 3), null);
});

test('saving and opening give back the same design', () => {
    const d = ringWithEye();
    const again = fromJSON(JSON.stringify(toJSON(d)));
    assert.deepEqual(again, d);
    assert.throws(() => fromJSON('{"format":"other"}'));
    assert.throws(() => fromJSON({ format: 'iconloom', version: 1, size: 24, palette: [{ color: 'red' }], tiles: [] }));
    assert.throws(() => fromJSON({ format: 'iconloom', version: 1, size: 24, palette: [{ color: '#000000' }], tiles: [[0, 0, 'blob', 0, 0]] }));
});

test('full color draws each color; single color cuts out holes', () => {
    const d = ringWithEye();
    const color = toSvg(d);
    assert.match(color, /<path fill="#ff0000" d="M0 0H3V3H0ZM2 1H1V2H2Z"\/><path fill="#000000" d="M2 1.5A/);
    const single = toSvg(d, { mode: 'single', fill: '#f4623a' });
    assert.equal(single, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><path fill="#f4623a" d="M0 0H3V3H0ZM2 1H1V2H2Z"/></svg>');
    const merged = toSvg({ ...d, palette: d.palette.map((p) => ({ ...p, hole: false })) }, { mode: 'single' });
    assert.equal((merged.match(/<path/g) || []).length, 1, 'without holes, colors merge into one silhouette');
    assert.match(merged, /A0\.5 0\.5/, 'the eye is filled, not cut out');
});

test('svg output escapes titles and refuses odd colors', () => {
    const d = setTile(createDesign({ palette: [{ color: '#000000' }] }), 0, 0, { shape: 'full', color: 0 });
    assert.match(toSvg(d, { title: '<b>&' }), /<title>&lt;b&gt;&amp;<\/title>/);
    assert.match(toSvg(d, { mode: 'single', fill: 'red;stroke:x' }), /fill="currentColor"/);
});

test('removing a color removes its tiles and renumbers the rest', () => {
    let d = addPaletteColor(addPaletteColor(createDesign(), '#00ff00'), '#0000ff');
    d = setTile(setTile(setTile(d, 0, 0, { shape: 'full', color: 0 }), 1, 0, { shape: 'full', color: 1 }), 2, 0, { shape: 'full', color: 2 });
    d = removePaletteColor(d, 1);
    assert.equal(d.palette.length, 2);
    assert.equal(getTile(d, 1, 0), null);
    assert.equal(getTile(d, 2, 0).color, 1);
});
