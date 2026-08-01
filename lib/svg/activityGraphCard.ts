/** SVG renderer for /api/activity-graph — area chart of daily contributions. */

import type { DayCount } from '@/lib/github/streak';
import { escapeXml, formatDateShort, formatMonthShort, formatNumber } from '@/lib/utils';
import type { Theme } from './themes';
import { cardFrame, svgDocument } from './card';

export interface ActivityGraphCardOptions {
  username: string;
  theme: Theme;
  days: DayCount[];
  total: number;
}

const WIDTH = 760;
const PAD_X = 32;
const PAD_TOP = 80;
const PAD_BOTTOM = 38;
const PLOT_H = 180;

export function renderActivityGraphCard(opts: ActivityGraphCardOptions): string {
  const { username, theme, days, total } = opts;
  const n = days.length;
  const plotW = WIDTH - PAD_X * 2;
  const height = PAD_TOP + PLOT_H + PAD_BOTTOM;

  const values = days.map((d) => d.count);
  const max = Math.max(...values, 1);
  const x = (i: number) => PAD_X + (plotW * i) / (n - 1 || 1);
  const y = (v: number) => PAD_TOP + PLOT_H - (v / max) * PLOT_H;

  const points = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');

  const linePath = `M ${points}`;
  const areaPath = `M ${x(0).toFixed(1)} ${PAD_TOP + PLOT_H} L ${points} L ${x(n - 1).toFixed(1)} ${PAD_TOP + PLOT_H} Z`;

  // horizontal gridlines at 0 / 25 / 50 / 75 / 100% of the max
  const gridlines = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => {
      const gy = PAD_TOP + PLOT_H - f * PLOT_H;
      return `<line x1="${PAD_X}" y1="${gy.toFixed(1)}" x2="${WIDTH - PAD_X}" y2="${gy.toFixed(1)}" stroke="${theme.border}" stroke-width="1" opacity="0.45"/>`;
    })
    .join('');

  // sparse x-axis labels
  const labelCount = Math.min(6, n);
  const labels: string[] = [];
  for (let k = 0; k < labelCount; k += 1) {
    const idx = Math.round((k * (n - 1)) / (labelCount - 1 || 1));
    const iso = days[idx]?.date ?? '';
    const text = n <= 92 ? formatDateShort(iso) : formatMonthShort(iso);
    labels.push(
      `<text x="${x(idx).toFixed(1)}" y="${PAD_TOP + PLOT_H + 18}" text-anchor="middle" font-size="11" fill="${theme.subtext}">${escapeXml(text)}</text>`
    );
  }

  const content = `
    ${cardFrame(theme, WIDTH, height)}
    <defs>
      <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${theme.accent}" stop-opacity="0.35"/>
        <stop offset="100%" stop-color="${theme.accent}" stop-opacity="0.02"/>
      </linearGradient>
    </defs>
    <text x="${PAD_X}" y="40" font-size="20" font-weight="700" fill="${theme.title}">${escapeXml(username)}'s Contributions</text>
    <text x="${WIDTH - PAD_X}" y="40" text-anchor="end" font-size="13" fill="${theme.subtext}">Last ${n} days · ${formatNumber(total)} total</text>

    ${gridlines}
    <path d="${areaPath}" fill="url(#areaGrad)"/>
    <path d="${linePath}" fill="none" stroke="${theme.accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    ${labels.join('')}
  `;

  return svgDocument(WIDTH, height, content, `${username}'s contribution activity`);
}
