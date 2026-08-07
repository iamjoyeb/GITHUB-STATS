/**
 * SVG renderer for /api/snake — an animated contribution-grid snake.
 *
 * Pure CSS keyframes (no SMIL). The head follows a FULL-COVERAGE path through
 * the contribution grid: every cell of the full-year (52-53 weeks x 7 rows) is
 * visited exactly once per lap, so every contribution cell gets eaten, but the
 * path is NOT a fixed, mechanical sweep. It is a RANDOMIZED Hamiltonian path
 * over the grid (seeded from the username + today's UTC date, so it is stable
 * within a day and different every day). The head drops in above the top-RIGHT
 * (NEWEST) week, winds through every cell exactly once, exits off the top of
 * the grid, and returns along row -1 to the start, closing the loop seamlessly.
 * Because the path visits every cell, every contribution cell flips to the
 * "eaten" color exactly when the head reaches it at a uniform, relaxed pace.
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
 * body blocks, parked above the top-RIGHT corner (row -1, trailing off to the
 * left, with zero extra CSS) and grows by exactly 2 segments for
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

type Cell = { w: number; d: number };

/** How many fresh randomized searches to try before falling back to the sweep. */
const MAX_PATH_ATTEMPTS = 50;
/** Max DFS steps (backtracking iterations) per search attempt. */
const PATH_STEP_BUDGET = 20_000;

/** FNV-1a string hash -> a 32-bit seed for the PRNG. */
function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 — a tiny deterministic PRNG (no new dependency). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Randomized Hamiltonian path over the grid (weeks x days cells), built by
 * backtracking DFS. It starts at (startW, 0) and visits every cell exactly
 * once; the ENDPOINT is left arbitrary here — the caller checks whether it sits
 * on a border it can route back off the grid and re-runs if not (see below).
 * Neighbors are tried in Warnsdorff order (fewest onward options first) with
 * the seeded PRNG only breaking ties, and we backtrack on dead ends. This keeps
 * a search to a few hundred steps on a real rectangle (a naive no-heuristic
 * DFS would balloon), so a handful of retries costs a few milliseconds.
 * `stepBudget` hard-caps each attempt so a render can never stall; returns null
 * if an attempt exceeds the budget.
 */
function findHamiltonianPath(
  weeks: number,
  days: number,
  startW: number,
  rand: () => number,
  stepBudget: number
): Cell[] | null {
  const total = weeks * days;
  const idx = (w: number, d: number) => w * days + d;
  const visited = new Uint8Array(total);
  const path: Cell[] = [{ w: startW, d: 0 }];
  visited[idx(startW, 0)] = 1;
  let steps = 0;
  const dirs: [number, number][] = [
    [0, -1], // north
    [0, 1], // south
    [-1, 0], // west
    [1, 0], // east
  ];

  const dfs = (): boolean => {
    if (++steps > stepBudget) return false;
    const cur = path[path.length - 1];
    const len = path.length;
    if (len === total) {
      // complete — a full-coverage path; endpoint validity is the caller's job
      return true;
    }
    // unvisited neighbors in randomized order
    const moves = [0, 1, 2, 3];
    for (let i = moves.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      const t = moves[i];
      moves[i] = moves[j];
      moves[j] = t;
    }
    const cands: Cell[] = [];
    for (const m of moves) {
      const [dx, dy] = dirs[m];
      const nw = cur.w + dx;
      const nd = cur.d + dy;
      if (nw >= 0 && nw < weeks && nd >= 0 && nd < days && !visited[idx(nw, nd)]) {
        cands.push({ w: nw, d: nd });
      }
    }
    const degree = (c: Cell): number => {
      let n = 0;
      if (c.w > 0 && !visited[idx(c.w - 1, c.d)]) n += 1;
      if (c.w < weeks - 1 && !visited[idx(c.w + 1, c.d)]) n += 1;
      if (c.d > 0 && !visited[idx(c.w, c.d - 1)]) n += 1;
      if (c.d < days - 1 && !visited[idx(c.w, c.d + 1)]) n += 1;
      return n;
    };
    // Warnsdorff: prefer neighbors with the fewest onward options (stable sort
    // keeps the earlier randomized tie order).
    cands.sort((a, b) => degree(a) - degree(b));
    for (const c of cands) {
      visited[idx(c.w, c.d)] = 1;
      path.push(c);
      if (dfs()) return true;
      path.pop();
      visited[idx(c.w, c.d)] = 0;
    }
    return false;
  };

  return dfs() ? path : null;
}

/**
 * Deterministic boustrophedon (lawnmower) sweep — the FALLBACK path used only
 * when the randomized Hamiltonian search fails to finish in time (rare/never
 * on a real rectangle). Starts at the top-right (newest) week, sweeps column
 * by column leftwards, and returns to the start along off-grid row -1.
 */
function boustrophedonFallback(weeks: number, days: number): Cell[] {
  const startW = weeks - 1;
  const lastD = days - 1;
  const order: Cell[] = [{ w: startW, d: -1 }];
  const runs: Run[] = [{ x: startW, y: -1, dx: 0, dy: 1, n: 1 }]; // drop in top-RIGHT
  for (let i = 0; i < weeks; i += 1) {
    const c = startW - i;
    const down = i % 2 === 0;
    runs.push({ x: c, y: down ? 0 : lastD, dx: 0, dy: down ? 1 : -1, n: lastD });
    if (i < weeks - 1) runs.push({ x: c, y: down ? lastD : 0, dx: -1, dy: 0, n: 1 });
  }
  if (weeks % 2 === 0) {
    runs.push({ x: 0, y: 0, dx: 0, dy: -1, n: 1 }); // up to (0,-1)
    runs.push({ x: 0, y: -1, dx: 1, dy: 0, n: weeks - 2 }); // right to (weeks-2,-1)
  } else {
    runs.push({ x: 0, y: lastD, dx: -1, dy: 0, n: 1 }); // out to (-1,lastD)
    runs.push({ x: -1, y: lastD, dx: 0, dy: -1, n: days }); // climb to (-1,-1)
    runs.push({ x: -1, y: -1, dx: 1, dy: 0, n: weeks - 1 }); // right to (weeks-2,-1)
  }
  for (const r of runs) {
    for (let j = 1; j <= r.n; j += 1) {
      order.push({ w: r.x + r.dx * j, d: r.y + r.dy * j });
    }
  }
  return order;
}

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

  // ---- visit order: FULL-COVERAGE, randomized Hamiltonian path (starts top-right) ----
  // A lawnmower sweep is deterministic and looks the same every time the card
  // renders. Here we generate a randomized Hamiltonian path over the grid graph
  // (weeks x days orthogonally-adjacent cells) with randomized backtracking DFS
  // — so the snake winds through the year looking organic while STILL visiting
  // every single cell exactly once per lap (that's what makes every contribution
  // cell get eaten). The randomness is seeded from `username` + today's UTC
  // date, so the path is stable within a day / cache window but different daily.
  //
  // The head always starts at the RIGHTMOST (NEWEST) week, ends the grid sweep
  // on a border it can route back off (top row, or the left/right edge columns),
  // then climbs along off-grid row -1 / the edges and returns to the start, so
  // the loop is a closed seamless slide (order[0] = (weeks-1,-1) is reached at
  // exactly 100%; no teleport, no hold). If the search can't find a usable end
  // within the budget we fall back to the deterministic boustrophedon sweep.
  const startW = weeks - 1; // the rightmost (newest) column
  const totalCells = weeks * days;
  const exitParity = totalCells % 2 === 0 ? 1 - (startW % 2) : startW % 2;
  // A Hamiltonian path's endpoints have forced checkerboard colors (equal when
  // the cell count is odd, opposite when even). To close the loop we need the
  // last grid cell on a border we can escape over without crossing another
  // cell: the top row (leave up), or the left/right edge columns (leave out),
  // AND with the color `exitParity`. We roll the fast (unconstrained) DFS and
  // re-roll until it lands on such a cell — a few rolls are a few milliseconds.
  const onRoutableBorder = (w: number, d: number) => d === 0 || w === 0 || w === startW;
  const rand = mulberry32(hashString(`${username}:${new Date().toISOString().slice(0, 10)}`));
  let order: Cell[] | null = null;
  for (let attempt = 0; attempt < MAX_PATH_ATTEMPTS && order === null; attempt += 1) {
    const gridPath = findHamiltonianPath(weeks, days, startW, rand, PATH_STEP_BUDGET);
    if (!gridPath) continue;
    const { w: exitW, d: exitD } = gridPath[gridPath.length - 1];
    if ((exitW + exitD) % 2 !== exitParity || !onRoutableBorder(exitW, exitD)) continue;
    order = [{ w: startW, d: -1 }];
    for (const c of gridPath) order.push(c);
    if (exitD === 0) {
      // top edge: climb out, then run right along row -1 to (startW-1,-1)
      order.push({ w: exitW, d: -1 });
      for (let w = exitW + 1; w <= startW - 1; w += 1) order.push({ w, d: -1 });
    } else if (exitW === 0) {
      // left edge: step out to column -1, climb it, then run right on row -1
      order.push({ w: -1, d: exitD });
      for (let d = exitD - 1; d >= -1; d -= 1) order.push({ w: -1, d });
      for (let w = 0; w <= startW - 1; w += 1) order.push({ w, d: -1 });
    } else {
      // right edge: step out to column startW+1, climb it to row -1 (one step
      // short of order[0] = (startW,-1), reached at 100%)
      order.push({ w: startW + 1, d: exitD });
      for (let d = exitD - 1; d >= -1; d -= 1) order.push({ w: startW + 1, d });
    }
  }
  if (order === null) order = boustrophedonFallback(weeks, days);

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