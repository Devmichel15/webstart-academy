import { APP_TIME_ZONE, getLocalDayKey } from './dates.js'

export const STREAK_MILESTONES = [3, 7, 14, 30, 60, 100]

export function shiftDayKey(dayKey, delta = 0) {
  const [year, month, day] = String(dayKey).split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + delta))
  return date.toISOString().slice(0, 10)
}

export function daysBetweenDayKeys(from, to) {
  const [fy, fm, fd] = String(from).split('-').map(Number)
  const [ty, tm, td] = String(to).split('-').map(Number)
  return Math.round(
    (Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000,
  )
}

export function computeStreakState(
  { lastActivityOn, currentStreak = 0, longestStreak = 0 } = {},
  now = new Date(),
  timeZone = APP_TIME_ZONE,
) {
  const today = getLocalDayKey(now, timeZone)
  const yesterday = shiftDayKey(today, -1)

  if (lastActivityOn === today) {
    return {
      currentStreak,
      longestStreak,
      lastActivityOn: today,
      changed: false,
      broke: false,
      bonusXp: 0,
      penaltyXp: 0,
      milestone: false,
      today,
    }
  }

  const isConsecutive = lastActivityOn === yesterday
  const broke = Boolean(lastActivityOn) && !isConsecutive
  const nextStreak = isConsecutive ? currentStreak + 1 : 1
  const bonusXp = isConsecutive
    ? nextStreak >= 7 ? 50 : nextStreak >= 3 ? 20 : 10
    : 0
  const penaltyXp = broke
    ? currentStreak >= 7 ? 25 : currentStreak >= 3 ? 10 : 0
    : 0

  return {
    currentStreak: nextStreak,
    longestStreak: Math.max(longestStreak, nextStreak),
    lastActivityOn: today,
    changed: true,
    broke,
    bonusXp,
    penaltyXp,
    milestone: STREAK_MILESTONES.includes(nextStreak),
    today,
  }
}
