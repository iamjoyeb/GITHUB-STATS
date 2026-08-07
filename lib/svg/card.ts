/** Inline SVG document helpers shared by every card renderer. */

import { escapeXml } from '@/lib/utils';
import type { Theme } from './themes';
import { FONT } from './themes';

export function svgDocument(width: number, height: number, content: string, ariaLabel: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
    `viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(ariaLabel)}" ` +
    `font-family="${FONT}" ` +
    // Defensive embed sizing: cap the natural size at the card's designed
    // width so a broken/misconfigured <img> (e.g. width="100%"/no width) can
    // never stretch the card beyond its intended size. GitHub markdown already
    // caps <img> at container width, so this only ever prevents an oversized
    // render, and height:auto keeps the aspect ratio on shrink.
    `style="max-width:${width}px;width:100%;height:auto;"` +
    `>${content}</svg>`
  );
}

/** Rounded card background with a 1px border. */
export function cardFrame(theme: Theme, width: number, height: number, rx = 12): string {
  return (
    `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="${rx}" ` +
    `fill="${theme.card}" stroke="${theme.border}" stroke-width="1"/>`
  );
}
