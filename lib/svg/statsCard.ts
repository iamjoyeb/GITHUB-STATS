/** SVG renderer for /api/stats — github-readme-stats style card. */

import type { UserStats } from '@/lib/github/stats';
import { escapeXml, formatCompact } from '@/lib/utils';
import { calculateRank, RANK_COLORS } from '@/lib/rank';
import type { Theme } from './themes';
import type { IconName } from './icons';
import { renderIcon } from './icons';
import { cardFrame, svgDocument } from './card';

export interface StatsCardOptions {
  username: string;
  theme: Theme;
  stats: UserStats;
  hide: string[];
}

const WIDTH = 470;
const PAD_X = 24;
const ROW_H = 34;

interface Row {
  icon: IconName;
  label: string;
  value: string;
}

export function renderStatsCard(opts: StatsCardOptions): string {
  const { username, theme, stats } = opts;
  const hide = new Set(opts.hide.map((h) => h.toLowerCase()));

  const rows: Row[] = [];
  if (!hide.has('stars')) rows.push({ icon: 'star', label: 'Total Stars', value: formatCompact(stats.totalStars) });
  if (!hide.has('commits')) rows.push({ icon: 'commit', label: 'Total Commits', value: formatCompact(stats.totalCommits) });
  if (!hide.has('prs')) rows.push({ icon: 'pr', label: 'Total Pull Requests', value: formatCompact(stats.totalPRs) });
  if (!hide.has('issues')) rows.push({ icon: 'issue', label: 'Total Issues', value: formatCompact(stats.totalIssues) });
  if (!hide.has('contributed') && !hide.has('repos-contributed')) {
    rows.push({ icon: 'repo', label: 'Repos Contributed To', value: formatCompact(stats.totalReposContributed) });
  }

  const showRank = !hide.has('rank');
  const rank = showRank
    ? calculateRank(stats.totalCommits, stats.totalStars, stats.totalPRs, stats.totalIssues, stats.totalReposContributed)
    : null;

  const displayName = username.length > 22 ? `${username.slice(0, 22)}…` : username;
  const headerY = 48;
  const firstRowY = 92;

  const contentRows = rows.length > 0
    ? rows
        .map((row, i) => {
          const rowY = firstRowY + i * ROW_H;
          const value = row.value
            ? `<text x="${WIDTH - PAD_X}" y="12" text-anchor="end" font-size="15" font-weight="600" fill="${theme.text}">${row.value}</text>`
            : '';
          return (
            `<g transform="translate(0 ${rowY})">` +
            `<g transform="translate(${PAD_X} -15)">${renderIcon(row.icon, theme.icon, 18, theme.card)}</g>` +
            `<text x="${PAD_X + 30}" y="0" font-size="15" fill="${theme.text}">${escapeXml(row.label)}</text>` +
            value +
            `</g>`
          );
        })
        .join('')
    : `<text x="${WIDTH / 2}" y="${firstRowY + 10}" text-anchor="middle" font-size="14" fill="${theme.subtext}">Nothing to show — every stat is hidden.</text>`;

  const height = firstRowY + rows.length * ROW_H + 28;

  let header = `<text x="${PAD_X}" y="${headerY}" font-size="22" font-weight="700" fill="${theme.title}">${escapeXml(displayName)}'s GitHub Stats</text>`;
  if (rank) {
    header += `<text x="${WIDTH - PAD_X}" y="${headerY + 2}" text-anchor="end" font-size="20" font-weight="700" fill="${RANK_COLORS[rank.rank] ?? theme.accent}">${rank.rank}</text>`;
    header += `<text x="${WIDTH - PAD_X}" y="${headerY + 20}" text-anchor="end" font-size="11" fill="${theme.subtext}">Top ${rank.percentile}%</text>`;
  }

  const content = `
    ${cardFrame(theme, WIDTH, height)}
    ${header}
    ${contentRows}
  `;

  return svgDocument(WIDTH, height, content, `${username}'s GitHub stats`);
}
