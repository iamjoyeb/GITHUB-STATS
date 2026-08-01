/**
 * Data fetching + streak math for /api/streak.
 * Pulls the full contributionCalendar for every year since account creation
 * (GraphQL caps a contributionsCollection at one year), then computes:
 * current streak, longest streak, total contributions.
 */

import { getViewerLogin, graphql, mapWithConcurrency } from './client';
import { addDaysUTC, startOfDayUTC, toISODate } from '@/lib/utils';

export interface DayCount {
  date: string; // ISO yyyy-mm-dd (GitHub contribution days are UTC)
  count: number;
}

export interface StreakStats {
  currentStreak: number;
  longestStreak: number;
  totalContributions: number;
  totalActiveDays: number;
  bestDay: { date: string; count: number } | null;
}

interface YearCalendarQuery {
  user?: ContributionCalendarNode;
  viewer?: ContributionCalendarNode;
}

type ContributionCalendarNode = {
  contributionsCollection: {
    contributionCalendar: {
      weeks: { contributionDays: { date: string; contributionCount: number }[] }[];
    };
  };
};

const YEAR_CALENDAR_SELECTION = `
  contributionsCollection(from: $from, to: $to) {
    contributionCalendar {
      weeks { contributionDays { date contributionCount } }
    }
  }
`;

const YEAR_CALENDAR_QUERY = `
  query YearCalendar($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      ${YEAR_CALENDAR_SELECTION}
    }
  }
`;

// `viewer` (the token owner) includes private contributions that
// `user(login:)` omits — use it when the requested username IS the token owner.
const VIEWER_YEAR_CALENDAR_QUERY = `
  query ViewerYearCalendar($from: DateTime!, $to: DateTime!) {
    viewer {
      ${YEAR_CALENDAR_SELECTION}
    }
  }
`;

/** All contribution days from account creation through today. */
export async function fetchContributionDays(username: string): Promise<DayCount[]> {
  const viewerLogin = await getViewerLogin();
  const isViewer = username.toLowerCase() === viewerLogin.toLowerCase();

  const created = await graphql<{ user?: { createdAt: string }; viewer?: { createdAt: string } }>(
    isViewer ? `query { viewer { createdAt } }` : `query CreatedAt($login: String!) { user(login: $login) { createdAt } }`,
    isViewer ? {} : { login: username }
  );
  const createdAt = (created.user ?? created.viewer)!.createdAt;
  const fromYear = new Date(createdAt).getUTCFullYear();
  const toYear = new Date().getUTCFullYear();

  const query = isViewer ? VIEWER_YEAR_CALENDAR_QUERY : YEAR_CALENDAR_QUERY;

  const years: number[] = [];
  for (let y = fromYear; y <= toYear; y += 1) years.push(y);

  const perYear = await mapWithConcurrency(years, 6, async (year) => {
    const data = await graphql<YearCalendarQuery>(query, {
      ...(isViewer ? {} : { login: username }),
      from: `${year}-01-01T00:00:00Z`,
      to: `${year + 1}-01-01T00:00:00Z`,
    });
    return (data.user ?? data.viewer)!.contributionsCollection.contributionCalendar.weeks.flatMap(
      (w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount }))
    );
  });

  // GitHub's contributionCalendar includes the `to` boundary day of each
  // range query. For the current-year query (to = Jan 1 of next year) that
  // injects FUTURE days with 0 contributions into the data, which makes the
  // streak math start from a future date instead of today (current streak
  // always reported 0). Filter to real days (<= today) only.
  const todayIso = toISODate(startOfDayUTC(new Date()));
  return perYear.flat().filter((d) => d.date <= todayIso);
}

export function computeStreakStats(days: DayCount[]): StreakStats {
  const counts = new Map<string, number>();
  for (const d of days) counts.set(d.date, d.count);

  const dates = days.map((d) => d.date).sort();

  let totalContributions = 0;
  let totalActiveDays = 0;
  let bestDay: { date: string; count: number } | null = null;

  for (const date of dates) {
    const c = counts.get(date) ?? 0;
    totalContributions += c;
    if (c > 0) {
      totalActiveDays += 1;
      if (!bestDay || c > bestDay.count) bestDay = { date, count: c };
    }
  }

  // Current streak: walk backwards from the last day in the calendar (today).
  // If today has 0 contributions, start from yesterday (standard behavior).
  let currentStreak = 0;
  if (dates.length > 0) {
    let cur = startOfDayUTC(new Date(`${dates[dates.length - 1]}T00:00:00Z`));
    if ((counts.get(toISODate(cur)) ?? 0) === 0) cur = addDaysUTC(cur, -1);
    while ((counts.get(toISODate(cur)) ?? 0) > 0) {
      currentStreak += 1;
      cur = addDaysUTC(cur, -1);
    }
  }

  // Longest streak: longest run of consecutive days with count > 0.
  let longestStreak = 0;
  let run = 0;
  for (const date of dates) {
    if ((counts.get(date) ?? 0) > 0) {
      run += 1;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 0;
    }
  }

  return { currentStreak, longestStreak, totalContributions, totalActiveDays, bestDay };
}
