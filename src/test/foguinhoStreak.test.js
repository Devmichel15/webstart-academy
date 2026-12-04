import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { mockSupabase, loadStreakService } from "./harness.js";
import { makeProfile } from "./fakeSupabase.js";

const AUTH_UID = "11111111-1111-4111-8111-111111111111";
const D = "2026-06-15";
const D_MINUS_1 = "2026-06-14";
const D_MINUS_3 = "2026-06-12";
const NOON_UTC = new Date("2026-06-15T12:00:00.000Z");

let fake;
let streakService;

function seedProfile(overrides = {}) {
  fake.db.profiles.length = 0;
  fake.db.profiles.push(
    makeProfile({
      id: AUTH_UID,
      name: "Maria Silva",
      email: "maria@webstart.test",
      ...overrides,
    }),
  );
  fake.setSession({ id: AUTH_UID });
}

function row() {
  return fake.db.user_streaks.find((s) => s.user_id === AUTH_UID);
}

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.setSystemTime(NOON_UTC);
  fake = mockSupabase();
  streakService = await loadStreakService();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Foguinho — registerStudyActivity", () => {
  it("starts a streak on the first study day", async () => {
    seedProfile();

    const result = await streakService.registerStudyActivity(AUTH_UID, NOON_UTC);

    expect(result).toMatchObject({
      currentStreak: 1,
      longestStreak: 1,
      lastActivityOn: D,
      changed: true,
      broke: false,
      bonusXp: 0,
      penaltyXp: 0,
      milestone: false,
    });
    expect(row()).toMatchObject({
      current_streak: 1,
      longest_streak: 1,
      last_activity_on: D,
      timezone: "Africa/Luanda",
    });
    expect(fake.db.profiles[0]).toMatchObject({
      streak: 1,
      last_study_date: D,
    });
  });

  it("increments on a consecutive day and keeps the XP bonus", async () => {
    seedProfile({ streak: 2, last_study_date: D_MINUS_1, xp: 100 });

    const result = await streakService.registerStudyActivity(AUTH_UID, NOON_UTC);

    expect(result).toMatchObject({
      currentStreak: 3,
      longestStreak: 3,
      changed: true,
      bonusXp: 20,
      penaltyXp: 0,
      milestone: true,
      xp: 120,
    });
    expect(fake.db.profiles[0]).toMatchObject({ xp: 120, level: 2 });
  });

  it("is idempotent when repeated on the same day", async () => {
    seedProfile({ streak: 5, longest_streak: 7, last_study_date: D, xp: 300 });
    fake.db.user_streaks.push({
      user_id: AUTH_UID,
      current_streak: 5,
      longest_streak: 7,
      last_activity_on: D,
      timezone: "Africa/Luanda",
      freezes_available: 0,
      updated_at: NOON_UTC.toISOString(),
    });

    const result = await streakService.registerStudyActivity(AUTH_UID, NOON_UTC);

    expect(result).toMatchObject({
      currentStreak: 5,
      longestStreak: 7,
      changed: false,
      bonusXp: 0,
      penaltyXp: 0,
    });
    expect(fake.db.profiles[0].xp).toBe(300);
  });

  it("resets after a break and applies the XP penalty", async () => {
    seedProfile({ streak: 8, last_study_date: D_MINUS_3, xp: 100 });

    const result = await streakService.registerStudyActivity(AUTH_UID, NOON_UTC);

    expect(result).toMatchObject({
      currentStreak: 1,
      longestStreak: 8,
      broke: true,
      changed: true,
      bonusXp: 0,
      penaltyXp: 25,
      milestone: false,
      xp: 75,
    });
  });

  it("uses Africa/Luanda midnight, not UTC midnight", async () => {
    seedProfile({ streak: 3, last_study_date: D_MINUS_1 });
    const justAfterMidnightInLuanda = new Date("2026-06-14T23:30:00.000Z");

    const result = await streakService.registerStudyActivity(
      AUTH_UID,
      justAfterMidnightInLuanda,
    );

    expect(result.lastActivityOn).toBe(D);
    expect(result.currentStreak).toBe(4);
    expect(result.changed).toBe(true);
  });

  it("does not double-count two simultaneous study events", async () => {
    seedProfile({ streak: 2, last_study_date: D_MINUS_1, xp: 100 });

    const [first, second] = await Promise.all([
      streakService.registerStudyActivity(AUTH_UID, NOON_UTC),
      streakService.registerStudyActivity(AUTH_UID, NOON_UTC),
    ]);

    expect(first.currentStreak).toBe(3);
    expect(second.changed).toBe(false);
    expect(row().current_streak).toBe(3);
    expect(fake.db.profiles[0].xp).toBe(120);
  });
});
