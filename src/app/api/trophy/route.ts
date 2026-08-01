import { NextRequest } from 'next/server';
import { fetchTrophyMetrics } from '@/lib/github/trophy';
import { renderTrophyCard } from '@/lib/svg/trophyCard';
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

  const columns = clamp(parseInt(search.get('column') ?? '6', 10) || 6, 1, 12);

  try {
    const metrics = await cached(`trophy:${username}`, CACHE_TTL, () => fetchTrophyMetrics(username));
    return svgResponse(renderTrophyCard({ username, theme, metrics, columns }));
  } catch (error) {
    console.error(`[api/trophy] failed for ${username}:`, error);
    return svgResponse(renderErrorCard(theme), 200, NO_STORE);
  }
}
