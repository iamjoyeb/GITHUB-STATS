/**
 * Data fetching for /api/snake.
 * Pulls the last ~365 days of the contribution calendar via GraphQL and
 * normalizes it into a 7-row grid (weeks as columns, days as rows,
 * GitHub level thresholds). The pathfinding/animation geometry lives in
 * the SVG renderer (lib/svg/snakeCard.ts), not here.
 */

import { graphql } from './client';
import { addDaysUTC, startOfDayUTC } from '@/lib/utils';

export interface SnakeDay {
  date: string;
  count: number;
  /** 0..4, GitHub's own color thresholds. */
  level: number;
}

export interface SnakeGrid {
  /** weeks[row-index 0 = Sunday][week-column]. Normalized to 53 columns. */
  weeks: SnakeDay[][];
  totalContributions: number;
  totalDays: number;
}

export function contributionLevel(count: number): number {
  if (count <= 0) return 0;
  if (count <= 3) return 1;
  if (count <= 6) return 2;
  if (count <= 9) return 3;
  return 4;
}

interface SnakeCalendarQuery {
  user: {
    contributionsCollection: {
      contributionCalendar: {
        weeks: { contributionDays: { date: string; contributionCount: number }[] }[];
      };
    };
  };
}

const SNAKE_CALENDAR_QUERY = `
  query SnakeCalendar($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar {
          weeks { contributionDays { date contributionCount } }
        }
      }
    }
  }
`;

export async function fetchSnakeGrid(username: string): Promise<SnakeGrid> {
  const today = startOfDayUTC(new Date());
  const from = addDaysUTC(today, -364);
  const to = addDaysUTC(today, 1); // exclusive

  const data = await graphql<SnakeCalendarQuery>(SNAKE_CALENDAR_QUERY, {
    login: username,
    from: from.toISOString(),
    to: to.toISOString(),
  });

  const calendar = data.user.contributionsCollection.contributionCalendar;

  const weeks = calendar.weeks.slice(-53).map((w) =>
    w.contributionDays.map((d) => ({
      date: d.date,
      count: d.contributionCount,
      level: contributionLevel(d.contributionCount),
    }))
  );

  const totalContributions = weeks.flat().reduce((sum, d) => sum + d.count, 0);

  return { weeks, totalContributions, totalDays: weeks.flat().length };
}
