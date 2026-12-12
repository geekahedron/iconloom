# Iconloom

Draw icons on a 24×24 grid, trace them from a picture, and export clean SVG in full color and in a single color.

**Try it:** https://geekahedron.github.io/iconloom/

Icons are built from shapes whose points sit on the grid's half-squares:

- **Pen.** Click to place corners, drag to pull out a curve, click the first point to close. Points and their curve
  handles snap to the grid, so lines stay crisp at small sizes.
- **Stamps.** Square, diagonal half, quarter circle, inside curve, half circle, half square and circle. Drag to place
  one at any size, then reshape it like any other shape.
- **Edit.** Drag points and handles, double-click a point to switch between curve and corner, double-click an edge
  to add a point. Move, duplicate, group, flip, turn and reorder shapes.
- **Fill or stroke, add or subtract.** A shape can be filled or drawn as a line of any width. A subtracting shape
  cuts its outline out of everything below it.
- **Full color and single color from one design.** The single-color version is every shape merged into one
  silhouette. Mark a color *cut out* and its shapes become holes instead, so an eye or a letter still shows.
- **Trace a picture**, or **fill from it** for a first draft: the picture is sampled square by square and turned
  into shapes with smooth edges.

Exports are plain filled paths: no strokes, masks or clip paths, so they work anywhere an SVG icon does.

## Use it on a page

```html
<link rel="stylesheet" href="iconloom/src/editor.css">
<div id="icon-editor"></div>
<script type="module">
    import { createEditor } from './iconloom/src/index.js';

    const editor = await createEditor(document.getElementById('icon-editor'), {
        singleColor: '#f4623a',
        onChange(design) { /* save it somewhere */ },
    });

    editor.toSvg({ mode: 'color' });   // full color
    editor.toSvg({ mode: 'single' });  // one color, with cut-outs
    editor.toJSON();                   // the design, to open again
    await editor.loadImage(url);       // a picture to trace (File, Blob, URL or data URL)
</script>
```

The path maths uses [paper.js](http://paperjs.org/) (MIT), included in `vendor/`. `createEditor` loads it from
there unless the page already has `window.paper`, or you pass `paperUrl`.

| Option | Default | |
| --- | --- | --- |
| `design` | empty grid | A design to start from (saved JSON, version 1 or 2, or a design object). |
| `size` | `24` | Grid size for a new design. |
| `singleColor` | `#f4623a` | Color for the single-color previews and export. |
| `previewSizes` | `[16, 24, 48]` | Pixel sizes shown in the preview. |
| `files` | `true` | Show the download, save and open buttons. |
| `paperUrl` | `vendor/paper-core.min.js` | Where to load paper.js from. |
| `text` | English | Replacement wording for any label (see `TEXT` in `src/editor.js`). |
| `onChange` | | Called with the design after every change. |

The editor's look is set by CSS custom properties on `.il` (`--il-accent`, `--il-line`, `--il-radius` and so on).

### Keys

| Key | |
| --- | --- |
| `V`, `P` | Select, pen |
| `1` – `7` | Stamp a shape; `R` turns it |
| `R` | Turn the selection a quarter turn |
| Arrows | Move the selection (or the selected point) half a square; with `Shift`, two |
| `Delete` | Delete the selected point, or the selection |
| `Enter`, `Esc` | Finish an open line |
| `Ctrl+D`, `Ctrl+G`, `Ctrl+Shift+G` | Duplicate, group, ungroup |
| `[`, `]` | Back, forward (with `Shift`: to the bottom, to the top) |
| `Ctrl+Z`, `Ctrl+Shift+Z` | Undo, redo |

Hold `Alt` while dragging a handle to move it without its partner, or while dragging a point to pull new handles out
of it.

## Use the core

```js
import { ready, createDesign, makeObject, node, addObjects, stampPaths, toSvg, autofill } from 'iconloom';

await ready();   // loads paper.js in a browser; in Node, set globalThis.paper yourself

let design = createDesign({ palette: [{ color: '#f4623a' }, { color: '#ffffff', hole: true }] });
design = addObjects(design, [
    makeObject(stampPaths('circle', 0, 2, 2, 22, 22)),                         // a big circle
    makeObject(stampPaths('full', 0, 9, 9, 15, 15), { op: 'subtract' }),         // with a square hole
    makeObject([{ closed: false, nodes: [node(4, 20), node(20, 20)] }], { style: 'stroke', width: 2 }),
]);

toSvg(design);                                  // <svg ...><path fill="#f4623a" d="..."/></svg>
toSvg(design, { mode: 'single', size: 48 });

const draft = autofill(imageData, { colors: 3 });   // ImageData (or { data, width, height }) covering the grid
```

## Saved format

```json
{
    "format": "iconloom",
    "version": 2,
    "size": 24,
    "palette": [{ "color": "#f4623a" }, { "color": "#ffffff", "hole": true }],
    "objects": [
        { "paths": [{ "closed": true, "nodes": [[2, 2], [12, 2, [-2, -3], [2, 3]], [7, 12]] }], "color": 0 },
        { "paths": [{ "closed": false, "nodes": [[4, 20], [20, 20]] }], "color": 0, "style": "stroke", "width": 2 },
        { "paths": [{ "closed": true, "nodes": [[9, 9], [15, 9], [15, 15], [9, 15]] }], "color": 0, "op": "subtract" }
    ]
}
```

A node is `[x, y]`, or `[x, y, in, out]` with its curve handles as offsets from the point (`null` for none). Objects
draw in order; `op: "subtract"` cuts from what is below. `group` (any short string) ties objects together. Colors
are `#rrggbb` or `currentColor`. Version 1 files (tile grids) open as shapes.

## Develop

```sh
npm test          # Node 18 or later, no installs needed
npm start         # serves the app at http://localhost:3000
```

Pushes to `main` run the tests and publish the app to GitHub Pages.

## License

MIT. paper.js is MIT, © Jürg Lehni and Jonathan Puckey (`vendor/paper-LICENSE.txt`).
