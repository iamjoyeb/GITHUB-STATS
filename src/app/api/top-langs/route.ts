import { NextRequest } from 'next/server';
import { fetchTopLanguages } from '@/lib/github/languages';
import { renderTopLangsCard } from '@/lib/svg/topLangsCard';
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

  const langsCount = clamp(parseInt(search.get('langs_count') ?? '6', 10) || 6, 1, 12);
  const hide = (search.get('hide') ?? '').split(',').map((s) => s.trim()).filter(Boolean);

  try {
    const langs = await cached(`top-langs:${username}`, CACHE_TTL, () => fetchTopLanguages(username));
    return svgResponse(renderTopLangsCard({ username, theme, langs, count: langsCount, hide }));
  } catch (error) {
    console.error(`[api/top-langs] failed for ${username}:`, error);
    return svgResponse(renderErrorCard(theme), 200, NO_STORE);
  }
}
