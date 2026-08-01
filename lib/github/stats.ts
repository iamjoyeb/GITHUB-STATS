/**
 * Data fetching for /api/stats (also reused by /api/trophy).
 * - Stars: sum of stargazerCount across owned, non-fork repos (paginated).
 * - Commits: all-time via contributionsCollection, looping through every
 *   year since account creation (not just the last year).
 * - PRs / issues / repos contributed to: user connection totalCounts.
 */

import { graphql, mapWithConcurrency } from './client';

export interface UserOverview {
  username: string;
  name: string | null;
  avatarUrl: string | null;
  createdAt: string;
  followers: number;
  publicRepos: number;
  totalStars: number;
  totalPRs: number;
  totalIssues: number;
  totalReposContributed: number;
}

export interface UserStats extends UserOverview {
  totalCommits: number;
  /** Approximate all-time total (commits + PRs + issues across all years). */
  totalContributions: number;
}

export interface YearAggregate {
  year: number;
  commits: number;
  prs: number;
  issues: number;
}

/* --------------------------------- queries ----------------------------- */

interface UserQueryResult {
  user: UserNode;
}

type UserNode = {
  name: string | null;
  login: string;
  avatarUrl: string;
  createdAt: string;
  followers: { totalCount: number };
  repositoriesContributedTo: { totalCount: number };
  pullRequests: { totalCount: number };
  issues: { totalCount: number };
  repositories: {
    totalCount: number;
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: { stargazerCount: number }[];
  };
};

const USER_QUERY = `
  query UserStats($login: String!, $cursor: String) {
    user(login: $login) {
      name
      login
      avatarUrl
      createdAt
      followers { totalCount }
      repositoriesContributedTo(first: 1, contributionTypes: [COMMIT, PULL_REQUEST, ISSUE, REPOSITORY]) {
        totalCount
      }
      pullRequests(first: 1) { totalCount }
      issues(first: 1) { totalCount }
      repositories(
        first: 100
        ownerAffiliations: OWNER
        isFork: false
        orderBy: { field: STARGAZERS, direction: DESC }
        after: $cursor
      ) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes { stargazerCount }
      }
    }
  }
`;

const MAX_STAR_PAGES = 10; // 1000 repos max when summing stars

export async function fetchUserOverview(username: string): Promise<UserOverview> {
  let cursor: string | null = null;
  let totalStars = 0;
  let user: UserNode | null = null;
  let pages = 0;

  for (;;) {
    const data: UserQueryResult = await graphql(USER_QUERY, {
      login: username,
      cursor,
    });
    user = data.user;
    totalStars += data.user.repositories.nodes.reduce((sum, r) => sum + r.stargazerCount, 0);
    cursor = data.user.repositories.pageInfo.hasNextPage
      ? data.user.repositories.pageInfo.endCursor
      : null;
    pages += 1;
    if (!cursor || pages >= MAX_STAR_PAGES) break;
  }

  if (!user) throw new Error('GitHub returned no user data');

  return {
    username: user.login,
    name: user.name,
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt,
    followers: user.followers.totalCount,
    publicRepos: user.repositories.totalCount,
    totalStars,
    totalPRs: user.pullRequests.totalCount,
    totalIssues: user.issues.totalCount,
    totalReposContributed: user.repositoriesContributedTo.totalCount,
  };
}

interface YearContributionsQuery {
  user: {
    contributionsCollection: {
      totalCommitContributions: number;
      totalPullRequestContributions: number;
      totalIssueContributions: number;
    };
  };
}

const YEAR_CONTRIBUTIONS_QUERY = `
  query YearContributions($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      contributionsCollection(from: $from, to: $to) {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
      }
    }
  }
`;

/** Per-year aggregates for every year since the account was created. */
export async function fetchYearlyContributions(
  username: string,
  fromYear: number,
  toYear: number
): Promise<YearAggregate[]> {
  const years: number[] = [];
  for (let y = fromYear; y <= toYear; y += 1) years.push(y);

  return mapWithConcurrency(years, 6, async (year) => {
    const data = await graphql<YearContributionsQuery>(YEAR_CONTRIBUTIONS_QUERY, {
      login: username,
      from: `${year}-01-01T00:00:00Z`,
      to: `${year + 1}-01-01T00:00:00Z`,
    });
    const c = data.user.contributionsCollection;
    return {
      year,
      commits: c.totalCommitContributions,
      prs: c.totalPullRequestContributions,
      issues: c.totalIssueContributions,
    };
  });
}

export async function fetchUserStats(username: string): Promise<UserStats> {
  const overview = await fetchUserOverview(username);
  const fromYear = new Date(overview.createdAt).getUTCFullYear();
  const toYear = new Date().getUTCFullYear();
  const years = await fetchYearlyContributions(username, fromYear, toYear);

  const totalCommits = years.reduce((sum, y) => sum + y.commits, 0);
  const totalContributions =
    totalCommits + years.reduce((sum, y) => sum + y.prs + y.issues, 0);

  return { ...overview, totalCommits, totalContributions };
}
