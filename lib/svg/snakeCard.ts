/**
 * SVG renderer for /api/snake — an animated contribution-grid snake in the
 * style of Platane/snk. Uses SMIL (animateMotion + animate) so it works in
 * plain <img> tags and inside GitHub READMEs.
 *
 * The snake follows a deterministic serpentine path through the grid; cells
 * with contributions flip to the "eaten" color when the head reaches them,
 * and the animation loops forever (cells reappear each lap).
 */

import type { SnakeGrid } from '@/lib/github/snake';
import { clamp, escapeXml, formatNumber } from '@/lib/utils';
import type { Theme } from './themes';
import { cardFrame, svgDocument } from './card';

export interface SnakeCardOptions {
  username: string;
  theme: Theme;
  grid: SnakeGrid;
  /** Seconds for one full lap of the snake. */
  speed: number;
}

const CELL = 10;
const PITCH = 12; // CELL + 2px gap
const GAP = PITCH - CELL;
const PAD = 24;
const HEADER_H = 40;
const FOOTER_H = 30;

const LEVEL_COLORS: Record<'dark' | 'light', string[]> = {
  dark: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'],
  light: ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'],
};
const EATEN_COLORS: Record<'dark' | 'light', string> = { dark: '#0d1117', light: '#ffffff' };
const SNAKE_COLORS: Record<'dark' | 'light', string> = { dark: '#39d353', light: '#1a7f37' };

export function renderSnakeCard(opts: SnakeCardOptions): string {
  const { username, theme, grid, speed } = opts;

  const weeks = grid.weeks.length;
  const days = grid.weeks[0]?.length ?? 7;

  if (weeks === 0) {
    const content = `${cardFrame(theme, 460, 150)}
      <text x="${PAD}" y="70" font-size="17" font-weight="700" fill="${theme.title}">${escapeXml(username)}'s Contributions</text>
      <text x="${PAD}" y="100" font-size="13" fill="${theme.subtext}">No contribution data found for the last 365 days.</text>`;
    return svgDocument(460, 150, content, `${username}'s contribution snake`);
  }

  const gridW = weeks * PITCH - GAP;
  const gridH = days * PITCH - GAP;
  const width = PAD * 2 + gridW;
  const footY = PAD + HEADER_H + gridH + 26; // legend baseline
  const height = footY + PAD - 4;

  const ox = PAD;
  const oy = PAD + HEADER_H;
  const cx = (w: number) => ox + w * PITCH + CELL / 2;
  const cy = (d: number) => oy + d * PITCH + CELL / 2;

  // ---- serpentine visit order (row by row, alternating direction) ----
  const order: { w: number; d: number }[] = [];
  for (let d = 0; d < days; d += 1) {
    if (d % 2 === 0) {
      for (let w = 0; w < weeks; w += 1) order.push({ w, d });
    } else {
      for (let w = weeks - 1; w >= 0; w -= 1) order.push({ w, d });
    }
  }

  // ---- motion path through cell centers + cumulative distances ----
  const dPath = order
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${cx(p.w).toFixed(1)} ${cy(p.d).toFixed(1)}`)
    .join(' ');

  const dist = new Array<number>(order.length).fill(0);
  let acc = 0;
  for (let i = 0; i < order.length; i += 1) {
    dist[i] = acc;
    if (i < order.length - 1) {
      const a = order[i];
      const b = order[i + 1];
      acc += Math.hypot(cx(b.w) - cx(a.w), cy(b.d) - cy(a.d));
    }
  }
  const totalDist = acc || 1;

  const lap = clamp(speed, 6, 60);
  const indexOf = new Map(order.map((p, i) => [`${p.w}:${p.d}`, i]));
  const levels = LEVEL_COLORS[theme.id];
  const eaten = EATEN_COLORS[theme.id];

  // ---- cells (with eat animation for contributing days) ----
  let cells = '';
  for (let w = 0; w < weeks; w += 1) {
    for (let d = 0; d < days; d += 1) {
      const cell = grid.weeks[w]?.[d];
      const level = cell?.level ?? 0;
      const color = levels[level];
      const x = ox + w * PITCH;
      const y = oy + d * PITCH;
      if (level > 0) {
        const idx = indexOf.get(`${w}:${d}`);
        const delay = idx === undefined ? 0 : (dist[idx] / totalDist) * lap;
        cells +=
          `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${color}">` +
          `<animate attributeName="fill" values="${color};${eaten};${eaten}" keyTimes="0;0.003;1" dur="${lap}s" begin="${delay.toFixed(2)}s" repeatCount="indefinite"/>` +
          `</rect>`;
      } else {
        cells += `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${color}"/>`;
      }
    }
  }

  // ---- snake: head + trailing body circles on the same motion path ----
  const snakeColor = SNAKE_COLORS[theme.id];
  const bodyCount = 10;
  const spacing = 0.12;
  let snake = '';
  for (let i = bodyCount; i >= 1; i -= 1) {
    const opacity = (0.3 + 0.6 * (i / bodyCount)).toFixed(2);
    snake +=
      `<circle r="4.4" fill="${snakeColor}" opacity="${opacity}">` +
      `<animateMotion dur="${lap}s" repeatCount="indefinite" begin="-${(i * spacing).toFixed(2)}s" path="${dPath}"/>` +
      `</circle>`;
  }
  snake += `<circle r="4.9" fill="${snakeColor}"><animateMotion dur="${lap}s" repeatCount="indefinite" begin="0s" path="${dPath}"/></circle>`;

  // ---- legend ----
  const legendStartX = PAD + 38;
  const legend = levels
    .map(
      (c, lv) =>
        `<rect x="${legendStartX + lv * 16}" y="${footY - 12}" width="${CELL}" height="${CELL}" rx="2" fill="${c}"/>`
    )
    .join('');
  const moreX = legendStartX + levels.length * 16 + 12;

  const content = `
    ${cardFrame(theme, width, height)}
    <text x="${PAD}" y="${PAD + 24}" font-size="17" font-weight="700" fill="${theme.title}">${escapeXml(username)}'s Contributions</text>
    <text x="${width - PAD}" y="${PAD + 24}" text-anchor="end" font-size="12" fill="${theme.subtext}">Last 365 days · ${formatNumber(grid.totalContributions)} total</text>
    ${cells}
    ${snake}
    <text x="${PAD}" y="${footY}" font-size="11" fill="${theme.subtext}">Less</text>
    ${legend}
    <text x="${moreX}" y="${footY}" font-size="11" fill="${theme.subtext}">More</text>
  `;

  return svgDocument(width, height, content, `${username}'s contribution snake`);
}
