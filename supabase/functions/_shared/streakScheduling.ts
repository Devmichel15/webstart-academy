export type StreakNotificationType =
  | "streak_near_loss"
  | "streak_lost"
  | "milestone";

export interface StreakRow {
  user_id: string;
  current_streak: number;
  longest_streak: number;
  last_activity_on: string | null;
  last_study_started_at?: string | null;
  timezone: string | null;
}

export interface StreakPreferences {
  user_id: string;
  push_enabled: boolean;
  streak_enabled: boolean;
}

export interface StreakSchedulerConfig {
  nearLossDelayMinutes: number;
  defaultStudyTime: string;
  lostDailyDays: number;
  lostWeeklyIntervalDays: number;
  lostMaxDays: number;
}

export interface StreakNotificationDecision {
  type: StreakNotificationType;
  day: string;
  days: number;
  daysInactive: number;
  dedupeKey: string;
}

export interface StreakNotificationHistory {
  nearLossSentAt?: string | null;
  lostSentAt?: string | null;
}

const DEFAULT_CONFIG: StreakSchedulerConfig = {
  nearLossDelayMinutes: 60,
  defaultStudyTime: "19:00",
  lostDailyDays: 4,
  lostWeeklyIntervalDays: 7,
  lostMaxDays: 28,
};

const MILESTONES = [3, 7, 14, 30, 60, 100];

export function isEligibleStreakRecipient(
  onboardingStatus: string | null | undefined,
  hasActivePlan: boolean,
) {
  return onboardingStatus === "completed" && hasActivePlan;
}

export function zonedParts(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const values: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") values[part.type] = part.value;
  }
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
  };
}

export function normalizeTimeZone(timeZone: string | null | undefined) {
  const candidate = timeZone || "Africa/Luanda";
  try {
    new Intl.DateTimeFormat("en", { timeZone: candidate });
    return candidate;
  } catch {
    return "Africa/Luanda";
  }
}

export function localDayKey(now: Date, timeZone: string): string {
  const { year, month, day } = zonedParts(now, timeZone);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function localMidnightUtc(dayKey: string, timeZone: string) {
  const [year, month, day] = dayKey.split("-").map(Number);
  const desired = Date.UTC(year, month - 1, day);
  let timestamp = desired;
  for (let iteration = 0; iteration < 3; iteration += 1) {
    const local = zonedParts(new Date(timestamp), timeZone);
    const represented = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute);
    const difference = desired - represented;
    if (difference === 0) break;
    timestamp += difference;
  }
  return new Date(timestamp);
}

export function localDayWindow(now: Date, timeZone: string) {
  timeZone = normalizeTimeZone(timeZone);
  const day = localDayKey(now, timeZone);
  const [year, month, date] = day.split("-").map(Number);
  const nextDay = new Date(Date.UTC(year, month - 1, date + 1))
    .toISOString()
    .slice(0, 10);
  return {
    day,
    start: localMidnightUtc(day, timeZone).toISOString(),
    end: localMidnightUtc(nextDay, timeZone).toISOString(),
  };
}

export function daysBetween(fromDayKey: string, toDayKey: string): number {
  const [fy, fm, fd] = fromDayKey.split("-").map(Number);
  const [ty, tm, td] = toDayKey.split("-").map(Number);
  return Math.round(
    (Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000,
  );
}

function parseStudyTime(value: string | null | undefined, fallback: string) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value || "");
  const selected = match ? value! : fallback;
  const [hour, minute] = selected.split(":").map(Number);
  return hour * 60 + minute;
}

function elapsedHours(timestamp: string | null | undefined, now: Date) {
  if (!timestamp) return Number.POSITIVE_INFINITY;
  const parsed = Date.parse(timestamp);
  if (!Number.isFinite(parsed)) return Number.POSITIVE_INFINITY;
  return (now.getTime() - parsed) / 3_600_000;
}

export function selectStreakNotification(
  streak: StreakRow,
  preferences: StreakPreferences | null,
  now: Date,
  studyTime?: string | null,
  history: StreakNotificationHistory = {},
  config: StreakSchedulerConfig = DEFAULT_CONFIG,
): StreakNotificationDecision | null {
  if (!preferences?.push_enabled || !preferences.streak_enabled) return null;
  if (!streak.current_streak || streak.current_streak <= 0) return null;
  if (!streak.last_activity_on) return null;

  const timeZone = normalizeTimeZone(streak.timezone);
  const today = localDayKey(now, timeZone);
  const days = streak.current_streak;
  const startedDay = streak.last_study_started_at
    ? localDayKey(new Date(streak.last_study_started_at), timeZone)
    : null;

  if (streak.last_activity_on === today) {
    if (MILESTONES.includes(days)) {
      return {
        type: "milestone",
        day: today,
        days,
        daysInactive: 0,
        dedupeKey: `milestone:${today}`,
      };
    }
    return null;
  }

  const gap = daysBetween(streak.last_activity_on, today);
  if (gap === 1) {
    const local = zonedParts(now, timeZone);
    const localMinute = local.hour * 60 + local.minute;
    const targetMinute = parseStudyTime(studyTime, config.defaultStudyTime) +
      config.nearLossDelayMinutes;
    if (
      localMinute >= targetMinute &&
      (!history.nearLossSentAt ||
        localDayKey(new Date(history.nearLossSentAt), timeZone) !== today)
    ) {
      return {
        type: "streak_near_loss",
        day: today,
        days,
        daysInactive: 0,
        dedupeKey: `near-loss:${today}`,
      };
    }
    return null;
  }

  if (gap < 2) return null;
  // Returning to study stops lost-streak messages; an incomplete plan day
  // still leaves the active streak at risk until all its items are completed.
  if (startedDay && startedDay > streak.last_activity_on) return null;

  const daysInactive = gap - 1;
  if (daysInactive > config.lostMaxDays) return null;

  const sentAt = history.lostSentAt;
  const minimumHours = daysInactive <= config.lostDailyDays
    ? 24
    : config.lostWeeklyIntervalDays * 24;
  if (elapsedHours(sentAt, now) < minimumHours) return null;

  const dedupeKey = daysInactive <= config.lostDailyDays
    ? `lost:daily:${daysInactive}`
    : `lost:weekly:${Math.ceil(
        (daysInactive - config.lostDailyDays) / config.lostWeeklyIntervalDays,
      )}`;

  return {
    type: "streak_lost",
    day: today,
    days,
    daysInactive,
    dedupeKey,
  };
}
