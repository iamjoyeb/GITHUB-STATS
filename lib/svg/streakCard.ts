/** SVG renderer for /api/streak — streak-stats style card. */

import type { StreakStats } from '@/lib/github/streak';
import { escapeXml, formatNumber } from '@/lib/utils';
import type { Theme } from './themes';
import { renderIcon } from './icons';
import { cardFrame, svgDocument } from './card';

export interface StreakCardOptions {
  username: string;
  theme: Theme;
  streak: StreakStats;
}

const WIDTH = 440;

export function renderStreakCard(opts: StreakCardOptions): string {
  const { username, theme, streak } = opts;
  const height = 234;
  const centerX = WIDTH / 2;

  const headerY = 40;
  const curY = 130; // center of the "current streak" block
  const dividerY = 160;
  const colY = 186;

  const flame = renderIcon('flame', theme.accent, 26, theme.card);

  const content = `
    ${cardFrame(theme, WIDTH, height)}
    <g transform="translate(${centerX - 108} ${headerY - 15})">${renderIcon('flame', theme.accent, 20, theme.card)}</g>
    <text x="${centerX - 84}" y="${headerY}" font-size="20" font-weight="700" fill="${theme.title}">${escapeXml(username)}'s Streak</text>

    <g transform="translate(${centerX} ${curY})" text-anchor="middle">
      <g transform="translate(-13 -58)">${flame}</g>
      <text x="0" y="-8" font-size="30" font-weight="800" fill="${theme.text}">${streak.currentStreak} days</text>
      <text x="0" y="16" font-size="13" fill="${theme.subtext}">Current Streak</text>
    </g>

    <line x1="24" y1="${dividerY}" x2="${WIDTH - 24}" y2="${dividerY}" stroke="${theme.border}" stroke-width="1" stroke-dasharray="4 4"/>

    <g text-anchor="middle">
      <text x="${WIDTH * 0.28}" y="${colY}" font-size="19" font-weight="700" fill="${theme.text}">${formatNumber(streak.longestStreak)} days</text>
      <text x="${WIDTH * 0.28}" y="${colY + 18}" font-size="12" fill="${theme.subtext}">Longest Streak</text>
      <text x="${WIDTH * 0.72}" y="${colY}" font-size="19" font-weight="700" fill="${theme.text}">${formatNumber(streak.totalContributions)}</text>
      <text x="${WIDTH * 0.72}" y="${colY + 18}" font-size="12" fill="${theme.subtext}">Total Contributions</text>
    </g>
  `;

  return svgDocument(WIDTH, height, content, `${username}'s streak stats`);
}
