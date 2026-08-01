import { NextRequest } from 'next/server';
import { fetchActivityStats } from '@/lib/github/activity';
import { renderActivityGraphCard } from '@/lib/svg/activityGraphCard';
import { renderErrorCard } from '@/lib/svg/errorCard';
import { resolveTheme } from '@/lib/svg/themes';
import { NO_STORE, svgResponse } from '@/lib/response';
import { cached, CACHE_TTL } from '@/lib/cache';
import { clamp } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const search = request.nextUrl.searchParams;
  const username = search.get('username')?.trim();
  const theme = resolveTheme(search.get('theme'));

  if (!username) {
    return svgResponse(renderErrorCard(theme, 'Missing required parameter: username'), 200, NO_STORE);
  }

  const days = clamp(parseInt(search.get('days') ?? '31', 10) || 31, 7, 365);

  try {
    const activity = await cached(
      `activity:${username}:${days}`,
      CACHE_TTL,
      () => fetchActivityStats(username, days)
    );
    return svgResponse(
      renderActivityGraphCard({ username, theme, days: activity.days, total: activity.total })
    );
  } catch (error) {
    console.error(`[api/activity-graph] failed for ${username}:`, error);
    return svgResponse(renderErrorCard(theme), 200, NO_STORE);
  }
}
