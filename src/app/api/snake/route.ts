import { NextRequest } from 'next/server';
import { fetchSnakeGrid } from '@/lib/github/snake';
import { renderSnakeCard } from '@/lib/svg/snakeCard';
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

  // seconds per full lap of the snake
  const speed = clamp(parseInt(search.get('speed') ?? '15', 10) || 15, 6, 60);
  // how much to scale the whole card down/up (default 1 = natural size)
  const scale = clamp(parseFloat(search.get('scale') ?? '') || 1, 0.3, 1.5);

  try {
    const grid = await cached(`snake:${username}`, CACHE_TTL, () => fetchSnakeGrid(username));
    return svgResponse(renderSnakeCard({ username, theme, grid, speed, scale }));
  } catch (error) {
    console.error(`[api/snake] failed for ${username}:`, error);
    return svgResponse(renderErrorCard(theme), 200, NO_STORE);
  }
}
