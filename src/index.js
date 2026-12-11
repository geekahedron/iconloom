export { SHAPES, SHAPE_NAMES, rotations, insideShape, shapeLoops } from './shapes.js';
export { outlineLoops, loopsToPath, tilesToPath } from './outline.js';
export {
    DEFAULT_SIZE, DEFAULT_COLOR, createDesign, getTile, setTile, tileList, isColor,
    setPaletteColor, addPaletteColor, removePaletteColor, toJSON, fromJSON,
} from './design.js';
export { toSvg } from './svg.js';
export { autofill, imageBackground } from './autofill.js';
export { createEditor } from './editor.js';
