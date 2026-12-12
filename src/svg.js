import { isColor } from './model.js';
import { compose } from './compose.js';

/**
 * The design as an SVG string (paper.js must be loaded).
 *   mode 'color'  one path per layer of colour, in drawing order.
 *   mode 'single' the whole icon as one path filled with `fill` (default currentColor), with cut-outs.
 * `size` adds width and height in pixels; `title` adds an accessible name.
 */
export function toSvg(design, { mode = 'color', fill = 'currentColor', size, title, paper, composed } = {}) {
    const result = composed || compose(design, { paper });
    let body = '';
    if (mode === 'single') {
        if (result.single) body = `<path fill="${safeColor(fill)}" d="${result.single}"/>`;
    } else {
        for (const layer of result.layers) body += `<path fill="${safeColor(design.palette[layer.color]?.color)}" d="${layer.d}"/>`;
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
