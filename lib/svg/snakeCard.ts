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
 *
 * STATIC LAYOUT: the grid under the snake mirrors GitHub's native profile
 * contribution calendar — roughly square ~11px cells with ~3px gaps, a row of
 * month labels across the top (one per month, at the first week of that
 * month), "Mon / Wed / Fri" on the left gutter aligned to rows 1/3/5, and a
 * footer with "Learn how we count contributions" on the left and a
 * "Less … More" legend on the right.
 *
 * FULL-YEAR: the grid is always the full 52-53 week contribution window
 * (empty leading months included, matching GitHub's native calendar), so the
 * 52-week snake path below is byte-identical to the classic snk path. (The
 * renderer still guards very narrow grids with a full-perimeter fallback, but
 * that codepath is never exercised now that the year is never cropped.)
 *
 * GROWTH: each lap the snake starts with exactly 4 base segments (head + 3
 * body blocks, parked at the classic snk start pose (0..3,-1) above the
 * top-left corner with zero extra CSS) and grows by exactly 2 segments for
 * every contributing cell the head passes (empty cells add nothing), capped at
 * MAX_LEN total segments (16 on the full-width grid, less where the path
 * self-revisits more tightly). Each grown segment is hidden (opacity 0) until
 * its birth cell in the lap, fades in over a short window, then trails k cells
 * behind the head. Near the loop point every grown segment fades back out, so
 * each lap restarts from the base length. Movement stays fixed — only the
 * length grows.
 *
 * Compactness: the path is piecewise straight at uniform one-cell speed, so
 * keyframe stops at TURN cells reproduce every grid cell exactly —
 * interpolation between two collinear stops is pixel-identical to stepping
 * through the cells between them. The path is a CLOSED loop (order[0] is the
 * cell the head reaches at exactly 100%; the final return cell above the top
 * row is one step before it), so the wrap is a seamless continuous slide — no
 * teleport and no hold.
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

// Native-GitHub-like geometry: ~11px cells with a ~3px gap (PITCH = CELL+3).
const CELL = 11;
const PITCH = 14; // CELL + 3px gap
const GAP = PITCH - CELL;
const PAD = 20;
const HEADER_H = 44; // band for the card title
const MONTH_H = 20; // band reserved for the month labels across the top
const DAYS_W = 34; // left gutter that holds the "Mon/Wed/Fri" weekday labels

/** Default scale = natural readable size (≈ GitHub's own calendar width). */
const SNAKE_SCALE = 1;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = [
  { d: 1, label: 'Mon' },
  { d: 3, label: 'Wed' },
  { d: 5, label: 'Fri' },
];

/** Starting snake length at the top of each lap (head + 3 tail blocks). */
const BASE_LEN = 4;
/**
 * Maximum total snake length (head + body) on the full-width grid — growth
 * stops at this cap. The snk path revisits the right-edge cells (e.g. (52,6)
 * at indices 63 and 79, only 16 steps apart), so a snake longer than the
 * tightest revisit gap would overlap itself (the head riding its own tail).
 * 16 = that gap. Narrower cropped grids can have tighter revisit gaps;
 * renderSnakeCard re-derives the actual cap from the generated path.
 */
const MAX_LEN = 16;
/** Length of the eat/grow transitions, in percent of one lap. */
const FADE_PCT = 2.5;
/** Grown segments start fading back out this far before the loop point. */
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

type Run = { x: number; y: number; dx: number; dy: number; n: number };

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

  // Always render the FULL year — matching GitHub's native contribution
  // calendar exactly (empty leading months included, the real activity shown
  // as a cluster wherever it falls). No auto-cropping: the snake path and card
  // width are derived from the full 52-53 week grid, which is exactly the
  // width the classic snk path was designed for.
  const visible = allWeeks;

  const weeks = visible.length;
  // A week is ALWAYS 7 days (Sunday-Saturday) — a calendar constant. GitHub's
  // contributionCalendar aligns its weeks Sun-Sat, but a 365-day window rarely
  // starts on a Sunday, so the OLDEST/leftmost week is often partial (as few
  // as 1-2 days). We must NOT infer the row count from `visible[0]` — a short
  // first week would silently cap every column to that few rows. The optional
  // chaining below (`visible[w]?.[d]`) safely falls back to an empty, level-0
  // cell when a partial week lacks day index `d`.
  const days = 7;
  const gridW = weeks * PITCH - GAP;
  const gridH = days * PITCH - GAP;
  const ox = PAD + DAYS_W; // left edge of the grid (past the weekday labels)
  const oy = PAD + HEADER_H + MONTH_H; // top edge of the grid (below the month labels)

  // plotted date span shown in the header (the full year window)
  const lastWeek = visible[visible.length - 1];
  const firstIso = visible[0]?.[0]?.date ?? '';
  const lastIso = lastWeek?.[lastWeek.length - 1]?.date ?? '';
  const spanDays = firstIso && lastIso
    ? Math.round((Date.parse(lastIso) - Date.parse(firstIso)) / 86_400_000) + 1
    : weeks * 7;

  // ---- width safety net ----
  // The header title (top-left) and "Last N days · n total" (top-right), and
  // the footer "Learn how we count contributions" (bottom-left) vs the
  // "Less … More" legend (bottom-right) are fixed-width strings that could
  // collide on a narrow card. Estimate each rendered width (chars * fontSize
  // * 0.6 is a good approximation for this sans font) and bump the card width
  // up if the grid-derived width would leave them too little room.
  const lessW = 24; // "Less" label width
  const moreW = 26; // "More" label width
  const lblGap = 6; // px between a label and the squares
  const sqGap = 2; // px between legend squares
  const legendCount = LEVEL_COLORS[theme.id].length;
  const squaresW = legendCount * CELL + (legendCount - 1) * sqGap;
  const legendW = lessW + lblGap + squaresW + lblGap + moreW;
  const textW = (s: string, fs: number) => s.length * fs * 0.6;
  const headerLeft = textW(`${username}'s Contributions`, 17);
  const headerRight = textW(`Last ${spanDays} days · ${formatNumber(grid.totalContributions)} total`, 12);
  const footerLeftW = textW('Learn how we count contributions', 11);
  const gap = 40; // min whitespace between the left and right text in a row

  let width = ox + gridW + PAD; // grid-derived width
  // header: title starts at ox, right text is right-aligned to width - PAD
  width = Math.max(width, ox + headerLeft + gap + headerRight + PAD);
  // footer: left text starts at PAD, legend is right-aligned to width - PAD
  width = Math.max(width, PAD + footerLeftW + gap + legendW + PAD);

  const footY = oy + gridH + 26; // footer baseline
  const height = footY + PAD - 4;
  const xOf = (w: number) => ox + w * PITCH;
  const yOf = (d: number) => oy + d * PITCH;

  // Default is natural size; scale only when the consumer passes ?scale=.
  const scale = clamp(opts.scale ?? SNAKE_SCALE, 0.3, 1.5);
  const outW = Math.round(width * scale);
  const outH = Math.round(height * scale);

  // ---- static labels (GitHub-native calendar look) ----
  // Month labels: one per month, directly above the first week that falls in
  // that month, so their spacing follows real week positions (not even).
  const monthLabels: string[] = [];
  {
    let last = -1;
    for (let w = 0; w < weeks; w += 1) {
      const iso = visible[w]?.[0]?.date ?? '';
      const m = iso ? Number(iso.slice(5, 7)) : 0; // "yyyy-mm-dd" -> month 1..12
      if (m !== last) {
        last = m;
        const x = ox + w * PITCH;
        if (x < width - PITCH) monthLabels.push(`<text x="${x}" y="${oy - 8}" font-size="11" fill="${theme.subtext}">${escapeXml(MONTHS[m - 1])}</text>`);
      }
    }
  }
  // Weekday labels on the left, aligned to rows 1/3/5.
  const weekdayMarkup = WEEKDAYS.map(
    ({ d, label }) =>
      `<text x="${ox - 8}" y="${oy + d * PITCH + CELL / 2 + 3}" text-anchor="end" font-size="10" fill="${theme.subtext}">${label}</text>`
  ).join('');

  // ---- visit order: the snake's path, re-derived for the visible width ----
  // Off-grid space: row -1 sits ABOVE the grid, row 7 BELOW it, columns
  // `weeks`/`weeks+1` to the RIGHT of it. For grids of 11+ columns the path is
  // the classic Platane/snk snake (for the full 52-week grid this reproduces
  // it EXACTLY, so dense users see no change): a closed loop sweeping the top
  // row right, zigzagging down the right edge, back along the bottom (the snk
  // return) up through the left-middle, then returning above the top row.
  // Very narrow cropped grids (< 11 columns) use a full-perimeter loop so the
  // snake stays inside the visible columns.
  const order: { w: number; d: number }[] = [{ w: 0, d: -1 }];
  {
    const snk: Run[] = [
      { x: 0, y: -1, dx: 0, dy: 1, n: 1 },
      { x: 0, y: 0, dx: 1, dy: 0, n: weeks - 1 },
      { x: weeks - 1, y: 0, dx: 0, dy: 1, n: 4 },
      { x: weeks - 1, y: 4, dx: -1, dy: 0, n: 1 },
      { x: weeks - 2, y: 4, dx: 0, dy: 1, n: 3 }, // down, rounding the bottom corner
      { x: weeks - 2, y: 7, dx: 1, dy: 0, n: 2 }, // right, just below the grid
      { x: weeks, y: 7, dx: 0, dy: -1, n: 1 }, // up
      { x: weeks, y: 6, dx: 1, dy: 0, n: 1 }, // right, just outside the grid
      { x: weeks + 1, y: 6, dx: 0, dy: -1, n: 2 }, // up
      { x: weeks + 1, y: 4, dx: -1, dy: 0, n: 1 }, // left
      { x: weeks, y: 4, dx: 0, dy: -1, n: 4 }, // up the right edge
      { x: weeks, y: 0, dx: -1, dy: 0, n: 1 },
      { x: weeks - 1, y: 0, dx: 0, dy: 1, n: 5 },
      { x: weeks - 1, y: 5, dx: 1, dy: 0, n: 1 },
      { x: weeks, y: 5, dx: 0, dy: 1, n: 1 },
      { x: weeks, y: 6, dx: -1, dy: 0, n: weeks - 11 },
      { x: 11, y: 6, dx: 0, dy: -1, n: 3 },
      { x: 11, y: 3, dx: -1, dy: 0, n: 2 },
      { x: 9, y: 3, dx: 0, dy: -1, n: 2 },
      { x: 9, y: 1, dx: -1, dy: 0, n: 2 },
      { x: 7, y: 1, dx: 0, dy: -1, n: 1 },
      { x: 7, y: 0, dx: -1, dy: 0, n: 2 },
      { x: 5, y: 0, dx: 0, dy: -1, n: 1 },
      { x: 5, y: -1, dx: -1, dy: 0, n: 4 },
    ];
    const perimeter: Run[] = [
      { x: 0, y: -1, dx: 0, dy: 1, n: 1 },
      { x: 0, y: 0, dx: 1, dy: 0, n: weeks - 1 },
      { x: weeks - 1, y: 0, dx: 0, dy: 1, n: 4 },
      { x: weeks - 1, y: 4, dx: -1, dy: 0, n: 1 },
      { x: weeks - 2, y: 4, dx: 0, dy: 1, n: 3 },
      { x: weeks - 2, y: 7, dx: 1, dy: 0, n: 2 },
      { x: weeks, y: 7, dx: 0, dy: -1, n: 1 },
      { x: weeks, y: 6, dx: 1, dy: 0, n: 1 },
      { x: weeks + 1, y: 6, dx: 0, dy: -1, n: 2 },
      { x: weeks + 1, y: 4, dx: -1, dy: 0, n: 1 },
      { x: weeks, y: 4, dx: 0, dy: -1, n: 4 },
      { x: weeks, y: 0, dx: -1, dy: 0, n: 1 },
      { x: weeks - 1, y: 0, dx: 0, dy: 1, n: 5 },
      { x: weeks - 1, y: 5, dx: 1, dy: 0, n: 1 },
      { x: weeks, y: 5, dx: 0, dy: 1, n: 1 },
      { x: weeks, y: 6, dx: -1, dy: 0, n: weeks },
      { x: 0, y: 6, dx: 0, dy: -1, n: 6 },
    ];
    const runs = weeks >= 11 ? snk : perimeter;
    for (const r of runs) {
      for (let j = 1; j <= r.n; j += 1) {
        order.push({ w: r.x + r.dx * j, d: r.y + r.dy * j });
      }
    }
  }

  const N = order.length;
  const lap = clamp(speed, 6, 60);
  // The snake must never be longer than the tightest revisit gap on the path.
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

  // first-visit index per grid cell.
  const indexOf = new Map<string, number>();
  for (let i = 0; i < N; i += 1) {
    const key = `${order[i].w}:${order[i].d}`;
    if (!indexOf.has(key)) indexOf.set(key, i);
  }

  // ---- turn cells ----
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
      if (Math.abs(inDir.dw - outDir.dw) > 1e-6 || Math.abs(inDir.dd - outDir.dd) > 1e-6) turns.push(i);
    }
  }

  // ---- growth schedule ----
  const growth: number[] = new Array(N).fill(0);
  const grownOnce = new Set<string>();
  for (let i = 2; i < N; i += 1) {
    const key = `${order[i].w}:${order[i].d}`;
    if (grownOnce.has(key)) continue;
    grownOnce.add(key);
    const cell = visible[order[i].w]?.[order[i].d];
    growth[i] = (cell?.count ?? 0) > 0 ? 2 : 0;
  }
  const lenAt: number[] = new Array(N).fill(baseLen);
  let len = baseLen;
  const maxLen = Math.min(MAX_LEN, minGap);
  for (let i = 2; i < N; i += 1) {
    len = Math.min(maxLen, len + growth[i]);
    lenAt[i] = len;
  }
  const finalLen = lenAt[N - 1];
  const bornAt: number[] = new Array(finalLen).fill(0);
  for (let i = 2, k = baseLen; i < N && k < finalLen; i += 1) {
    while (k < finalLen && lenAt[i] > k) {
      bornAt[k] = i;
      k += 1;
    }
  }

  // ---- shared path rule ----
  const frames = turns.map((t) => {
    const c = order[t];
    return `${((t / N) * 100).toFixed(4)}%{transform:translate(${xOf(c.w)}px,${yOf(c.d)}px)}`;
  });
  const headCell = order[0];
  const snakeRules = `@keyframes snakePath{${frames.join('')}100%{transform:translate(${xOf(headCell.w)}px,${yOf(headCell.d)}px)}}`;

  // ---- eaten-cell keyframes ----
  const levels = LEVEL_COLORS[theme.id];
  const eaten = EATEN_COLORS[theme.id];
  let cellRules = '';
  for (let w = 0; w < weeks; w += 1) {
    for (let d = 0; d < days; d += 1) {
      const cell = visible[w]?.[d];
      const level = cell?.level ?? 0;
      if (level <= 0) continue;
      const idx = indexOf.get(`${w}:${d}`);
      if (idx === undefined) continue;
      const color = levels[level];
      const pct = ((idx / N) * 100).toFixed(4);
      const end = ((idx / N + FADE_PCT / 100) * 100).toFixed(4);
      cellRules +=
        `@keyframes eat${idx}{0%{fill:${color}}` +
        `${pct}%{fill:${color}}${end}%{fill:${eaten}}100%{fill:${eaten}}}`;
    }
  }
  // ---- grow keyframes ----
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
          `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2.5" fill="${color}" ` +
          `style="animation:eat${idx} ${lap}s linear 0s infinite"/>`;
      } else {
        cells += `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2.5" fill="${color}"/>`;
      }
    }
  }

  // ---- snake ----
  const bodyColor = BODY_COLORS[theme.id];
  const headColor = HEAD_COLORS[theme.id];
  const eyeColor = EYE_COLORS[theme.id];
  let snake = '';
  for (let k = finalLen - 1; k >= 1; k -= 1) {
    const delay = -(((N - k) % N) / N) * lap;
    const grow = k >= baseLen ? `, grow${bornAt[k]} ${lap}s linear 0s infinite` : '';
    snake +=
      `<rect x="0" y="0" width="${CELL}" height="${CELL}" rx="2.5" fill="${bodyColor}" ` +
      `style="animation:snakePath ${lap}s linear ${delay.toFixed(3)}s infinite${grow}"/>`;
  }
  snake +=
    `<g style="animation:snakePath ${lap}s linear 0s infinite">` +
    `<rect x="0" y="0" width="${CELL}" height="${CELL}" rx="2.5" fill="${headColor}"/>` +
    `<circle cx="${CELL / 2 - 2.2}" cy="${CELL / 2 - 2.2}" r="1.6" fill="${eyeColor}"/>` +
    `<circle cx="${CELL / 2 + 2.2}" cy="${CELL / 2 - 2.2}" r="1.6" fill="${eyeColor}"/>` +
    `</g>`;

  // ---- footer: "Learn how we count contributions" (left) + "Less … More" legend (right) ----
  const footerLeft = `<text x="${PAD}" y="${footY}" font-size="11" fill="${theme.subtext}">Learn how we count contributions</text>`;
  const legendRight = width - PAD;
  const moreX = legendRight - moreW;
  const sqX = moreX - lblGap - squaresW;
  const lessX = sqX - lblGap - lessW;
  const legendRect = LEVEL_COLORS[theme.id]
    .map(
      (c, lv) =>
        `<rect x="${sqX + lv * (CELL + sqGap)}" y="${footY - 12}" width="${CELL}" height="${CELL}" rx="2.5" fill="${c}"/>`
    )
    .join('');
  const footerRight =
    `<text x="${lessX}" y="${footY}" font-size="11" fill="${theme.subtext}">Less</text>` +
    legendRect +
    `<text x="${moreX}" y="${footY}" font-size="11" fill="${theme.subtext}">More</text>`;

  const content = `
    ${cardFrame(theme, outW, outH)}
    ${style}
    <g transform="scale(${scale})">
    <text x="${ox}" y="${PAD + 22}" font-size="17" font-weight="700" fill="${theme.title}">${escapeXml(username)}'s Contributions</text>
    <text x="${width - PAD}" y="${PAD + 22}" text-anchor="end" font-size="12" fill="${theme.subtext}">Last ${spanDays} days · ${formatNumber(grid.totalContributions)} total</text>
    ${monthLabels.join('')}
    ${weekdayMarkup}
    ${cells}
    ${snake}
    ${footerLeft}
    ${footerRight}
    </g>
  `;

  return svgDocument(outW, outH, content, `${username}'s contribution snake`);
}