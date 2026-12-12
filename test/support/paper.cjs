// Loads the vendored paper.js in Node for tests. paper.js expects a browser, so it gets a bare stand-in for one;
// only geometry is used, never drawing.
const fs = require('fs');
const path = require('path');

function HTMLCanvasElement() {}
const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : () => ({ data: [0, 0, 0, 0], width: 0 })),
    set: (t, k, v) => ((t[k] = v), true),
    has: () => true,
});
const rect = () => ({ left: 0, top: 0, width: 1, height: 1 });
// Timers paper.js starts must not keep Node running.
const later = (fn, ms) => { const t = setTimeout(fn, ms); if (t.unref) t.unref(); return t; };
const self = { navigator: { userAgent: 'node' }, addEventListener() {}, setTimeout: later, requestAnimationFrame: (fn) => later(fn, 16), devicePixelRatio: 1 };
self.window = self;
self.HTMLCanvasElement = self.HTMLElement = self.Element = HTMLCanvasElement;
self.getComputedStyle = () => ({ getPropertyValue: () => '' });
self.document = {
    defaultView: self,
    getElementById: () => null,
    addEventListener() {},
    body: { appendChild() {}, getBoundingClientRect: rect },
    documentElement: { getBoundingClientRect: rect },
    createElement: () => Object.assign(Object.create(HTMLCanvasElement.prototype), {
        getContext: () => ctx, width: 1, height: 1, style: {}, ownerDocument: self.document, parentNode: null, nodeName: 'CANVAS',
        getAttribute: () => null, setAttribute() {}, hasAttribute: () => false, addEventListener() {}, removeEventListener() {},
        getBoundingClientRect: rect, getClientRects: () => [1], offsetWidth: 1, offsetHeight: 1, clientWidth: 1, clientHeight: 1,
    }),
};

const code = fs.readFileSync(path.join(__dirname, '../../vendor/paper-core.min.js'), 'utf8');
const mod = { exports: {} };
module.exports = new Function('module', 'exports', 'require', 'self', `${code}\nreturn module.exports;`)(mod, mod.exports, require, self);
