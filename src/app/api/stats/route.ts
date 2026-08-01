import { NextRequest } from 'next/server';
import { fetchUserStats } from '@/lib/github/stats';
import { renderStatsCard } from '@/lib/svg/statsCard';
import { renderErrorCard } from '@/lib/svg/errorCard';
import { resolveTheme } from '@/lib/svg/themes';
import { NO_STORE, svgResponse } from '@/lib/response';
import { cached, CACHE_TTL } from '@/lib/cache';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const search = request.nextUrl.searchParams;
  const username = search.get('username')?.trim();
  const theme = resolveTheme(search.get('theme'));

  if (!username) {
    return svgResponse(renderErrorCard(theme, 'Missing required parameter: username'), 200, NO_STORE);
  }

  const hide = (search.get('hide') ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  try {
    const stats = await cached(
      `stats:${username}:${theme.id}:${[...hide].sort().join(',')}`,
      CACHE_TTL,
      () => fetchUserStats(username)
    );
    return svgResponse(renderStatsCard({ username, theme, stats, hide }));
  } catch (error) {
    console.error(`[api/stats] failed for ${username}:`, error);
    return svgResponse(renderErrorCard(theme), 200, NO_STORE);
  }
}
