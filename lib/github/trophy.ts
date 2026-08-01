/**
 * Data fetching + tier logic for /api/trophy.
 * Tier thresholds replicate ryo-ma/github-profile-trophy conceptually
 * (Bronze < 600, Silver < 2000, Gold < 8000, Platinum < 400000, Secret above),
 * but everything is computed server-side per request.
 */

import { fetchUserOverview, fetchYearlyContributions } from './stats';

export type TrophyId = 'commits' | 'prs' | 'issues' | 'stars' | 'repos' | 'followers';

export interface TrophyMetric {
  id: TrophyId;
  label: string;
  value: number;
}

export type TrophyRank = 'SECRET' | 'PLATINUM' | 'GOLD' | 'SILVER' | 'BRONZE';

export const TROPHY_RANKS: { rank: TrophyRank; min: number }[] = [
  { rank: 'SECRET', min: 400_000 },
  { rank: 'PLATINUM', min: 8_000 },
  { rank: 'GOLD', min: 2_000 },
  { rank: 'SILVER', min: 600 },
  { rank: 'BRONZE', min: 0 },
];

export const TROPHY_RANK_COLORS: Record<TrophyRank, string> = {
  BRONZE: '#cd7f32',
  SILVER: '#c9d1d9',
  GOLD: '#ffd700',
  PLATINUM: '#e5e4e2',
  SECRET: '#a371f7',
};

export function trophyRankFor(value: number): TrophyRank {
  for (const t of TROPHY_RANKS) {
    if (value >= t.min) return t.rank;
  }
  return 'BRONZE';
}

export async function fetchTrophyMetrics(username: string): Promise<TrophyMetric[]> {
  const overview = await fetchUserOverview(username);
  const fromYear = new Date(overview.createdAt).getUTCFullYear();
  const toYear = new Date().getUTCFullYear();
  const years = await fetchYearlyContributions(username, fromYear, toYear);
  const totalCommits = years.reduce((sum, y) => sum + y.commits, 0);

  return [
    { id: 'commits', label: 'Commits', value: totalCommits },
    { id: 'prs', label: 'Pull Requests', value: overview.totalPRs },
    { id: 'issues', label: 'Issues', value: overview.totalIssues },
    { id: 'stars', label: 'Stars', value: overview.totalStars },
    { id: 'repos', label: 'Repositories', value: overview.publicRepos },
    { id: 'followers', label: 'Followers', value: overview.followers },
  ];
}
