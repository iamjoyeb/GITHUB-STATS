/**
 * Data fetching for /api/activity-graph: daily contribution counts over a
 * configurable trailing window (default 31 days, max 365), via GraphQL
 * contributionCalendar with an explicit from/to range.
 */

import { graphql } from './client';
import { addDaysUTC, startOfDayUTC, toISODate } from '@/lib/utils';
import type { DayCount } from './streak';

export interface ActivityStats {
  days: DayCount[];
  total: number;
}

interface RangeCalendarQuery {
  user: {
    contributionsCollection: {
      contributionCalendar: {
        weeks: { contributionDays: { date: string; contributionCount: number }[] }[];
      };
    };
  };
}

const RANGE_CALENDAR_QUERY = `
  query RangeCalendar($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar {
          weeks { contributionDays { date contributionCount } }
        }
      }
    }
  }
`;

export async function fetchActivityStats(username: string, days: number): Promise<ActivityStats> {
  const today = startOfDayUTC(new Date());
  const from = addDaysUTC(today, -(days - 1));
  const to = addDaysUTC(today, 1); // `to` is exclusive in contributionsCollection

  const data = await graphql<RangeCalendarQuery>(RANGE_CALENDAR_QUERY, {
    login: username,
    from: from.toISOString(),
    to: to.toISOString(),
  });

  const all = data.user.contributionsCollection.contributionCalendar.weeks.flatMap((w) =>
    w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount }))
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
