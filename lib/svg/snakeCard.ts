/**
 * SVG renderer for /api/snake — an animated contribution-grid snake.
 *
 * Pure CSS keyframes (no SMIL). The head follows the exact fixed path of the
 * classic Platane/snk contribution-grid snake (extracted from its keyframes):
 * it drops in from ABOVE the top-left corner, sweeps right along the top row,
 * zigzags down the right edge (rounding the grid corners just outside it),
 * glides diagonally back across the grid, zigzags up through the middle-left
 * and exits above the top row, looping seamlessly. The path moves in all four
 * directions at a uniform one-cell-per-step rate and is fully deterministic.
 * Every body segment replays the SAME path rule phase-shifted by
 * k cells through a NEGATIVE animation-delay, so segment k sits at
 * `order[(currentIndex - k + N) % N]` — one full discrete cell behind the
 * segment in front of it, at every instant, exactly like classic Snake.
 * Contribution cells flip to the "eaten" color the moment the head reaches
 * them and reset at the start of each lap. Everything loops forever via
 * `animation-iteration-count: infinite` (no SMIL freeze after a full lap).
 *
 * WIDTH-ADAPTIVE: the path is generated for the VISIBLE grid width (see the
 * auto-trim note in renderSnakeCard). For the full 52-week grid the generated
 * path is byte-identical to the classic snk path above; narrower cropped
 * grids get the same shape shrunk to fit, and very narrow ones (< 11 columns)
 * fall back to a simple full-perimeter loop so the snake never leaves the
 * visible columns.
 *
 * GROWTH: each lap the snake starts with exactly 4 segments (head + tail +
 * two more, parked at the classic snk start pose (0..3,-1) above the
 * top-left corner with zero extra CSS) and grows by exactly 2 segments for
 * every contributing cell the head passes (empty cells add nothing), capped
 * at MAX_LEN total segments (16 on the full-width grid, less on narrower
 * grids whose path self-revisits more tightly). Segment k is hidden
 * (opacity 0) until the lap point bornAt[k]/N where the cumulative length
 * first exceeds k, then fades in over a short window and trails k cells
 * behind the head. Near the loop point every grown segment fades back out,
 * so each lap restarts from the base-length state. Movement itself is
 * fixed — the path and discrete one-cell spacing never change; only the
 * length grows.
 *
 * Compactness: the path is piecewise straight at uniform one-cell speed
 * (every step is an exact axis-aligned 1-cell move), so keyframe stops at
 * TURN cells only reproduce every grid cell exactly —
 * interpolation between two collinear stops is pixel-identical to stepping
 * through the cells between them. The path is a CLOSED loop (order[0] is the
 * cell the head reaches at exactly 100%; the final return cell above the top
 * row is one step before it), so the wrap is a seamless continuous slide —
 * no teleport and no hold, which keeps the time-shifted body segments at
 * their exact 1-cell spacing through the loop point.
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
  /** 0.3..1.5 — how much to scale the whole snake card down/up. */
  scale?: number;
}

const CELL = 10;
const PITCH = 12; // CELL + 2px gap
const GAP = PITCH - CELL;
const PAD = 24;
const HEADER_H = 40;
const FOOTER_H = 30;

/** Default scale of the whole snake card (compact by default; override via ?scale=). */
const SNAKE_SCALE = 0.8;

/** Starting snake length at the top of each lap (head + 3 tail blocks). */
const BASE_LEN = 4;
/**
 * Maximum total snake length (head + body) on the full-width grid — growth
 * stops at this cap. The snk path revisits the right-edge cells (e.g. (52,6)
 * at indices 63 and 79, only 16 steps apart), so a snake longer than the
 * tightest revisit gap would overlap itself (the head riding its own tail).
 * 16 = that gap, so the snake can never cross itself anywhere on the path.
 * Narrower cropped grids can have tighter revisit gaps; renderSnakeCard
 * re-derives the actual cap from the generated path each render.
 */
const MAX_LEN = 16;
/**
 * Length of the eat/grow transitions, in percent of one lap. The eaten cell
 * fades to the eaten color over this window after the head arrives, and each
 * new body segment fades in over the same window (instead of snapping), so
 * the growth reads as smooth, not an instant length jump.
 */
const FADE_PCT = 2.5;
/** Grown segments start fading back out this far before the loop point, so
 * the snake smoothly shrinks back to BASE_LEN at the reset instead of
 * disappearing in one frame. */
const RESET_PCT = 96;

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

  const allWeeks = grid.weeks;
  const allWeeksCount = allWeeks.length;

  if (allWeeksCount === 0) {
    const content = `${cardFrame(theme, 460, 150)}
      <text x="${PAD}" y="70" font-size="17" font-weight="700" fill="${theme.title}">${escapeXml(username)}'s Contributions</text>
      <text x="${PAD}" y="100" font-size="13" fill="${theme.subtext}">No contribution data found for the last 365 days.</text>`;
    return svgDocument(460, 150, content, `${username}'s contribution snake`);
  }

  // ---- auto-trim (why it exists) ----
  // A fresh or reactivated account renders a full ~52-week grid where only the
  // last few columns have any contributions — real data is squeezed into a
  // sliver while dozens of empty weeks dominate the card (and it reads as
  // "shrinking" as the year fills up). When the leading weeks are entirely
  // empty we crop them away and rescale the snake's path to the visible width,
  // with a floor of 8 columns so the card never looks too short. Users with
  // dense, year-round activity are unaffected — the crop only kicks in when a
  // leading run of weeks is 100% empty.
  const MIN_WEEKS = 8;
  const firstActiveWeek = allWeeks.findIndex((w) => w.some((d) => d.count > 0));
  const startWeek =
    firstActiveWeek > 0 ? Math.max(0, Math.min(firstActiveWeek, allWeeksCount - MIN_WEEKS)) : 0;
  const visible = startWeek > 0 ? allWeeks.slice(startWeek) : allWeeks;

  const weeks = visible.length;
  const days = visible[0]?.length ?? 7;
  const gridW = weeks * PITCH - GAP;
  const gridH = days * PITCH - GAP;
  const width = PAD * 2 + gridW;
  const footY = PAD + HEADER_H + gridH + 26; // legend baseline
  const height = footY + PAD - 4;

  const ox = PAD;
  const oy = PAD + HEADER_H;
  const xOf = (w: number) => ox + w * PITCH;
  const yOf = (d: number) => oy + d * PITCH;

  // Shrink the whole card (cells, snake, header text and legend all scale
  // together) so the snake reads as a compact card instead of a full-width
  // block. The unscaled layout is kept for the animation math below, then
  // everything is drawn inside a scaling <g> to hit the target size.
  const scale = clamp(opts.scale ?? SNAKE_SCALE, 0.3, 1.5);
  const outW = Math.round(width * scale);
  const outH = Math.round(height * scale);

  // ---- visit order: the snake's path, re-derived for the visible width ----
  // Off-grid space: row -1 sits ABOVE the grid, row 7 BELOW it, columns
  // `weeks`/`weeks+1` to the RIGHT of it. Runs are (start, per-step delta,
  // step count). For grids of 11+ columns the path is the classic
  // Platane/snk contribution-grid snake — for the full 52-week grid this
  // reproduces the fixed snk path EXACTLY, so dense users see no change: the
  // head drops in above the top-left corner, sweeps the top row right,
  // zigzags down the right edge, sweeps back along the bottom row (row 6,
  // the snk return line), zigzags up through the left-middle and returns
  // above the top row — a closed loop that moves in all four directions and
  // turns at every side. Very narrow cropped grids (< 11 columns) use a
  // simpler full-perimeter loop so the snake stays inside the visible columns.
  const order: { w: number; d: number }[] = [{ w: 0, d: -1 }];
  {
    const snk: { x: number; y: number; dx: number; dy: number; n: number }[] = [
      { x: 0, y: -1, dx: 0, dy: 1, n: 1 }, // drop in above the top-left corner
      { x: 0, y: 0, dx: 1, dy: 0, n: weeks - 1 }, // sweep right along the top row
      { x: weeks - 1, y: 0, dx: 0, dy: 1, n: 4 }, // down the right edge
      { x: weeks - 1, y: 4, dx: -1, dy: 0, n: 1 }, // left
      { x: weeks - 2, y: 4, dx: 0, dy: 1, n: 3 }, // down, rounding the bottom corner
      { x: weeks - 2, y: 7, dx: 1, dy: 0, n: 2 }, // right, just below the grid
      { x: weeks, y: 7, dx: 0, dy: -1, n: 1 }, // up
      { x: weeks, y: 6, dx: 1, dy: 0, n: 1 }, // right, just outside the grid
      { x: weeks + 1, y: 6, dx: 0, dy: -1, n: 2 }, // up
      { x: weeks + 1, y: 4, dx: -1, dy: 0, n: 1 }, // left
      { x: weeks, y: 4, dx: 0, dy: -1, n: 4 }, // up the right edge
      { x: weeks, y: 0, dx: -1, dy: 0, n: 1 }, // left
      { x: weeks - 1, y: 0, dx: 0, dy: 1, n: 5 }, // down the right edge again
      { x: weeks - 1, y: 5, dx: 1, dy: 0, n: 1 }, // right
      { x: weeks, y: 5, dx: 0, dy: 1, n: 1 }, // down to row 6
      { x: weeks, y: 6, dx: -1, dy: 0, n: weeks - 11 }, // sweep back along the bottom row
      { x: 11, y: 6, dx: 0, dy: -1, n: 3 }, // up through the middle
      { x: 11, y: 3, dx: -1, dy: 0, n: 2 }, // left
      { x: 9, y: 3, dx: 0, dy: -1, n: 2 }, // up
      { x: 9, y: 1, dx: -1, dy: 0, n: 2 }, // left
      { x: 7, y: 1, dx: 0, dy: -1, n: 1 }, // up
      { x: 7, y: 0, dx: -1, dy: 0, n: 2 }, // left
      { x: 5, y: 0, dx: 0, dy: -1, n: 1 }, // up, above the grid again
      { x: 5, y: -1, dx: -1, dy: 0, n: 4 }, // return above the top row;
      // the head then slides the last cell to the start cell (0,-1) exactly at
      // 100%, closing the loop seamlessly with NO hold (so time-shifted body
      // segments never collapse onto the tail at the loop point)
    ];
    const perimeter: { x: number; y: number; dx: number; dy: number; n: number }[] = [
      { x: 0, y: -1, dx: 0, dy: 1, n: 1 }, // drop in above the top-left corner
      { x: 0, y: 0, dx: 1, dy: 0, n: weeks - 1 }, // sweep right along the top row
      { x: weeks - 1, y: 0, dx: 0, dy: 1, n: 4 }, // down the right edge
      { x: weeks - 1, y: 4, dx: -1, dy: 0, n: 1 }, // left
      { x: weeks - 2, y: 4, dx: 0, dy: 1, n: 3 }, // down, rounding the corner
      { x: weeks - 2, y: 7, dx: 1, dy: 0, n: 2 }, // right, below the grid
      { x: weeks, y: 7, dx: 0, dy: -1, n: 1 }, // up
      { x: weeks, y: 6, dx: 1, dy: 0, n: 1 }, // right
      { x: weeks + 1, y: 6, dx: 0, dy: -1, n: 2 }, // up
      { x: weeks + 1, y: 4, dx: -1, dy: 0, n: 1 }, // left
      { x: weeks, y: 4, dx: 0, dy: -1, n: 4 }, // up the right edge
      { x: weeks, y: 0, dx: -1, dy: 0, n: 1 }, // left
      { x: weeks - 1, y: 0, dx: 0, dy: 1, n: 5 }, // down the right edge
      { x: weeks - 1, y: 5, dx: 1, dy: 0, n: 1 }, // right
      { x: weeks, y: 5, dx: 0, dy: 1, n: 1 }, // down
      { x: weeks, y: 6, dx: -1, dy: 0, n: weeks }, // bottom row back to (0,6)
      { x: 0, y: 6, dx: 0, dy: -1, n: 6 }, // up the left edge
    ];
    const runs = weeks >= 11 ? snk : perimeter;
    for (const r of runs) {
      for (let j = 1; j <= r.n; j += 1) {
        // the closed-loop head slides the final cell onto the start cell
        // (0,-1) at exactly 100% with NO hold, so the time-shifted body
        // segments never collapse onto the tail at the loop point
        order.push({ w: r.x + r.dx * j, d: r.y + r.dy * j });
      }
    }
  }

  const N = order.length;
  const lap = clamp(speed, 6, 60);
  // The snake must never be longer than the tightest revisit gap on the path,
  // or it would overlap itself (the head riding its own tail). The classic
  // full-width grid has a gap of exactly 16 (hence the historical cap); very
  // narrow cropped grids can have tighter cycles, so we shrink the cap (and
  // the base length) to match before the growth scheduling below.
  let minGap = N;
  {
    const lastSeen = new Map<string, number>();
    for (let i = 0; i < N; i += 1) {
      const key = `${order[i].w}:${order[i].d}`;
      if (lastSeen.has(key)) minGap = Math.min(minGap, i - lastSeen.get(key)!);
      lastSeen.set(key, i);
    }
  }
  const baseLen = Math.min(BASE_LEN, minGap);
  const maxLen = Math.min(MAX_LEN, minGap);
  // first-visit index per grid cell: a revisited cell (the path passes the
  // right-edge cells twice) is eaten on its FIRST pass, not its second — the
  // Map must keep the earliest index.
  const indexOf = new Map<string, number>();
  for (let i = 0; i < N; i += 1) {
    const key = `${order[i].w}:${order[i].d}`;
    if (!indexOf.has(key)) indexOf.set(key, i);
  }

  // ---- turn cells: indices where the path direction changes (plus the
  // path start 0 and the final cell N-1, one step before the closed-loop
  // wrap to order[0] at 100%) ----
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
      // tolerance: the diagonal glide's per-cell deltas carry FP noise
      if (Math.abs(inDir.dw - outDir.dw) > 1e-6 || Math.abs(inDir.dd - outDir.dd) > 1e-6) turns.push(i);
    }
  }

  // ---- growth schedule: each lap starts baseLen segments long; the head
  // grows the snake by exactly 2 segments for every contributing cell it
  // passes as it advances through cells 2..N-1 (cells 0..1 are the start
  // pose; empty cells add nothing; a revisited cell grows only on its first
  // visit), capped at maxLen. Movement stays fixed — only the length
  // grows. ----
  const growth: number[] = new Array(N).fill(0);
  const grownOnce = new Set<string>();
  for (let i = 2; i < N; i += 1) {
    const key = `${order[i].w}:${order[i].d}`;
    if (grownOnce.has(key)) continue;
    grownOnce.add(key);
    const cell = visible[order[i].w]?.[order[i].d];
    growth[i] = (cell?.count ?? 0) > 0 ? 2 : 0;
  }
  // lenAt[i] = total snake length once the head has reached cell i (capped)
  const lenAt: number[] = new Array(N).fill(baseLen);
  let len = baseLen;
  for (let i = 2; i < N; i += 1) {
    len = Math.min(maxLen, len + growth[i]);
    lenAt[i] = len;
  }
  const finalLen = lenAt[N - 1];
  // bornAt[k] = first head-cell index where the cumulative length exceeds k
  // (segment k becomes visible there); segments 0..baseLen-1 are born at the
  // start
  const bornAt: number[] = new Array(finalLen).fill(0);
  for (let i = 2, k = baseLen; i < N && k < finalLen; i += 1) {
    while (k < finalLen && lenAt[i] > k) {
      bornAt[k] = i;
      k += 1;
    }
  }

  // ---- shared path rule (the head's schedule) ----
  // Stop at every turn cell t at fraction t/N of the lap. The path is a
  // CLOSED loop: order[0] == the cell the head reaches at 100% (the final
  // cell order[N-1] is one step before it), so the wrap is a seamless
  // continuous slide — no teleport, no hold. Body segments reuse this same
  // rule with a negative animation-delay of -((N - k) / N) * lap, which
  // shifts their phase so they trail exactly k cells behind the head
  // (order[(currentIndex - k + N) % N]) at all times.
  const frames = turns.map((t) => {
    const cell = order[t];
    return `${((t / N) * 100).toFixed(4)}%{transform:translate(${xOf(cell.w)}px,${yOf(cell.d)}px)}`;
  });
  const head = order[0];
  const snakeRules = `@keyframes snakePath{${frames.join('')}100%{transform:translate(${xOf(head.w)}px,${yOf(head.d)}px)}}`;

  // ---- CSS keyframes: one rule per contributing cell ON the path (eaten
  // flip). Cells the snake never visits keep their static contribution color
  // for the whole lap (the path does not cover the entire grid). ----
  // Cell at path index i: contribution color until the head arrives at
  // i/N of the lap, then fades to eaten over FADE_PCT (smooth, not a snap),
  // stays eaten to the end of the lap, resets next lap.
  let cellRules = '';
  const levels = LEVEL_COLORS[theme.id];
  const eaten = EATEN_COLORS[theme.id];
  for (let w = 0; w < weeks; w += 1) {
    for (let d = 0; d < days; d += 1) {
      const cell = visible[w]?.[d];
      const level = cell?.level ?? 0;
      if (level <= 0) continue;
      const idx = indexOf.get(`${w}:${d}`);
      if (idx === undefined) continue; // off-path — never eaten
      const color = levels[level];
      const pct = ((idx / N) * 100).toFixed(4);
      const end = ((idx / N + FADE_PCT / 100) * 100).toFixed(4);
      cellRules +=
        `@keyframes eat${idx}{0%{fill:${color}}` +
        `${pct}%{fill:${color}}${end}%{fill:${eaten}}100%{fill:${eaten}}}`;
    }
  }
  // ---- tail: the plain shared rule needs NO special start pose — with the
  // closed loop, segment k's negative delay parks the base segments at
  // order[N-k] = (1..3,-1) at t=0, which IS the classic snk start pose (head
  // above the top-left corner at (0,-1), the body trailing to its right), and
  // each trails exactly k cells behind the head all lap. Only the grown
  // segments (k >= baseLen) are hidden by their growN opacity rule until
  // their birth cell in the lap, fading in/out smoothly. ----
  const pct = (j: number) => ((j / N) * 100).toFixed(4);
  const bornSet = new Set<number>();
  for (let k = baseLen; k < finalLen; k += 1) bornSet.add(bornAt[k]);
  let growRules = '';
  for (const j of bornSet) {
    const born = pct(j);
    const bornEnd = ((j / N + FADE_PCT / 100) * 100).toFixed(4);
    growRules +=
      `@keyframes grow${j}{0%{opacity:0}` +
      `${born}%{opacity:0}${bornEnd}%{opacity:1}` +
      `${RESET_PCT}%{opacity:1}100%{opacity:0}}`;
  }
  const style = `<style>${cellRules}${growRules}${snakeRules}</style>`;

  // ---- cells ----
  let cells = '';
  for (let w = 0; w < weeks; w += 1) {
    for (let d = 0; d < days; d += 1) {
      const cell = visible[w]?.[d];
      const level = cell?.level ?? 0;
      const color = levels[level];
      const x = xOf(w);
      const y = yOf(d);
      if (level > 0 && indexOf.has(`${w}:${d}`)) {
        const idx = indexOf.get(`${w}:${d}`)!;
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
  // body: the baseLen-1 segments behind the head use the plain phase-shifted
  // shared rule — no custom rule needed, the closed loop parks them at the
  // classic snk start pose (1..3,-1) at t=0. Grown segments (rearmost drawn
  // first, on the bottom): each trails k cells behind the head via the
  // phase-shifted shared rule and is hidden by its growN opacity rule until
  // its birth cell in the lap
  for (let k = finalLen - 1; k >= 1; k -= 1) {
    const delay = -(((N - k) % N) / N) * lap; // phase shift: k cells behind the head
    const grow = k >= baseLen ? `, grow${bornAt[k]} ${lap}s linear 0s infinite` : '';
    snake +=
      `<rect x="0" y="0" width="${CELL}" height="${CELL}" rx="2" fill="${bodyColor}" ` +
      `style="animation:snakePath ${lap}s linear ${delay.toFixed(3)}s infinite${grow}"/>`;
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

  // plotted date span for the header (the cropped window, not the full year)
  const lastWeek = visible[visible.length - 1];
  const firstIso = visible[0]?.[0]?.date ?? '';
  const lastIso = lastWeek?.[lastWeek.length - 1]?.date ?? '';
  const spanDays = firstIso && lastIso
    ? Math.round((Date.parse(lastIso) - Date.parse(firstIso)) / 86_400_000) + 1
    : weeks * 7;

  const content = `
    ${cardFrame(theme, outW, outH)}
    ${style}
    <g transform="scale(${scale})">
    <text x="${PAD}" y="${PAD + 24}" font-size="17" font-weight="700" fill="${theme.title}">${escapeXml(username)}'s Contributions</text>
    <text x="${width - PAD}" y="${PAD + 24}" text-anchor="end" font-size="12" fill="${theme.subtext}">Last ${spanDays} days · ${formatNumber(grid.totalContributions)} total</text>
    ${cells}
    ${snake}
    <text x="${PAD}" y="${footY}" font-size="11" fill="${theme.subtext}">Less</text>
    ${legend}
    <text x="${moreX}" y="${footY}" font-size="11" fill="${theme.subtext}">More</text>
    </g>
  `;

  return svgDocument(outW, outH, content, `${username}'s contribution snake`);
}
