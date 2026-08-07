import { NextResponse } from 'next/server';

/**
 * Shared response helper: every endpoint returns image/svg+xml.
 * Success responses are cached for 10 minutes — contributions are re-fetched
 * and re-rendered roughly every 10 minutes instead of caching indefinitely,
 * while still keeping GitHub API usage low. Error/fallback SVGs are NOT
 * cached (no-store) so a transient API failure never pins an "Unable to load
 * stats" card on the CDN/browser.
 */
export const CACHE_CONTROL = 'public, max-age=600, s-maxage=600, stale-while-revalidate';
export const NO_STORE = 'no-store';

export function svgResponse(svg: string, status = 200, cacheControl = CACHE_CONTROL): NextResponse {
  return new NextResponse(svg, {
    status,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
