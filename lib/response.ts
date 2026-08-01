import { NextResponse } from 'next/server';

/** Shared response helper: every endpoint returns image/svg+xml + the 30-min cache policy. */
export function svgResponse(svg: string, status = 200): NextResponse {
  return new NextResponse(svg, {
    status,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=1800, s-maxage=1800, stale-while-revalidate',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
