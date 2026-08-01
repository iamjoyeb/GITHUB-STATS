/** SVG renderer for /api/trophy — tiered achievement trophies. */

import type { TrophyMetric } from '@/lib/github/trophy';
import { TROPHY_RANK_COLORS, trophyRankFor } from '@/lib/github/trophy';
import { clamp, escapeXml, formatCompact } from '@/lib/utils';
import type { Theme } from './themes';
import { cardFrame, svgDocument } from './card';

export interface TrophyCardOptions {
  username: string;
  theme: Theme;
  metrics: TrophyMetric[];
  columns: number;
}

const CELL_W = 132;
const CELL_H = 86;
const GAP = 12;
const PAD = 24;
const HEADER_H = 48;

function trophyIcon(color: string, size = 22): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none">` +
    `<path fill="${color}" d="M5 3h14v4.5a7 7 0 0 1-14 0V3Z"/>` +
    `<path fill="${color}" d="M5 4.5H2.6a.9.9 0 0 0 0 1.8H5M19 4.5h2.4a.9.9 0 0 1 0 1.8H19"/>` +
    `<rect x="10.8" y="14.2" width="2.4" height="4" fill="${color}"/>` +
    `<rect x="7.5" y="18.6" width="9" height="2.4" rx="1.2" fill="${color}"/>` +
    `</svg>`
  );
}

export function renderTrophyCard(opts: TrophyCardOptions): string {
  const { username, theme, metrics } = opts;
  const cols = clamp(opts.columns, 1, 12);
  const rows = Math.ceil(metrics.length / cols);
  const width = PAD * 2 + cols * CELL_W + (cols - 1) * GAP;
  const height = HEADER_H + rows * CELL_H + (rows - 1) * GAP + PAD;

  const cells = metrics
    .map((metric, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = PAD + col * (CELL_W + GAP);
      const y = HEADER_H + row * (CELL_H + GAP);
      const rank = trophyRankFor(metric.value);
      const color = TROPHY_RANK_COLORS[rank];
      return (
        `<g transform="translate(${x} ${y})">` +
        `<rect width="${CELL_W}" height="${CELL_H}" rx="10" fill="${theme.card}" stroke="${theme.border}" stroke-width="1"/>` +
        `<g transform="translate(${CELL_W / 2 - 11} 10)">${trophyIcon(color)}</g>` +
        `<text x="${CELL_W / 2}" y="${CELL_H - 38}" text-anchor="middle" font-size="11" fill="${theme.text}">${escapeXml(metric.label)}</text>` +
        `<text x="${CELL_W / 2}" y="${CELL_H - 18}" text-anchor="middle" font-size="12" font-weight="700" fill="${color}">${rank}</text>` +
        `<text x="${CELL_W / 2}" y="${CELL_H - 4}" text-anchor="middle" font-size="10" fill="${theme.subtext}">${formatCompact(metric.value)}</text>` +
        `</g>`
      );
    })
    .join('');

  const content = `
    ${cardFrame(theme, width, height)}
    <text x="${PAD}" y="32" font-size="18" font-weight="700" fill="${theme.title}">${escapeXml(username)}'s GitHub Trophies</text>
    ${cells}
  `;

  return svgDocument(width, height, content, `${username}'s GitHub trophies`);
}
