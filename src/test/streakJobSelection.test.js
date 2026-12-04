import { describe, expect, it, vi } from "vitest";
import {
  isEligibleStreakRecipient,
  localDayKey,
  localDayWindow,
  selectStreakNotification,
} from "../../supabase/functions/_shared/streakScheduling.ts";

const USER_ID = "11111111-1111-4111-8111-111111111111";

function streak(overrides = {}) {
  return {
    user_id: USER_ID,
    current_streak: 7,
    longest_streak: 7,
    last_activity_on: "2026-06-14",
    last_study_started_at: null,
    timezone: "Africa/Luanda",
    ...overrides,
  };
}

function prefs(overrides = {}) {
  return { user_id: USER_ID, push_enabled: true, streak_enabled: true, ...overrides };
}

const config = {
  nearLossDelayMinutes: 60,
  defaultStudyTime: "19:00",
  lostDailyDays: 4,
  lostWeeklyIntervalDays: 7,
  lostMaxDays: 28,
};

describe("agendamento do foguinho", () => {
  it("não envia push sem plano ativo ou onboarding concluído", () => {
    const sendPush = vi.fn();
    const candidates = [
      { onboardingStatus: null, hasActivePlan: true },
      { onboardingStatus: "in_progress", hasActivePlan: true },
      { onboardingStatus: "completed", hasActivePlan: false },
    ];

    for (const candidate of candidates) {
      if (
        isEligibleStreakRecipient(
          candidate.onboardingStatus,
          candidate.hasActivePlan,
        )
      ) {
        sendPush();
      }
    }

    expect(sendPush).not.toHaveBeenCalled();
    expect(isEligibleStreakRecipient("completed", true)).toBe(true);
  });

  it("respeita o consentimento e ignora streaks inativos", () => {
    const now = new Date("2026-06-15T18:00:00.000Z");
    expect(selectStreakNotification(streak(), prefs({ push_enabled: false }), now)).toBeNull();
    expect(selectStreakNotification(streak(), prefs({ streak_enabled: false }), now)).toBeNull();
    expect(selectStreakNotification(streak({ current_streak: 0 }), prefs(), now)).toBeNull();
  });

  it("avisa uma única vez depois da hora escolhida no fuso local", () => {
    const before = new Date("2026-06-15T17:59:00.000Z");
    const due = new Date("2026-06-15T18:00:00.000Z");
    expect(selectStreakNotification(streak(), prefs(), before, "18:00", {}, config)).toBeNull();
    expect(
      selectStreakNotification(streak(), prefs(), due, "18:00", {}, config),
    ).toMatchObject({
      type: "streak_near_loss",
      day: "2026-06-15",
      dedupeKey: "near-loss:2026-06-15",
    });
    expect(
      selectStreakNotification(
        streak(),
        prefs(),
        due,
        "18:00",
        { nearLossSentAt: due.toISOString() },
        config,
      ),
    ).toBeNull();
  });

  it("usa o fuso do aluno e mantém em risco quem ainda não concluiu o dia", () => {
    const due = new Date("2026-06-15T22:30:00.000Z");
    expect(
      selectStreakNotification(
        streak({
          last_activity_on: "2026-06-14",
          timezone: "America/New_York",
        }),
        prefs(),
        due,
        "18:00",
        {},
        { ...config, nearLossDelayMinutes: 30 },
      )?.type,
    ).toBe("streak_near_loss");
    expect(
      selectStreakNotification(
        streak({ last_study_started_at: "2026-06-15T17:30:00.000Z" }),
        prefs(),
        due,
        "18:00",
        {},
        config,
      )?.type,
    ).toBe("streak_near_loss");
  });

  it("preserva o marco de streak apenas no dia concluído", () => {
    expect(
      selectStreakNotification(
        streak({ last_activity_on: "2026-06-15" }),
        prefs(),
        new Date("2026-06-15T12:00:00.000Z"),
        "18:00",
        {},
        config,
      ),
    ).toMatchObject({ type: "milestone", day: "2026-06-15", days: 7 });
  });

  it("envia incentivos diários nos primeiros dias e depois aguarda uma semana", () => {
    const first = selectStreakNotification(
      streak({ last_activity_on: "2026-06-13" }),
      prefs(),
      new Date("2026-06-15T12:00:00.000Z"),
      "18:00",
      {},
      config,
    );
    expect(first).toMatchObject({
      type: "streak_lost",
      daysInactive: 1,
      dedupeKey: "lost:daily:1",
    });

    expect(
      selectStreakNotification(
        streak({ last_activity_on: "2026-06-13" }),
        prefs(),
        new Date("2026-06-16T00:00:00.000Z"),
        "18:00",
        { lostSentAt: "2026-06-15T12:00:00.000Z" },
        config,
      ),
    ).toBeNull();
    expect(
      selectStreakNotification(
        streak({ last_activity_on: "2026-06-13" }),
        prefs(),
        new Date("2026-06-16T12:00:00.000Z"),
        "18:00",
        { lostSentAt: "2026-06-15T12:00:00.000Z" },
        config,
      ),
    ).toMatchObject({ daysInactive: 2, dedupeKey: "lost:daily:2" });
    expect(
      selectStreakNotification(
        streak({ last_activity_on: "2026-06-09" }),
        prefs(),
        new Date("2026-06-17T12:00:00.000Z"),
        "18:00",
        { lostSentAt: "2026-06-10T12:00:00.000Z" },
        config,
      ),
    ).toMatchObject({ daysInactive: 7, dedupeKey: "lost:weekly:1" });
  });

  it("não considera perdido o foguinho enquanto ainda está dentro do dia", () => {
    const decision = selectStreakNotification(
      streak({ last_activity_on: "2026-06-14" }),
      prefs(),
      new Date("2026-06-15T18:00:00.000Z"),
      "18:00",
      {},
      config,
    );
    expect(decision?.type).toBe("streak_near_loss");
    expect(decision?.type).not.toBe("streak_lost");
  });

  it("interrompe a sequência ao regressar e termina após o limite configurado", () => {
    expect(
      selectStreakNotification(
        streak({
          last_activity_on: "2026-06-10",
          last_study_started_at: "2026-06-14T12:00:00.000Z",
        }),
        prefs(),
        new Date("2026-06-15T12:00:00.000Z"),
        "18:00",
        {},
        config,
      ),
    ).toBeNull();
    expect(
      selectStreakNotification(
        streak({ last_activity_on: "2026-06-14" }),
        prefs(),
        new Date("2026-07-14T12:00:00.000Z"),
        "18:00",
        { lostSentAt: "2026-07-07T12:00:00.000Z" },
        config,
      ),
    ).toBeNull();
  });

  it("para imediatamente os avisos de foguinho perdido quando o aluno regressa", () => {
    expect(
      selectStreakNotification(
        streak({
          last_activity_on: "2026-06-12",
          last_study_started_at: "2026-06-14T12:00:00.000Z",
        }),
        prefs(),
        new Date("2026-06-15T12:00:00.000Z"),
        "18:00",
        {},
        config,
      ),
    ).toBeNull();
  });

  it("calcula o dia civil e os limites locais inclusive na mudança de horário", () => {
    expect(localDayKey(new Date("2026-06-14T23:30:00.000Z"), "Africa/Luanda"))
      .toBe("2026-06-15");
    const window = localDayWindow(
      new Date("2026-03-08T16:00:00.000Z"),
      "America/New_York",
    );
    expect(window.day).toBe("2026-03-08");
    expect(Date.parse(window.end) - Date.parse(window.start)).toBe(23 * 60 * 60 * 1000);
  });
});
