/**
 * GitHub API client: GraphQL + REST, with auth, rate-limit logging and
 * a small concurrency helper. No SVG logic lives here.
 */

const GRAPHQL_URL = 'https://api.github.com/graphql';
const REST_URL = 'https://api.github.com';
const USER_AGENT = 'github-stats-svg';

export class GitHubError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
  }
}

export function getToken(): string {
  const token = process.env.GITHUB_TOKEN;
  if (!token || token.trim() === '') {
    throw new GitHubError('GITHUB_TOKEN environment variable is not set', 500);
  }
  return token;
}

/** Log remaining rate limit from response headers (for debugging). */
export function logRateLimit(headers: Headers, label: string): void {
  const remaining = headers.get('x-ratelimit-remaining');
  const limit = headers.get('x-ratelimit-limit');
  const reset = headers.get('x-ratelimit-reset');
  if (remaining === null) return;
  const resetAt = reset ? new Date(Number(reset) * 1000).toISOString() : '?';
  const msg = `[github] ${label} rate limit: ${remaining}/${limit ?? '?'} resetsAt=${resetAt}`;
  if (Number(remaining) === 0) console.warn(msg);
  else console.log(msg);
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    Authorization: `Bearer ${getToken()}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': USER_AGENT,
    ...extra,
  };
}

/* ------------------------------- GraphQL ------------------------------- */

export async function graphql<T>(
  query: string,
  variables: Record<string, unknown> = {}
): Promise<T> {
  const res = await fetch(GRAPHQL_URL, {
    method: 'POST',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getToken()}`,
      'User-Agent': USER_AGENT,
    },
    body: JSON.stringify({ query, variables }),
  });

  logRateLimit(res.headers, 'graphql');

  if (!res.ok) {
    throw new GitHubError(`GitHub GraphQL API error (${res.status})`, res.status);
  }

  const body = (await res.json()) as {
    data?: T;
    errors?: { message: string }[];
  };

  if (body.errors && body.errors.length > 0) {
    const messages = body.errors.map((e) => e.message).join('; ');
    throw new GitHubError(`GitHub GraphQL error: ${messages}`, 200);
  }
  if (!body.data) {
    throw new GitHubError('GitHub GraphQL returned no data', 200);
  }
  return body.data;
}

/* ------------------------------ viewer -------------------------------- */

let cachedViewerLogin: string | null = null;

/**
 * Login of the account behind GITHUB_TOKEN (cached per serverless instance).
 * Used to decide whether to query `viewer` (includes private contributions)
 * instead of `user(login:)` (public-only).
 */
export async function getViewerLogin(): Promise<string> {
  if (cachedViewerLogin) return cachedViewerLogin;
  const data = await graphql<{ viewer: { login: string } }>(`query { viewer { login } }`);
  cachedViewerLogin = data.viewer.login;
  return cachedViewerLogin;
}

/* -------------------------------- REST --------------------------------- */

export async function restGet<T>(
  path: string,
  params: Record<string, string | number | boolean> = {}
): Promise<T> {
  const url = new URL(REST_URL + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  const res = await fetch(url, { cache: 'no-store', headers: authHeaders() });
  logRateLimit(res.headers, `rest ${path}`);

  if (!res.ok) {
    throw new GitHubError(`GitHub REST API error (${res.status}) for ${path}`, res.status);
  }
  return (await res.json()) as T;
}

function parseLinkHeader(link: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  if (!link) return result;
  for (const part of link.split(',')) {
    const [urlPart, relPart] = part.split(';').map((s) => s.trim());
    const url = urlPart?.match(/<([^>]+)>/)?.[1];
    const rel = relPart?.match(/rel="([^"]+)"/)?.[1];
    if (url && rel) result[rel] = url;
  }
  return result;
}

/** Follow `Link: rel="next"` headers, capping total items. */
export async function restPaginate<T>(
  path: string,
  params: Record<string, string | number | boolean> = {},
  maxItems = 200
): Promise<T[]> {
  const items: T[] = [];
  let page = 1;
  for (;;) {
    const url = new URL(REST_URL + path);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    url.searchParams.set('page', String(page));
    url.searchParams.set('per_page', '100');

    const res = await fetch(url, { cache: 'no-store', headers: authHeaders() });
    logRateLimit(res.headers, `rest ${path}`);

    if (!res.ok) {
      throw new GitHubError(`GitHub REST API error (${res.status}) for ${path}`, res.status);
    }
    const batch = (await res.json()) as T[];
    items.push(...batch);
    if (items.length >= maxItems) break;

    const links = parseLinkHeader(res.headers.get('link'));
    if (!links.next) break;
    page += 1;
  }
  return items.slice(0, maxItems);
}

/* ---------------------------- concurrency ------------------------------ */

export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  async function worker(): Promise<void> {
    for (;;) {
      const i = next;
      next += 1;
      if (i >= items.length) return;
      results[i] = await fn(items[i], i);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}
