import { NextRequest } from 'next/server';
import { computeStreakStats, fetchContributionDays } from '@/lib/github/streak';
import { renderStreakCard } from '@/lib/svg/streakCard';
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

  try {
    const streak = await cached(`streak:${username}:${theme.id}`, CACHE_TTL, async () => {
      const days = await fetchContributionDays(username);
      return computeStreakStats(days);
    });
    return svgResponse(renderStreakCard({ username, theme, streak }));
  } catch (error) {
    console.error(`[api/streak] failed for ${username}:`, error);
    return svgResponse(renderErrorCard(theme), 200, NO_STORE);
  }
}
