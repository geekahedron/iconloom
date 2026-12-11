# Iconloom

Draw icons on a 24×24 grid of simple shapes, trace them from a picture, and export clean SVG in full color and in a
single color.

Each square of the grid holds one shape in one color: a full square, a diagonal half, a quarter circle, an inside
curve, a half circle, a half square or a circle, turned whichever way you need. Neighbouring shapes of the same color
are merged into one outline on export, so the SVG stays small and has no hairline seams between tiles.

- **Full color and single color from one design.** The single-color version is every shape merged into one
  silhouette. Mark a color as *cut out* and it becomes a hole instead, so an eye or a letter still shows.
- **Trace a picture.** Load an image under the grid, line it up, and paint over it.
- **Fill from a picture.** Get a first draft in one click: each tile takes the shape and color that best match the
  image under it. Smooth gradients come out as one region instead of bands.
- **No dependencies.** Plain JavaScript modules for the browser, with a core that also runs in Node.

## Try it

```sh
git clone https://github.com/geekahedron/iconloom.git
cd iconloom
npm run demo
```

Then open `http://localhost:3000/demo/`. (Browsers won't load modules from `file://`, so the demo needs a local
server; any static server will do.)

## Use the editor

```html
<link rel="stylesheet" href="iconloom/src/editor.css">
<div id="icon-editor"></div>
<script type="module">
    import { createEditor } from './iconloom/src/index.js';

    const editor = createEditor(document.getElementById('icon-editor'), {
        singleColor: '#f4623a',
        onChange(design) { /* save it somewhere */ },
    });

    // Later:
    editor.toSvg({ mode: 'color' });   // full color
    editor.toSvg({ mode: 'single' });  // one color, with cut-outs
    editor.toJSON();                   // the design, to open again
</script>
```

Options:

| Option | Default | |
| --- | --- | --- |
| `design` | empty grid | A design to start from (saved JSON or a design object). |
| `size` | `24` | Grid size for a new design. |
| `singleColor` | `#f4623a` | Color for the single-color previews and export. |
| `previewSizes` | `[16, 24, 48]` | Pixel sizes shown in the preview. |
| `files` | `true` | Show the download, save and open buttons. |
| `text` | English | Replacement wording for any label (see `TEXT` in `src/editor.js`). |
| `onChange` | | Called with the design after every change. |

The editor's look is set by CSS custom properties on `.il` (`--il-accent`, `--il-line`, `--il-radius` and so on).

### Keys

| Key | |
| --- | --- |
| `1` – `7` | Pick a shape |
| `R` | Turn the shape |
| `E` | Eraser |
| Arrow keys, `Space`, `Delete` | Move around the grid, paint, erase |
| `Ctrl+Z`, `Ctrl+Shift+Z` | Undo, redo |

Tap a tile that already has the current shape to turn it. Right-click erases.

## Use the core without the editor

```js
import { createDesign, setTile, toSvg, autofill } from 'iconloom';

let design = createDesign({ palette: [{ color: '#f4623a' }, { color: '#ffffff', hole: true }] });
design = setTile(design, 3, 4, { shape: 'quarter', rot: 1, color: 0 });

toSvg(design);                                  // <svg ...><path fill="#f4623a" d="..."/></svg>
toSvg(design, { mode: 'single', size: 48 });

// From an ImageData (or { data, width, height }) covering the grid's area:
const draft = autofill(imageData, { colors: 3 });
```

## Saved format

```json
{
    "format": "iconloom",
    "version": 1,
    "size": 24,
    "palette": [{ "color": "#f4623a" }, { "color": "#ffffff", "hole": true }],
    "tiles": [[3, 4, "quarter", 1, 0]]
}
```

Each tile is `[x, y, shape, turns, color]`, where `turns` is how many quarter turns clockwise and `color` indexes the
palette. Colors are `#rrggbb` or `currentColor`.

## How the outlines merge

Every tile's shape is drawn clockwise in half-tile units, with straight edges split into half-tile steps. An edge two
filled neighbours share then appears once in each direction, and those pairs are dropped. What remains is the outside
of each filled area plus the inside of any holes, which chains back into closed loops. See `src/outline.js`.

## Tests

```sh
npm test
```

## License

MIT
