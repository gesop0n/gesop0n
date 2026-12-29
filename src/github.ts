export type ContributionLevel = 0 | 1 | 2 | 3 | 4;

export interface ContributionDay {
  date: string;
  weekday: number;
  count: number;
  level: ContributionLevel;
}

export interface ContributionWeek {
  firstDay: string;
  days: (ContributionDay | null)[];
}

export interface ContributionData {
  username: string;
  totalContributions: number;
  longestStreak: number;
  restrictedContributionsCount: number;
  weeks: ContributionWeek[];
}

type GraphQLLevel =
  | 'NONE'
  | 'FIRST_QUARTILE'
  | 'SECOND_QUARTILE'
  | 'THIRD_QUARTILE'
  | 'FOURTH_QUARTILE';

interface GraphQLDay {
  date: string;
  weekday: number;
  contributionCount: number;
  contributionLevel: GraphQLLevel;
}

interface GraphQLResponse {
  data?: {
    user?: {
      contributionsCollection: {
        restrictedContributionsCount: number;
        contributionCalendar: {
          totalContributions: number;
          weeks: Array<{
            firstDay: string;
            contributionDays: GraphQLDay[];
          }>;
        };
      };
    } | null;
  };
  errors?: Array<{ message: string }>;
}

const QUERY = `
query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          firstDay
          contributionDays {
            date
            weekday
            contributionCount
            contributionLevel
          }
        }
      }
    }
  }
}
`;

function mapLevel(level: GraphQLLevel): ContributionLevel {
  switch (level) {
    case 'FIRST_QUARTILE':
      return 1;
    case 'SECOND_QUARTILE':
      return 2;
    case 'THIRD_QUARTILE':
      return 3;
    case 'FOURTH_QUARTILE':
      return 4;
    default:
      return 0;
  }
}

function computeLongestStreak(days: ContributionDay[]): number {
  let longest = 0;
  let current = 0;
  for (const day of days) {
    if (day.count > 0) {
      current += 1;
      if (current > longest) longest = current;
    } else {
      current = 0;
    }
  }
  return longest;
}

export async function fetchContributions(
  username: string,
  token: string,
): Promise<ContributionData> {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'gesop0n-profile-contrib',
    },
    body: JSON.stringify({
      query: QUERY,
      variables: { login: username },
    }),
  });

  if (!response.ok) {
    throw new Error(`GitHub GraphQL request failed: ${response.status} ${response.statusText}`);
  }

  const json = (await response.json()) as GraphQLResponse;
  if (json.errors && json.errors.length > 0) {
    const messages = json.errors.map((e) => e.message).join('; ');
    throw new Error(`GitHub GraphQL errors: ${messages}`);
  }

  const collection = json.data?.user?.contributionsCollection;
  if (!collection) {
    throw new Error(`GitHub user "${username}" not found or contributions unavailable.`);
  }

  const calendar = collection.contributionCalendar;
  const allDays: ContributionDay[] = [];
  const mappedWeeks: ContributionWeek[] = calendar.weeks.map((week) => {
    const slots: (ContributionDay | null)[] = Array.from({ length: 7 }, () => null);
    for (const raw of week.contributionDays) {
      const day: ContributionDay = {
        date: raw.date,
        weekday: raw.weekday,
        count: raw.contributionCount,
        level: mapLevel(raw.contributionLevel),
      };
      allDays.push(day);
      if (raw.weekday >= 0 && raw.weekday < 7) {
        slots[raw.weekday] = day;
      }
    }
    return {
      firstDay: week.firstDay,
      days: slots,
    };
  });

  // Keep the latest 52 weeks so the isometric board always stays 52x7.
  const latest52 = mappedWeeks.slice(-52);

  return {
    username,
    totalContributions: calendar.totalContributions,
    longestStreak: computeLongestStreak(allDays),
    restrictedContributionsCount: collection.restrictedContributionsCount,
    weeks: latest52,
  };
}

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mockLevel(count: number): ContributionLevel {
  if (count === 0) return 0;
  if (count <= 2) return 1;
  if (count <= 6) return 2;
  if (count <= 11) return 3;
  return 4;
}

export function createMockContributions(username: string): ContributionData {
  const rand = mulberry32(20261229);
  const start = new Date(Date.UTC(2026, 0, 4));
  const weeks: ContributionWeek[] = [];
  const allDays: ContributionDay[] = [];
  let total = 0;

  for (let w = 0; w < 52; w++) {
    const wave =
      0.45 +
      0.35 * Math.sin((w - 5) / 5.5) +
      0.35 * Math.exp(-Math.pow((w - 14) / 3.8, 2)) +
      0.55 * Math.exp(-Math.pow((w - 31) / 4.2, 2)) +
      0.72 * Math.exp(-Math.pow((w - 45) / 3.6, 2));

    const days: (ContributionDay | null)[] = [];
    let firstDay = '';
    for (let d = 0; d < 7; d++) {
      const dateObj = new Date(start.getTime() + (w * 7 + d) * 86_400_000);
      const dateStr = dateObj.toISOString().slice(0, 10);
      if (d === 0) firstDay = dateStr;
      const weekdayBoost = d === 0 || d === 6 ? 0.68 : 1.08;
      const r = rand();
      const count =
        r < 0.24 / Math.max(0.45, wave)
          ? 0
          : Math.max(1, Math.round(Math.pow(rand(), 1.35) * 14 * wave * weekdayBoost));
      const day: ContributionDay = {
        date: dateStr,
        weekday: d,
        count,
        level: mockLevel(count),
      };
      days.push(day);
      allDays.push(day);
      total += count;
    }
    weeks.push({ firstDay, days });
  }

  return {
    username,
    totalContributions: total,
    longestStreak: computeLongestStreak(allDays),
    restrictedContributionsCount: 0,
    weeks,
  };
}
