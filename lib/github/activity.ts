/**
 * Data fetching for /api/activity-graph: daily contribution counts over a
 * configurable trailing window (default 31 days, max 365), via GraphQL
 * contributionCalendar with an explicit from/to range.
 */

import { getViewerLogin, graphql } from './client';
import { addDaysUTC, startOfDayUTC, toISODate } from '@/lib/utils';
import type { DayCount } from './streak';

export interface ActivityStats {
  days: DayCount[];
  total: number;
}

interface RangeCalendarQuery {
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

const RANGE_CALENDAR_SELECTION = `
  contributionsCollection(from: $from, to: $to) {
    contributionCalendar {
      weeks { contributionDays { date contributionCount } }
    }
  }
`;

const RANGE_CALENDAR_QUERY = `
  query RangeCalendar($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      ${RANGE_CALENDAR_SELECTION}
    }
  }
`;

// `viewer` (the token owner) includes private contributions that
// `user(login:)` omits — use it when the requested username IS the token owner.
const VIEWER_RANGE_CALENDAR_QUERY = `
  query ViewerRangeCalendar($from: DateTime!, $to: DateTime!) {
    viewer {
      ${RANGE_CALENDAR_SELECTION}
    }
  }
`;

export async function fetchActivityStats(username: string, days: number): Promise<ActivityStats> {
  const viewerLogin = await getViewerLogin();
  const isViewer = username.toLowerCase() === viewerLogin.toLowerCase();

  const today = startOfDayUTC(new Date());
  const from = addDaysUTC(today, -(days - 1));
  const to = addDaysUTC(today, 1); // `to` is exclusive in contributionsCollection

  const data = await graphql<RangeCalendarQuery>(
    isViewer ? VIEWER_RANGE_CALENDAR_QUERY : RANGE_CALENDAR_QUERY,
    {
      ...(isViewer ? {} : { login: username }),
      from: from.toISOString(),
      to: to.toISOString(),
    }
  );

  const all = (data.user ?? data.viewer)!.contributionsCollection.contributionCalendar.weeks.flatMap(
    (w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount }))
  );

  // Normalize to exactly `days` entries (calendar weeks can start mid-range).
  const byDate = new Map(all.map((d) => [d.date, d.count]));
  const result: DayCount[] = [];
  for (let i = 0; i < days; i += 1) {
    const date = toISODate(addDaysUTC(from, i));
    result.push({ date, count: byDate.get(date) ?? 0 });
  }

  const total = result.reduce((sum, d) => sum + d.count, 0);
  return { days: result, total };
}
