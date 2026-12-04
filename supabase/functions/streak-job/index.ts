import {
  buildPushPayload,
  isSafeEndpoint,
  json,
  serviceClient,
  vapidConfig,
  CORS_HEADERS,
} from "../_shared/push.ts";
import { getSender } from "../_shared/sender.ts";
import { getStreakMessage } from "../_shared/streakMessages.ts";
import { selectEngagementMessage } from "../_shared/engagementMessages.ts";
import {
  isEligibleStreakRecipient,
  selectStreakNotification,
  type StreakSchedulerConfig,
} from "../_shared/streakScheduling.ts";

const HEADERS = {
  ...CORS_HEADERS,
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-streak-job-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const TTL_SECONDS = 60 * 60;

function envInteger(name: string, fallback: number, min: number, max: number) {
  const raw = Deno.env.get(name);
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

function schedulerConfig(): StreakSchedulerConfig {
  const defaultStudyTime = Deno.env.get("STREAK_DEFAULT_STUDY_TIME") || "19:00";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(defaultStudyTime)) {
    throw new Error("STREAK_DEFAULT_STUDY_TIME must use HH:mm.");
  }
  return {
    nearLossDelayMinutes: envInteger(
      "STREAK_NEAR_LOSS_DELAY_MINUTES",
      60,
      0,
      360,
    ),
    defaultStudyTime,
    lostDailyDays: envInteger("STREAK_LOST_DAILY_DAYS", 4, 3, 5),
    lostWeeklyIntervalDays: envInteger(
      "STREAK_LOST_WEEKLY_INTERVAL_DAYS",
      7,
      7,
      14,
    ),
    lostMaxDays: envInteger("STREAK_LOST_MAX_DAYS", 28, 14, 56),
  };
}

async function getPlanDetails(client: ReturnType<typeof serviceClient>, userId: string) {
  const { data: plan, error: planError } = await client
    .from("plano_estudos")
    .select("id")
    .eq("user_id", userId)
    .in("status", ["active", "expanding"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (planError) throw new Error(`plan_lookup_failed: ${planError.message}`);
  if (!plan) return { lesson: "a próxima aula", course: "" };

  const { data: days, error: daysError } = await client
    .from("plano_dias")
    .select("id, numero_dia")
    .eq("plano_id", plan.id)
    .order("numero_dia", { ascending: true });
  if (daysError) throw new Error(`plan_days_lookup_failed: ${daysError.message}`);
  const dayIds = (days || []).map((day: any) => day.id);
  if (dayIds.length === 0) return { lesson: "a próxima aula", course: "" };

  const { data: items, error: itemsError } = await client
    .from("plano_itens")
    .select("dia_id, aula_id, aula_titulo, curso, tipo, ordem, status")
    .in("dia_id", dayIds)
    .order("ordem", { ascending: true });
  if (itemsError) throw new Error(`plan_items_lookup_failed: ${itemsError.message}`);

  const dayOrder = new Map((days || []).map((day: any) => [day.id, day.numero_dia]));
  const orderedItems = [...(items || [])].sort((a: any, b: any) =>
    (dayOrder.get(a.dia_id) || 0) - (dayOrder.get(b.dia_id) || 0) ||
    a.ordem - b.ordem
  );
  const nextVideo = orderedItems.find((item: any) =>
    item.tipo === "video" && item.status !== "completed"
  );
  const firstItem = orderedItems.find((item: any) => item.tipo === "video");
  const item = nextVideo || firstItem;
  return {
    lesson: item?.aula_titulo || item?.aula_id?.replace(/-/g, " ") || "a próxima aula",
    course: item?.curso || "o teu plano",
  };
}

async function sendToUser(
  client: ReturnType<typeof serviceClient>,
  sender: Awaited<ReturnType<typeof getSender>>,
  vapid: ReturnType<typeof vapidConfig>,
  userId: string,
  payload: ReturnType<typeof buildPushPayload>,
) {
  const { data: subscriptions, error } = await client
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", userId);
  if (error) throw new Error(`subscriptions_lookup_failed: ${error.message}`);

  let sent = 0;
  let failed = 0;
  for (const subscription of (subscriptions || []) as any[]) {
    if (!isSafeEndpoint(subscription.endpoint)) continue;
    const outcome = await sender.send(
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      },
      payload,
      vapid,
      TTL_SECONDS,
    );
    if (outcome.gone) {
      await client.from("push_subscriptions").delete()
        .eq("id", subscription.id).eq("user_id", userId);
    } else if (outcome.error) {
      failed++;
      await client.from("push_subscriptions").update({
        failure_count: 1,
        last_error: outcome.error.slice(0, 500),
        last_failure_at: new Date().toISOString(),
      }).eq("id", subscription.id).eq("user_id", userId);
    } else {
      sent++;
      await client.from("push_subscriptions").update({
        failure_count: 0,
        last_error: null,
        last_success_at: new Date().toISOString(),
      }).eq("id", subscription.id).eq("user_id", userId);
    }
  }
  return { sent, failed };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: HEADERS });
  }
  if (req.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }

  const expectedSecret = Deno.env.get("STREAK_JOB_SECRET");
  if (!expectedSecret) {
    return json({ error: "job_secret_not_configured" }, 500);
  }
  if (req.headers.get("x-streak-job-secret") !== expectedSecret) {
    return json({ error: "unauthorized" }, 401);
  }

  try {
    const client = serviceClient();
    const config = schedulerConfig();
    const now = new Date();
    const [
      { data: streaks, error: streaksError },
      { data: preferences, error: preferencesError },
    ] = await Promise.all([
      client
        .from("user_streaks")
        .select("user_id, current_streak, longest_streak, last_activity_on, last_study_started_at, timezone")
        .gt("current_streak", 0),
      client
        .from("push_preferences")
        .select("user_id, push_enabled, streak_enabled")
        .eq("push_enabled", true)
        .eq("streak_enabled", true),
    ]);
    if (streaksError) throw new Error(`streaks_lookup_failed: ${streaksError.message}`);
    if (preferencesError) throw new Error(`preferences_lookup_failed: ${preferencesError.message}`);

    const candidateIds = (streaks || []).map((row: any) => row.user_id);
    if (candidateIds.length === 0) {
      return json({ ok: true, examined: 0, sent: 0, skipped: 0, failed: 0 });
    }

    const [
      { data: onboardings, error: onboardingError },
      { data: plans, error: plansError },
      { data: profiles, error: profilesError },
      { data: historyRows, error: historyError },
    ] = await Promise.all([
      client.from("onboarding")
        .select("user_id, status, timezone, hora_estudo, objetivo")
        .eq("status", "completed")
        .in("user_id", candidateIds),
      client.from("plano_estudos")
        .select("user_id")
        .in("user_id", candidateIds)
        .in("status", ["active", "expanding"]),
      client.from("profiles")
        .select("id, name, current_course")
        .in("id", candidateIds),
      client.rpc("get_latest_notification_history", {
        p_user_ids: candidateIds,
        p_types: ["streak_near_loss", "streak_lost"],
      }),
    ]);
    if (onboardingError) throw new Error(`onboarding_lookup_failed: ${onboardingError.message}`);
    if (plansError) throw new Error(`plans_lookup_failed: ${plansError.message}`);
    if (profilesError) throw new Error(`profiles_lookup_failed: ${profilesError.message}`);
    if (historyError) throw new Error(`notification_history_failed: ${historyError.message}`);

    const preferencesByUser = new Map(
      (preferences || []).map((row: any) => [row.user_id, row]),
    );
    const onboardingByUser = new Map(
      (onboardings || []).map((row: any) => [row.user_id, row]),
    );
    const activePlanUserIds = new Set((plans || []).map((row: any) => row.user_id));
    const profileByUser = new Map(
      (profiles || []).map((row: any) => [row.id, row]),
    );
    const historyByUser = new Map<string, Record<string, any>>();
    for (const row of historyRows || []) {
      const current = historyByUser.get(row.user_id) || {};
      current[row.tipo] = row;
      historyByUser.set(row.user_id, current);
    }

    const vapid = vapidConfig();
    const sender = await getSender();
    let examined = 0;
    let sent = 0;
    let skipped = 0;
    let failed = 0;

    for (const streak of (streaks || []) as any[]) {
      examined++;
      const preferences = preferencesByUser.get(streak.user_id);
      const onboarding = onboardingByUser.get(streak.user_id);
      if (
        !preferences ||
        !isEligibleStreakRecipient(
          onboarding?.status,
          activePlanUserIds.has(streak.user_id),
        )
      ) {
        skipped++;
        continue;
      }

      const history = historyByUser.get(streak.user_id) || {};
      const decision = selectStreakNotification(
        streak,
        preferences,
        now,
        onboarding.hora_estudo,
        {
          nearLossSentAt: history.streak_near_loss?.sent_at,
          lostSentAt: history.streak_lost?.sent_at,
        },
        config,
      );
      if (!decision) continue;

      let message: { title: string; body: string; url: string };
      if (decision.type === "milestone") {
        const { data: inserted, error: dedupeError } = await client
          .from("streak_notification_deliveries")
          .upsert(
            {
              user_id: streak.user_id,
              notification_type: "milestone",
              day: decision.day,
            },
            { onConflict: "user_id,notification_type,day", ignoreDuplicates: true },
          )
          .select("user_id");
        if (dedupeError) throw new Error(`milestone_dedupe_failed: ${dedupeError.message}`);
        if (!inserted || inserted.length === 0) {
          skipped++;
          continue;
        }
        message = getStreakMessage("milestone", decision.days);
      } else {
        const profile = profileByUser.get(streak.user_id);
        const plan = await getPlanDetails(client, streak.user_id);
        const fullName = typeof profile?.name === "string" ? profile.name.trim() : "";
        const firstName = fullName && fullName.toLowerCase() !== "aluno webstart"
          ? fullName.split(/\s+/)[0]
          : "Olá";
        const selected = selectEngagementMessage(
          decision.type,
          {
            nome: firstName,
            dias_foguinho: decision.days,
            aula_de_hoje: plan.lesson,
            dias_parado: decision.daysInactive,
            curso: plan.course || onboarding.objetivo || profile?.current_course || "o teu plano",
            exercicio: "o próximo passo",
          },
          history[decision.type]?.variante,
        );
        const { data: claimed, error: claimError } = await client.rpc(
          "claim_notification_delivery",
          {
            p_user_id: streak.user_id,
            p_tipo: decision.type,
            p_variante: selected.variant,
            p_dedupe_key: decision.dedupeKey,
          },
        );
        if (claimError) throw new Error(`streak_delivery_claim_failed: ${claimError.message}`);
        if (!claimed) {
          skipped++;
          continue;
        }
        message = selected;
      }

      const category = "streak";
      const payload = buildPushPayload({
        title: message.title,
        body: message.body,
        url: message.url,
        category,
        tag: `streak-${decision.type}-${decision.dedupeKey}`,
      });
      const { error: inboxError } = await client
        .from("in_app_notifications")
        .insert({
          user_id: streak.user_id,
          title: payload.title,
          body: payload.body,
          url: payload.url,
          category,
        });
      if (inboxError) throw new Error(`streak_inbox_failed: ${inboxError.message}`);

      const result = await sendToUser(
        client,
        sender,
        vapid,
        streak.user_id,
        payload,
      );
      sent += result.sent;
      failed += result.failed;
    }

    return json({ ok: true, examined, sent, skipped, failed });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(JSON.stringify({
      level: "error",
      msg: "streak_job_failed",
      error: String(error),
    }));
    return json({ error: "server_error" }, 500);
  }
});
