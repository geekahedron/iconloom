// Tile designs (version 1) straight to SVG, without paper.js. Kept for tile-only uses and tests.
import { tileList, isColor } from './tiles.js';
import { tilesToPath } from './outline.js';

/**
 * The design as an SVG string.
 *   mode 'color'  one merged path per palette colour, in palette order (later colours on top).
 *   mode 'single' every tile in one merged path filled with `fill` (default currentColor); colours marked as
 *                 holes are left out, so where they sit inside the icon they show as cut-outs.
 * `size` adds width and height in pixels; `title` adds an accessible name.
 */
export function tilesToSvg(design, { mode = 'color', fill = 'currentColor', size, title } = {}) {
    const tiles = tileList(design);
    let body = '';
    if (mode === 'single') {
        const kept = tiles.filter((t) => !design.palette[t.color]?.hole);
        if (kept.length) body = `<path fill="${safeColor(fill)}" d="${tilesToPath(kept)}"/>`;
    } else {
        design.palette.forEach((p, i) => {
            const own = tiles.filter((t) => t.color === i);
            if (own.length) body += `<path fill="${safeColor(p.color)}" d="${tilesToPath(own)}"/>`;
        });
    }
    const dims = size ? ` width="${Number(size)}" height="${Number(size)}"` : '';
    const label = title ? `<title>${escapeText(title)}</title>` : '';
    const role = title ? ' role="img"' : ' aria-hidden="true"';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${design.size} ${design.size}"${dims}${role}>${label}${body}</svg>`;
}

function safeColor(color) {
    return isColor(color) ? color : 'currentColor';
}

function escapeText(text) {
    return String(text).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
}
