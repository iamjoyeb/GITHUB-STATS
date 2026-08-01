/**
 * Data fetching for /api/top-langs.
 * Lists the user's owned repos via REST (/users/{u}/repos), then fetches
 * per-repo language byte counts (/repos/{owner}/{repo}/languages) with a
 * bounded concurrency, and aggregates into percentages.
 */

import { restGet, restPaginate, mapWithConcurrency } from './client';

export interface LanguageStat {
  name: string;
  bytes: number;
  percent: number;
}

const MAX_REPOS = 150; // cap API calls; the 30-min CDN cache keeps this cheap per user

export async function fetchTopLanguages(username: string): Promise<LanguageStat[]> {
  const repos = await restPaginate<{ full_name: string; fork: boolean }>(
    `/users/${encodeURIComponent(username)}/repos`,
    { type: 'owner', sort: 'updated' },
    MAX_REPOS
  );

  const owned = repos.filter((r) => !r.fork);

  const perRepo = await mapWithConcurrency(owned, 8, async (repo) => {
    try {
      return await restGet<Record<string, number>>(`/repos/${repo.full_name}/languages`);
    } catch {
      return {} as Record<string, number>;
    }
  });

  const totals = new Map<string, number>();
  for (const langs of perRepo) {
    for (const [name, bytes] of Object.entries(langs)) {
      totals.set(name, (totals.get(name) ?? 0) + bytes);
    }
  }

  const list = [...totals.entries()]
    .map(([name, bytes]) => ({ name, bytes, percent: 0 }))
    .sort((a, b) => b.bytes - a.bytes);

  const grandTotal = list.reduce((sum, l) => sum + l.bytes, 0);
  return list.map((l) => ({
    ...l,
    percent: grandTotal > 0 ? (l.bytes / grandTotal) * 100 : 0,
  }));
}
