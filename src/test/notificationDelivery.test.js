import { describe, expect, it } from "vitest";
import { dispatchWithClaim } from "../../supabase/functions/_shared/notificationDelivery.ts";
import { createFakeSupabase } from "./fakeSupabase.js";

describe("entrega idempotente de notificações de exercícios", () => {
  it("envia push de colega no máximo uma vez por exercício e aluno", async () => {
    const fake = createFakeSupabase();
    const sent = [];
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    const windowStart = `${day}T00:00:00.000Z`;
    const windowEnd = new Date(Date.parse(windowStart) + 86_400_000).toISOString();

    async function deliver(userId, eventId) {
      return dispatchWithClaim(
        () => fake.rpc("claim_notification_delivery", {
          p_user_id: userId,
          p_tipo: "exercise_activity",
          p_variante: `variant-${eventId}`,
          p_dedupe_key: eventId,
          p_window_key: day,
          p_daily_limit: 2,
          p_window_start: windowStart,
          p_window_end: windowEnd,
        }),
        async () => {
          sent.push(`${userId}:${eventId}`);
        },
      );
    }

    await Promise.all([
      deliver("student-a", "exercise-event-1"),
      deliver("student-a", "exercise-event-1"),
      deliver("student-a", "exercise-event-2"),
      deliver("student-b", "exercise-event-1"),
    ]);

    expect(sent.sort()).toEqual([
      "student-a:exercise-event-1",
      "student-a:exercise-event-2",
      "student-b:exercise-event-1",
    ]);
  });
});
