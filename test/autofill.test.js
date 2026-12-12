import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autofillTiles as autofill, imageBackground } from '../src/autofill.js';

function picture(w, h, paint) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(paint(x, y), (y * w + x) * 4);
    return { data, width: w, height: h };
}

test('a square on white fills the same tiles in one color', () => {
    const img = picture(240, 240, (x, y) => (x >= 40 && x < 120 && y >= 80 && y < 200 ? [200, 30, 30, 255] : [255, 255, 255, 255]));
    const d = autofill(img, { colors: 2 });
    assert.equal(d.palette.length, 1);
    assert.equal(Object.keys(d.tiles).length, 8 * 12);
    assert.deepEqual(d.tiles['4,8'], { shape: 'full', rot: 0, color: 0 });
    assert.equal(d.tiles['3,8'], undefined);
});

test('a diagonal edge becomes diagonal halves', () => {
    const img = picture(240, 240, (x, y) => (x + y < 240 ? [0, 0, 0, 255] : [0, 0, 0, 0]));
    const d = autofill(img, { colors: 1 });
    assert.equal(d.tiles['5,18'].shape, 'triangle');
    assert.equal(d.tiles['0,0'].shape, 'full');
    assert.equal(d.tiles['23,23'], undefined);
});

test('a smooth gradient stays one region instead of bands', () => {
    const img = picture(240, 240, (x, y) => (y >= 80 && y < 160 ? [0, 80 + x * 0.6, 0, 255] : [255, 255, 255, 255]));
    const d = autofill(img, { colors: 1 });
    assert.equal(d.palette.length, 1);
    assert.equal(Object.keys(d.tiles).length, 24 * 8);
});

test('the background of a picture is found from its edge', () => {
    assert.equal(imageBackground(picture(20, 20, () => [255, 255, 255, 255])), '#ffffff');
    assert.equal(imageBackground(picture(20, 20, (x) => (x === 0 ? [0, 0, 0, 0] : [255, 0, 0, 255]))), 'transparent');
    const img = picture(240, 240, (x, y) => (x > 100 && x < 140 ? [10, 10, 10, 255] : [240, 240, 240, 255]));
    const d = autofill(img, { background: '#f0f0f0' });
    assert.ok(Object.keys(d.tiles).length > 0 && Object.keys(d.tiles).length < 24 * 6);
});
