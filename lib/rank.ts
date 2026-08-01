/**
 * Rank/percentile calculation, conceptually based on how
 * github-readme-stats computes a rank from an aggregated score.
 */

export interface RankResult {
  rank: string;
  /** Top X% (1 = top 1%). */
  percentile: number;
}

const RANKS: { rank: string; max: number }[] = [
  { rank: 'S', max: 1 },
  { rank: 'A+', max: 5 },
  { rank: 'A', max: 10 },
  { rank: 'A-', max: 15 },
  { rank: 'B+', max: 25 },
  { rank: 'B', max: 35 },
  { rank: 'B-', max: 45 },
  { rank: 'C+', max: 55 },
  { rank: 'C', max: 65 },
  { rank: 'C-', max: 75 },
  { rank: 'D+', max: 85 },
  { rank: 'D', max: 95 },
  { rank: 'D-', max: 100 },
];

export function calculateRank(
  commits: number,
  stars: number,
  prs: number,
  issues: number,
  reposContributed: number
): RankResult {
  const IMP = 1.65;
  const GTOT = 1.2;
  const total =
    Math.pow(commits, IMP) +
    Math.pow(stars, IMP) +
    Math.pow(prs, GTOT) +
    Math.pow(issues, GTOT) +
    Math.pow(reposContributed, IMP);

  const percentile = 100 - 100 / (1 + Math.pow(total / 25000, 1.1));

  for (const r of RANKS) {
    if (percentile <= r.max) {
      return { rank: r.rank, percentile: Math.max(1, Math.round(percentile)) };
    }
  }
  return { rank: 'D-', percentile: 100 };
}

export const RANK_COLORS: Record<string, string> = {
  S: '#ff6b6b',
  'A+': '#ffa94d',
  A: '#ffd43b',
  'A-': '#94d82d',
  'B+': '#51cf66',
  B: '#38d9a9',
  'B-': '#22b8cf',
  'C+': '#339af0',
  C: '#748ffc',
  'C-': '#9775fa',
  'D+': '#b197fc',
  D: '#d0bfff',
  'D-': '#e599f7',
};
