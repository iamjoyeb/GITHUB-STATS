/**
 * SVG renderer for /api/snake — an animated contribution-grid snake.
 *
 * Pure CSS keyframes (no SMIL). The head performs a FULL-COVERAGE serpentine
 * (boustrophedon / "lawnmower") sweep of the contribution grid, starting at
 * the LEFTMOST (OLDEST) week: it drops in above the top-left, sweeps DOWN
 * column 0, steps right, sweeps UP column 1, steps right, sweeps DOWN
 * column 2, and so on — alternating direction per column — until every cell
 * has been visited at the right edge, then returns above the grid to the
 * start cell on the LEFT, looping seamlessly. Because the path visits every
 * cell, every contribution cell flips to the "eaten" color exactly when the
 * head reaches it at a uniform, relaxed one-cell-per-step pace.
 *
 * STATIC LAYOUT: the grid under the snake mirrors GitHub's native profile
 * contribution calendar — roughly square ~11px cells with ~3px gaps, a row of
 * month labels across the top (one per month, at the first week of that
 * month), "Mon / Wed / Fri" on the left gutter aligned to rows 1/3/5, and a
 * footer with "Learn how we count contributions" on the left and a
 * "Less … More" legend on the right.
 *
 * FULL-YEAR: the grid is always the full 52-53 week contribution window
 * (empty leading months included, matching GitHub's native calendar), and the
 * sweep covers every one of those weeks, so the whole year gets eaten.
 *
 * GROWTH: each lap the snake starts with exactly 4 base segments (head + 3
 * body blocks, parked at (0..3,-1) above the top-left corner (trailing to the
 * right, with zero extra CSS) and grows by exactly 2 segments for
 * every contributing cell the head passes (empty cells add nothing), capped at
 * MAX_LEN total segments (16). Each grown segment is hidden (opacity 0) until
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
/** Baseline snake pace (path steps per second). The old loop path over a full
 * 52-53 week grid was ~260 steps and the default speed=15s lap, i.e. ~17.3
 * cells/s. The full-coverage sweep is deliberately kept SLOW (~10.8 cells/s)
 * so it reads as a relaxed crawl rather than fast-forward. The lap is derived
 * from N against this constant, so the same cells/sec holds for any grid size;
 * the `speed` query param stays a multiplier on that base pace. */
const REFERENCE_STEPS_PER_SEC = 260 / 24;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = [
  { d: 1, label: 'Mon' },
  { d: 3, label: 'Wed' },
  { d: 5, label: 'Fri' },
];

/** Starting snake length at the top of each lap (head + 3 tail blocks). */
const BASE_LEN = 4;
/**
 * Maximum total snake length (head + body). The snake grows by 2 segments per
 * contributing cell the head passes, capped here so it never grows into a
 * full-grid-length monster — 16 reads as a compact, readable snake. The
 * full-coverage sweep below never revisits a cell (minGap == N), so the cap is
 * always 16; the renderer still re-derives it defensively from the path.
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
  // width are derived from the full 52-53 week grid.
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

  // ---- visit order: the snake's path, FULL-COVERAGE serpentine sweep (LEFT-to-RIGHT) ----
  // The classic Platane/snk loop traced only a decorative top-row / right-edge
  // zigzag / bottom-row / middle-detour path, so most interior cells (Mon-Fri
  // across most columns) were never on it and kept their static color forever.
  // This build replaces it with a boustrophedon (lawnmower) sweep that visits
  // EVERY cell, starting at the LEFT edge (the OLDEST week): drop in above the
  // top-left (row -1), sweep DOWN column 0, step right, sweep UP column 1,
  // step right, sweep DOWN column 2, … alternating direction, all the way to
  // the NEWEST (rightmost) week, then return to the start above the grid along
  // off-grid row -1, so the loop closes with a seamless slide: the head only
  // comes back to the LEFT side at exactly 100% of the lap (order[0] = (0,-1),
  // no hold) — it starts on the left and stops on the left after one full
  // round. Works for any grid width down to a single column.
  const order: { w: number; d: number }[] = [{ w: 0, d: -1 }];
  {
    const runs: Run[] = [
      { x: 0, y: -1, dx: 0, dy: 1, n: 1 }, // drop in above the leftmost (oldest) column
    ];
    for (let c = 0; c < weeks; c += 1) {
      const down = c % 2 === 0; // even columns sweep down, odd columns sweep up
      runs.push({ x: c, y: down ? 0 : 6, dx: 0, dy: down ? 1 : -1, n: 6 }); // sweep the column
      if (c < weeks - 1) {
        runs.push({ x: c, y: down ? 6 : 0, dx: 1, dy: 0, n: 1 }); // step right
      }
    }
    // return to the start (top-left) across off-grid row -1: climb out past the
    // right edge of the grid, then head left along row -1 to (1,-1) — one step
    // short of the start cell (0,-1), reached at exactly 100% (no hold).
    if (weeks % 2 === 0) {
      // sweep ended at (weeks-1,0) (last column swept up)
      runs.push({ x: weeks - 1, y: 0, dx: 1, dy: 0, n: 1 }); // to (weeks,0)
      runs.push({ x: weeks, y: 0, dx: 0, dy: -1, n: 1 }); // up to (weeks,-1)
    } else {
      // sweep ended at (weeks-1,6) (last column swept down)
      runs.push({ x: weeks - 1, y: 6, dx: 1, dy: 0, n: 1 }); // to (weeks,6)
      runs.push({ x: weeks, y: 6, dx: 0, dy: -1, n: 7 }); // climb to (weeks,-1)
    }
    runs.push({ x: weeks, y: -1, dx: -1, dy: 0, n: weeks - 1 }); // left on row -1 to (1,-1)
    for (const r of runs) {
      for (let j = 1; j <= r.n; j += 1) {
        order.push({ w: r.x + r.dx * j, d: r.y + r.dy * j });
      }
    }
  }

  const N = order.length;
  // Keep a ~constant cells/sec pace regardless of grid size: instead of a
  // fixed lap duration, derive the lap from the path length N against our
  // steps/sec baseline (`speed` multiplies that base pace, same as before).
  // All timings below are normalized by N. Cap raised to 90s because a full
  // coverage sweep legitimately takes longer than the old short loop.
  const lap = clamp(Math.round((N / REFERENCE_STEPS_PER_SEC) * (speed / 15)), 6, 90);
  // Defensive cap: the snake must never be longer than the tightest revisit
  // gap on the path or it would ride its own tail. The full-coverage sweep
  // never revisits a cell, so minGap == N and maxLen stays at MAX_LEN.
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