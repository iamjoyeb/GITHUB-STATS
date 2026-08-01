/**
 * SVG renderer for /api/snake — an animated contribution-grid snake.
 *
 * Pure CSS keyframes (no SMIL). The head follows a fixed clockwise SPIRAL
 * path through the grid (starting at the top-right corner, moving left along
 * the top row, then down, right, up — all four directions — spiraling inward
 * to the middle); every body segment replays the SAME path rule
 * phase-shifted by
 * k cells through a NEGATIVE animation-delay, so segment k sits at
 * `order[(currentIndex - k + N) % N]` — one full discrete cell behind the
 * segment in front of it, at every instant, exactly like classic Snake.
 * Contribution cells flip to the "eaten" color the moment the head reaches
 * them and reset at the start of each lap. Everything loops forever via
 * `animation-iteration-count: infinite` (no SMIL freeze after a full lap).
 *
 * GROWTH: each lap the snake starts with exactly 2 segments (head + tail at
 * the first 2 cells of the path) and grows by exactly 2 segments for every
 * contributing cell the head passes (empty cells add nothing), capped at
 * MAX_LEN total segments. Segment k is hidden (opacity 0) until the lap
 * point bornAt[k]/N where the cumulative length first exceeds k, then snaps
 * to opacity 1 and trails k cells behind the head. At the loop point
 * (100%/0%) every grown segment returns to opacity 0, so each lap restarts
 * from the 2-segment state. Movement itself is fixed — the spiral path and
 * discrete one-cell spacing never change; only the length grows.
 *
 * Compactness: the spiral path is piecewise straight (long straight runs +
 * single-cell turns), so keyframe stops at TURN cells only reproduce every
 * grid cell exactly — interpolation between two collinear stops is
 * pixel-identical to stepping through the cells between them. The final wrap
 * step (last cell -> first cell) is an instant teleport via
 * `animation-timing-function: step-end`, never a diagonal sweep, so segments
 * are always on discrete cells.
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

/** Maximum total snake length (head + body) — growth stops at this cap. */
const MAX_LEN = 40;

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

  // ---- visit order: fixed clockwise SPIRAL starting at the TOP-RIGHT corner
  // (moving left along the top row, then down the left column, right along the
  // bottom row, up the right column, and inward), so the snake moves in all
  // four directions and turns at every side — outer corners first, then rings
  // closer to the middle — always on the same deterministic path. ----
  const order: { w: number; d: number }[] = [];
  {
    const dirs = [
      [-1, 0], // left
      [0, 1], // down
      [1, 0], // right
      [0, -1], // up
    ];
    const visited = new Set<string>();
    let w = weeks - 1;
    let r = 0;
    let dir = 0;
    order.push({ w, d: r });
    visited.add(`${w}:${r}`);
    while (order.length < weeks * days) {
      let moved = false;
      for (let t = 0; t < 4; t += 1) {
        const nw = w + dirs[dir][0];
        const nr = r + dirs[dir][1];
        if (nw >= 0 && nw < weeks && nr >= 0 && nr < days && !visited.has(`${nw}:${nr}`)) {
          w = nw;
          r = nr;
          order.push({ w, d: r });
          visited.add(`${w}:${nr}`);
          moved = true;
          break;
        }
        dir = (dir + 1) % 4;
      }
      if (!moved) break; // full grid always terminates; defensive guard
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

  // ---- growth schedule: each lap starts 2 segments long; the head grows the
  // snake by exactly 2 segments for every contributing cell it passes as it
  // advances through cells 2..N-1 (cells 0,1 are the start pose; empty cells
  // add nothing). Movement stays fixed — only the length grows. ----
  const growth: number[] = new Array(N).fill(0);
  for (let i = 2; i < N; i += 1) {
    const cell = grid.weeks[order[i].w]?.[order[i].d];
    growth[i] = (cell?.count ?? 0) > 0 ? 2 : 0;
  }
  // lenAt[i] = total snake length once the head has reached cell i (capped)
  const lenAt: number[] = new Array(N).fill(2);
  let len = 2;
  for (let i = 2; i < N; i += 1) {
    len = Math.min(MAX_LEN, len + growth[i]);
    lenAt[i] = len;
  }
  const finalLen = lenAt[N - 1];
  // bornAt[k] = first head-cell index where the cumulative length exceeds k
  // (segment k becomes visible there); segments 0 and 1 are born at the start
  const bornAt: number[] = new Array(finalLen).fill(0);
  for (let i = 2, k = 2; i < N && k < finalLen; i += 1) {
    while (k < finalLen && lenAt[i] > k) {
      bornAt[k] = i;
      k += 1;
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
  // ---- tail rule: the second segment has a special start pose at order[1]
  // (so each lap begins with the classic 2-segment snake on the first 2 cells),
  // then trails exactly one cell behind the head for the rest of the lap. The
  // 0% stop is step-end so the tail holds its start cell while the head closes
  // in, then swaps to order[0] the instant the head arrives — no overlap. ----
  const pct = (j: number) => ((j / N) * 100).toFixed(4);
  const tailStops = [
    `0%{transform:translate(${xOf(order[1].w)}px,${yOf(order[1].d)}px);animation-timing-function:step-end}`,
    `${pct(1)}%{transform:translate(${xOf(order[0].w)}px,${yOf(order[0].d)}px)}`,
  ];
  for (const t of turns) {
    if (t === 0 || t === N - 1) continue;
    const c = order[t];
    tailStops.push(`${pct(t + 1)}%{transform:translate(${xOf(c.w)}px,${yOf(c.d)}px)}`);
  }
  const lastTail = order[N - 2];
  tailStops.push(
    `${pct(N - 1)}%{transform:translate(${xOf(lastTail.w)}px,${yOf(lastTail.d)}px);animation-timing-function:step-end}`
  );
  tailStops.push(`100%{transform:translate(${xOf(order[1].w)}px,${yOf(order[1].d)}px)}`);
  const tailRule = `@keyframes snakeTail{${tailStops.join('')}}`;

  // ---- growth opacity rules: one per distinct birth cell. Each hides its
  // segment (opacity 0, step-end) until bornAt/N of the lap, shows it (opacity
  // 1, step-end) through the rest, and resets to 0 at 100% so the next lap
  // restarts from the 2-segment state. ----
  const bornSet = new Set<number>();
  for (let k = 2; k < finalLen; k += 1) bornSet.add(bornAt[k]);
  let growRules = '';
  for (const j of bornSet) {
    growRules +=
      `@keyframes grow${j}{0%{opacity:0;animation-timing-function:step-end}` +
      `${pct(j)}%{opacity:1;animation-timing-function:step-end}100%{opacity:0}}`;
  }
  const style = `<style>${cellRules}${growRules}${tailRule}${snakeRules}</style>`;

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
  // grown body segments (rearmost drawn first, on the bottom): each trails k
  // cells behind the head via the phase-shifted shared rule and is hidden by
  // its growN opacity rule until its birth cell in the lap
  for (let k = finalLen - 1; k >= 2; k -= 1) {
    const delay = -(((N - k) % N) / N) * lap; // phase shift: k cells behind the head
    snake +=
      `<rect x="0" y="0" width="${CELL}" height="${CELL}" rx="2" fill="${bodyColor}" ` +
      `style="animation:snakePath ${lap}s linear ${delay.toFixed(3)}s infinite, grow${bornAt[k]} ${lap}s linear 0s infinite"/>`;
  }
  // tail (segment 1): start pose at order[1], then one cell behind the head
  snake +=
    `<rect x="0" y="0" width="${CELL}" height="${CELL}" rx="2" fill="${bodyColor}" ` +
    `style="animation:snakeTail ${lap}s linear 0s infinite"/>`;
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
