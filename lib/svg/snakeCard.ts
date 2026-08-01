/**
 * SVG renderer for /api/snake — an animated contribution-grid snake.
 *
 * Pure CSS keyframes (no SMIL). The head follows a serpentine path through
 * the grid; every body segment replays the SAME path rule phase-shifted by
 * k cells through a NEGATIVE animation-delay, so segment k sits at
 * `order[(currentIndex - k + N) % N]` — one full discrete cell behind the
 * segment in front of it, at every instant, exactly like classic Snake.
 * Contribution cells flip to the "eaten" color the moment the head reaches
 * them and reset at the start of each lap. Everything loops forever via
 * `animation-iteration-count: infinite` (no SMIL freeze after a full lap).
 *
 * Compactness: the serpentine path is piecewise straight (long horizontal
 * runs + single-cell vertical connectors), so keyframe stops at TURN cells
 * only reproduce every grid cell exactly — interpolation between two
 * collinear stops is pixel-identical to stepping through the cells between
 * them. The final wrap step (last cell -> first cell) is an instant
 * teleport via `animation-timing-function: step-end`, never a diagonal
 * sweep, so segments are always on discrete cells.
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

/** Trailing body segments behind the head (head + BODY_SEGMENTS = total length). */
const BODY_SEGMENTS = 9;

const LEVEL_COLORS: Record<'dark' | 'light', string[]> = {
  dark: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'],
  light: ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'],
};
const EATEN_COLORS: Record<'dark' | 'light', string> = { dark: '#0d1117', light: '#ffffff' };
/** Head is a lighter green, distinct from every grid level color (dark level-4 is #39d353). */
const HEAD_COLORS: Record<'dark' | 'light', string> = { dark: '#7ee787', light: '#1a7f37' };
/** Body blocks use a darker shade so the head reads as the front of the snake. */
const BODY_COLORS: Record<'dark' | 'light', string> = { dark: '#1f883d', light: '#116329' };
const EYE_COLORS: Record<'dark' | 'light', string> = { dark: '#0d1117', light: '#ffffff' };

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
  const xOf = (w: number) => ox + w * PITCH;
  const yOf = (d: number) => oy + d * PITCH;

  // ---- serpentine visit order (row by row, alternating direction) ----
  const order: { w: number; d: number }[] = [];
  for (let d = 0; d < days; d += 1) {
    if (d % 2 === 0) {
      for (let w = 0; w < weeks; w += 1) order.push({ w, d });
    } else {
      for (let w = weeks - 1; w >= 0; w -= 1) order.push({ w, d });
    }
  }

  const N = order.length;
  const lap = clamp(speed, 6, 60);
  const indexOf = new Map(order.map((p, i) => [`${p.w}:${p.d}`, i]));

  // ---- turn cells: indices where the serpentine direction changes ----
  const turns: number[] = [];
  for (let i = 0; i < N; i += 1) {
    const prev = order[i - 1];
    const next = order[i + 1];
    const p = order[i];
    if (i === 0 || i === N - 1) {
      turns.push(i);
    } else {
      const inDir = { dw: p.w - prev.w, dd: p.d - prev.d };
      const outDir = { dw: next.w - p.w, dd: next.d - p.d };
      if (inDir.dw !== outDir.dw || inDir.dd !== outDir.dd) turns.push(i);
    }
  }

  // ---- shared path rule (the head's schedule) ----
  // Stop at every turn cell t at fraction t/N of the lap. The LAST stop gets
  // step-end so the wrap (order[N-1] -> order[0]) is an instant teleport.
  // Body segments reuse this same rule with a negative animation-delay of
  // -((N - k) / N) * lap, which shifts their phase so they trail exactly k
  // cells behind the head (order[(currentIndex - k + N) % N]) at all times.
  const frames = turns.map((t) => {
    const cell = order[t];
    const stepEnd = t === N - 1 ? ';animation-timing-function:step-end' : '';
    return `${((t / N) * 100).toFixed(4)}%{transform:translate(${xOf(cell.w)}px,${yOf(cell.d)}px)${stepEnd}}`;
  });
  const head = order[0];
  const snakeRules = `@keyframes snakePath{${frames.join('')}100%{transform:translate(${xOf(head.w)}px,${yOf(head.d)}px)}}`;

  // ---- CSS keyframes: one rule per contributing cell (eaten flip) ----
  // Cell at order index i: contribution color until the head arrives at
  // i/N of the lap, then eaten to the end of the lap, reset next lap.
  let cellRules = '';
  const levels = LEVEL_COLORS[theme.id];
  const eaten = EATEN_COLORS[theme.id];
  for (let w = 0; w < weeks; w += 1) {
    for (let d = 0; d < days; d += 1) {
      const cell = grid.weeks[w]?.[d];
      const level = cell?.level ?? 0;
      if (level <= 0) continue;
      const idx = indexOf.get(`${w}:${d}`) ?? 0;
      const color = levels[level];
      const pct = ((idx / N) * 100).toFixed(4);
      cellRules +=
        `@keyframes eat${idx}{0%{fill:${color};animation-timing-function:step-end}` +
        `${pct}%{fill:${eaten}}100%{fill:${eaten}}}`;
    }
  }
  const style = `<style>${cellRules}${snakeRules}</style>`;

  // ---- cells ----
  let cells = '';
  for (let w = 0; w < weeks; w += 1) {
    for (let d = 0; d < days; d += 1) {
      const cell = grid.weeks[w]?.[d];
      const level = cell?.level ?? 0;
      const color = levels[level];
      const x = xOf(w);
      const y = yOf(d);
      if (level > 0) {
        const idx = indexOf.get(`${w}:${d}`) ?? 0;
        cells +=
          `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${color}" ` +
          `style="animation:eat${idx} ${lap}s linear 0s infinite"/>`;
      } else {
        cells += `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${color}"/>`;
      }
    }
  }

  // ---- snake: solid full-cell blocks, discrete one-cell spacing ----
  const bodyColor = BODY_COLORS[theme.id];
  const headColor = HEAD_COLORS[theme.id];
  const eyeColor = EYE_COLORS[theme.id];

  let snake = '';
  for (let k = BODY_SEGMENTS; k >= 1; k -= 1) {
    const delay = -(((N - k) % N) / N) * lap; // phase shift: k cells behind the head
    snake +=
      `<rect x="0" y="0" width="${CELL}" height="${CELL}" rx="2" fill="${bodyColor}" ` +
      `style="animation:snakePath ${lap}s linear ${delay.toFixed(3)}s infinite"/>`;
  }
  // head (drawn last, on top): slightly different shade + eyes
  snake +=
    `<g style="animation:snakePath ${lap}s linear 0s infinite">` +
    `<rect x="0" y="0" width="${CELL}" height="${CELL}" rx="2" fill="${headColor}"/>` +
    `<circle cx="3.4" cy="3.4" r="1.4" fill="${eyeColor}"/>` +
    `<circle cx="6.6" cy="3.4" r="1.4" fill="${eyeColor}"/>` +
    `</g>`;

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
    ${style}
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
