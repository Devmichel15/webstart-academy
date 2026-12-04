// -----------------------------------------------------------------------------
// push-dispatch — dispara notificações push por ação (outbox)
// -----------------------------------------------------------------------------

import {
  CATEGORY_PREFERENCE,
  buildPushPayload,
  isSafeEndpoint,
  json,
  options,
  readJson,
  serviceClient,
  vapidConfig,
} from "../_shared/push.ts";
import { getSender } from "../_shared/sender.ts";
import { selectNotificationMessage } from "../_shared/notificationMessages.ts";
import { selectEngagementMessage } from "../_shared/engagementMessages.ts";
import { dispatchWithClaim } from "../_shared/notificationDelivery.ts";
import {
  localDayKey,
  localDayWindow,
  normalizeTimeZone,
} from "../_shared/streakScheduling.ts";

const TTL_SECONDS = 82_800;
const THROTTLE_LESSON_COMPLETED_MINUTES = 120; // 2 horas
const THROTTLE_NEW_POST_MINUTES = 30; // 30 minutos
const PROFILE_LOOKUP_BATCH_SIZE = 100;

function exerciseDailyLimit() {
  const raw = Deno.env.get("EXERCISE_PUSH_DAILY_LIMIT");
  if (!raw) return 1;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 2) {
    throw new Error("EXERCISE_PUSH_DAILY_LIMIT must be 1 or 2.");
  }
  return value;
}

async function dispatchExerciseCompletion(client: ReturnType<typeof serviceClient>, event: any) {
  const { data: candidates, error: candidateError } = await client
    .from("push_preferences")
    .select("user_id, push_enabled, exercise_activity_enabled")
    .eq("push_enabled", true)
    .eq("exercise_activity_enabled", true);
  if (candidateError) throw new Error(`exercise_candidates_failed: ${candidateError.message}`);

  const eligible = (candidates || []).filter((row: any) =>
    row.user_id !== event.actor_profile_id
  );
  if (eligible.length === 0) return { sent: 0, skipped: 0, failed: 0 };

  const userIds = eligible.map((row: any) => row.user_id);
  const [
    { data: onboardings, error: onboardingError },
    { data: profiles, error: profileError },
    { data: streaks, error: streakError },
    { data: subscriptions, error: subscriptionError },
    { data: historyRows, error: historyError },
  ] = await Promise.all([
    client.from("onboarding").select("user_id, timezone").eq("status", "completed").in("user_id", userIds),
    client.from("profiles").select("id, name, last_study_date").in("id", userIds),
    client.from("user_streaks").select("user_id, last_activity_on, last_study_started_at, timezone").in("user_id", userIds),
    client.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth, platform").in("user_id", userIds),
    client.rpc("get_latest_notification_history", {
      p_user_ids: userIds,
      p_types: ["exercise_activity"],
    }),
  ]);
  if (onboardingError) throw new Error(`exercise_onboarding_failed: ${onboardingError.message}`);
  if (profileError) throw new Error(`exercise_profiles_failed: ${profileError.message}`);
  if (streakError) throw new Error(`exercise_streaks_failed: ${streakError.message}`);
  if (subscriptionError) throw new Error(`exercise_subscriptions_failed: ${subscriptionError.message}`);
  if (historyError) throw new Error(`exercise_history_failed: ${historyError.message}`);

  const onboardingByUser = new Map((onboardings || []).map((row: any) => [row.user_id, row]));
  const profileByUser = new Map((profiles || []).map((row: any) => [row.id, row]));
  const streakByUser = new Map((streaks || []).map((row: any) => [row.user_id, row]));
  const subscriptionsByUser = new Map<string, any[]>();
  for (const subscription of subscriptions || []) {
    const list = subscriptionsByUser.get(subscription.user_id) || [];
    list.push(subscription);
    subscriptionsByUser.set(subscription.user_id, list);
  }
  const latestHistory = new Map<string, any>(
    (historyRows || []).map((row: any) => [row.user_id, row]),
  );

  const actorResult = event.actor_profile_id
    ? await client.from("profiles").select("name").eq("id", event.actor_profile_id).maybeSingle()
    : { data: null, error: null };
  if (actorResult.error) throw new Error(`exercise_actor_failed: ${actorResult.error.message}`);
  const actorFullName = typeof actorResult.data?.name === "string"
    ? actorResult.data.name.trim()
    : "";
  const actorName = actorFullName && actorFullName.toLowerCase() !== "aluno webstart"
    ? actorFullName.split(/\s+/)[0]
    : "um colega";
  const dailyLimit = exerciseDailyLimit();
  const vapid = vapidConfig();
  const sender = await getSender();
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const candidate of eligible as any[]) {
    const onboarding = onboardingByUser.get(candidate.user_id);
    if (!onboarding) {
      skipped++;
      continue;
    }

    const timezone = normalizeTimeZone(
      onboarding.timezone || streakByUser.get(candidate.user_id)?.timezone,
    );
    const window = localDayWindow(new Date(), timezone);
    const streak = streakByUser.get(candidate.user_id);
    const profile = profileByUser.get(candidate.user_id);
    const startedAt = streak?.last_study_started_at;
    const lastStudiedDay = startedAt
      ? localDayKey(new Date(startedAt), timezone)
      : streak?.last_activity_on || profile?.last_study_date;
    if (lastStudiedDay === window.day) {
      skipped++;
      continue;
    }

    const userSubscriptions = (subscriptionsByUser.get(candidate.user_id) || [])
      .filter((subscription) => isSafeEndpoint(subscription.endpoint));
    if (userSubscriptions.length === 0) {
      skipped++;
      continue;
    }

    const previous = latestHistory.get(candidate.user_id);
    const message = selectEngagementMessage(
      "exercise_activity",
      {
        nome: profile?.name?.trim() &&
          profile.name.trim().toLowerCase() !== "aluno webstart"
          ? profile.name.trim().split(/\s+/)[0]
          : "Olá",
        colega: actorName,
        exercicio: event.payload?.exercise || "um exercício",
        curso: event.payload?.course || "Web",
        aula_de_hoje: event.payload?.lessonTitle || "a próxima aula",
        dias_foguinho: streak?.current_streak || 0,
        dias_parado: 0,
      },
      previous?.variante,
    );
    const claimed = await dispatchWithClaim(
      () => client.rpc("claim_notification_delivery", {
        p_user_id: candidate.user_id,
        p_tipo: "exercise_activity",
        p_variante: message.variant,
        p_dedupe_key: event.id,
        p_window_key: window.day,
        p_daily_limit: dailyLimit,
        p_window_start: window.start,
        p_window_end: window.end,
      }),
      async () => {
        const payload = buildPushPayload({
          title: message.title,
          body: message.body,
          url: message.url,
          category: "exercise_activity",
          tag: `exercise-${event.id}`,
        });
        const { error: inboxError } = await client.from("in_app_notifications").upsert(
          {
            user_id: candidate.user_id,
            source_event_id: event.id,
            title: payload.title,
            body: payload.body,
            url: payload.url,
            category: payload.category,
          },
          { onConflict: "user_id,source_event_id", ignoreDuplicates: true },
        );
        if (inboxError) throw new Error(`exercise_inbox_failed: ${inboxError.message}`);

        for (const subscription of userSubscriptions) {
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
              .eq("id", subscription.id).eq("user_id", candidate.user_id);
          } else if (outcome.error) {
            failed++;
            await client.from("push_subscriptions").update({
              failure_count: 1,
              last_error: outcome.error.slice(0, 500),
              last_failure_at: new Date().toISOString(),
            }).eq("id", subscription.id);
          } else {
            sent++;
            await client.from("push_subscriptions").update({
              failure_count: 0,
              last_error: null,
              last_success_at: new Date().toISOString(),
            }).eq("id", subscription.id);
          }
        }
      },
    );
    if (!claimed) {
      skipped++;
      continue;
    }
  }

  return { sent, skipped, failed };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return options();
  if (req.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }

  try {
    const secret = req.headers.get("x-push-dispatch-secret") || "";
    if (!secret) {
      return json({ error: "unauthorized" }, 401);
    }

    const expectedSecret = Deno.env.get("PUSH_DISPATCH_SECRET") || "";
    if (!expectedSecret || secret !== expectedSecret) {
      return json({ error: "unauthorized" }, 401);
    }

    const body = await readJson(req);
    const eventId = typeof body.event_id === "string" ? body.event_id : "";

    if (!eventId) {
      return json({ error: "invalid_request" }, 400);
    }

    const client = serviceClient();

    const { data: event, error: eventError } = await client
      .from("push_events")
      .select("*")
      .eq("id", eventId)
      .is("processed_at", null)
      .maybeSingle();

    if (eventError) {
      console.error(JSON.stringify({ level: "error", msg: "event_fetch_failed", eventId }));
      return json({ error: "server_error" }, 500);
    }

    if (!event) {
      return json({ ok: true, message: "event_not_found_or_processed" });
    }

    if (event.type === "exercise_completed") {
      const result = await dispatchExerciseCompletion(client, event);
      const { error: processedError } = await client
        .from("push_events")
        .update({ processed_at: new Date().toISOString() })
        .eq("id", eventId)
        .is("processed_at", null);
      if (processedError) throw new Error(`exercise_event_ack_failed: ${processedError.message}`);
      return json({ ok: true, ...result });
    }

    let actorName = "Alguém";
    if (event.actor_profile_id) {
      const { data: actor } = await client
        .from("profiles")
        .select("name, username")
        .eq("id", event.actor_profile_id)
        .maybeSingle();

      if (actor?.name && actor.name.trim() && actor.name.trim().toLowerCase() !== "aluno webstart") {
        const first = actor.name.trim().split(/\s+/)[0];
        if (first) actorName = first;
      } else if (actor?.username && actor.username.trim()) {
        actorName = actor.username.trim();
      }
    }

    let category = "study_activity";
    let throttleMinutes = THROTTLE_LESSON_COMPLETED_MINUTES;
    let messageCategory = "motivation";
    let messageContext: string | undefined;
    let notificationUrl = "/";
    let notificationTag = `webstart-${category}`;
    const messageVariables: Record<string, unknown> = {};

    if (event.type === "new_post") {
      category = "community";
      messageCategory = "community";
      messageContext = "new_post";
      messageVariables.actorName = actorName;
      notificationTag = "webstart-community";
      throttleMinutes = THROTTLE_NEW_POST_MINUTES;
    } else if (event.type === "project_liked") {
      category = "community";
      messageCategory = "community";
      messageContext = "project_liked";
      messageVariables.actorName = actorName;
      notificationTag = `webstart-like-${event.id}`;
      throttleMinutes = 0;
    } else if (event.type === "project_commented") {
      category = "comments";
      messageCategory = "comments";
      messageContext = "project_commented";
      messageVariables.actorName = actorName;
      notificationTag = `webstart-comment-${event.id}`;
      throttleMinutes = 0;
    } else if (event.type === "lesson_completed") {
      category = "study_activity";
      messageCategory = "motivation";
      messageContext = "lesson_completed";
      messageVariables.actorName = actorName;
      notificationUrl = "/dashboard";
      notificationTag = "webstart-study";
      throttleMinutes = THROTTLE_LESSON_COMPLETED_MINUTES;
    } else {
      await client.from("push_events").update({ processed_at: new Date().toISOString() }).eq("id", eventId);
      return json({ ok: true, message: "unknown_event_type" });
    }

    const { data: candidates, error: candError } = await client
      .from("push_preferences")
      .select("user_id, push_enabled, learning_enabled, streak_enabled, community_enabled, comments_enabled, reminders_enabled, study_activity_enabled")
      .eq("push_enabled", true);

    if (candError) {
      console.error(JSON.stringify({ level: "error", msg: "candidates_fetch_failed", eventId }));
      return json({ error: "server_error" }, 500);
    }

    const preferenceColumn = CATEGORY_PREFERENCE[category as keyof typeof CATEGORY_PREFERENCE];
    const eligible = (candidates || []).filter((p: any) => {
      if (!preferenceColumn) return false;
      if (p[preferenceColumn] === false) return false;
      if (event.actor_profile_id && p.user_id === event.actor_profile_id) return false;
      return true;
    });

    const recipientNames = new Map<string, string>();
    for (let offset = 0; offset < eligible.length; offset += PROFILE_LOOKUP_BATCH_SIZE) {
      const batch = eligible.slice(offset, offset + PROFILE_LOOKUP_BATCH_SIZE);
      const { data: profiles, error: profilesError } = await client
        .from("profiles")
        .select("id, name")
        .in("id", batch.map((pref: any) => pref.user_id));

      if (profilesError) {
        console.error(JSON.stringify({
          level: "error",
          msg: "recipient_profiles_fetch_failed",
          eventId,
        }));
        return json({ error: "server_error" }, 500);
      }

      for (const profile of profiles || []) {
        const name = typeof profile.name === "string" ? profile.name.trim() : "";
        if (name && name.toLowerCase() !== "aluno webstart") {
          recipientNames.set(profile.id, name.split(/\s+/)[0]);
        }
      }
    }

    console.log(JSON.stringify({
      level: "info",
      msg: "dispatch_start",
      eventId,
      type: event.type,
      eligibleCount: eligible.length,
      actorExcluded: true
    }));

    const vapid = vapidConfig();
    const sender = await getSender();
    let totalSent = 0;
    let totalFailed = 0;

    for (const pref of eligible as any[]) {
      if (throttleMinutes > 0) {
        const { data: throttle } = await client
          .from("push_throttle")
          .select("last_sent_at")
          .eq("user_id", pref.user_id)
          .eq("category", category)
          .maybeSingle();

        if (throttle?.last_sent_at) {
          const elapsedMinutes = (Date.now() - new Date(throttle.last_sent_at).getTime()) / 60000;
          if (elapsedMinutes < throttleMinutes) {
            continue;
          }
        }
      }

      const { data: previousNotification, error: previousNotificationError } =
        await client
          .from("in_app_notifications")
          .select("title, body")
          .eq("user_id", pref.user_id)
          .neq("source_event_id", eventId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

      if (previousNotificationError) {
        console.error(JSON.stringify({
          level: "error",
          msg: "previous_notification_fetch_failed",
          eventId,
          userId: pref.user_id,
        }));
        return json({ error: "server_error" }, 500);
      }

      const message = selectNotificationMessage(messageCategory, {
        context: messageContext,
        previousMessage: previousNotification,
        variables: {
          ...messageVariables,
          name: recipientNames.get(pref.user_id),
        },
      });
      const notificationPayload = buildPushPayload({
        title: message.title,
        body: message.body,
        url: notificationUrl,
        category,
        tag: notificationTag,
      });

      const { error: inboxError } = await client
        .from("in_app_notifications")
        .upsert(
          {
            user_id: pref.user_id,
            source_event_id: eventId,
            title: notificationPayload.title,
            body: notificationPayload.body,
            url: notificationPayload.url,
            category,
          },
          {
            onConflict: "user_id,source_event_id",
            ignoreDuplicates: true,
          },
        );

      if (inboxError) {
        console.error(JSON.stringify({
          level: "error",
          msg: "inbox_notification_save_failed",
          eventId,
          userId: pref.user_id,
        }));
        return json({ error: "server_error" }, 500);
      }

      const { data: subscriptions } = await client
        .from("push_subscriptions")
        .select("id, endpoint, p256dh, auth, platform")
        .eq("user_id", pref.user_id);

      if (!subscriptions || subscriptions.length === 0) {
        continue;
      }

      let userSent = 0;

      for (const subscription of subscriptions as any[]) {
        if (!isSafeEndpoint(subscription.endpoint)) {
          continue;
        }

        const outcome = await sender.send(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          notificationPayload,
          vapid,
          TTL_SECONDS,
        );

        if (outcome.gone) {
          await client
            .from("push_subscriptions")
            .delete()
            .eq("id", subscription.id)
            .eq("user_id", pref.user_id);
        } else if (outcome.error) {
          await client
            .from("push_subscriptions")
            .update({
              failure_count: 1,
              last_error: outcome.error.slice(0, 500),
              last_failure_at: new Date().toISOString(),
            })
            .eq("id", subscription.id);
          totalFailed++;
        } else {
          await client
            .from("push_subscriptions")
            .update({
              failure_count: 0,
              last_error: null,
              last_success_at: new Date().toISOString(),
            })
            .eq("id", subscription.id);
          userSent++;
          totalSent++;
        }
      }

      if (userSent === 0) {
        const { count } = await client
          .from("push_subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("user_id", pref.user_id);

        if ((count || 0) === 0) {
          await client
            .from("push_preferences")
            .update({ push_enabled: false })
            .eq("user_id", pref.user_id);
          console.log(JSON.stringify({ level: "warn", msg: "user_disabled_all_failed", userId: pref.user_id }));
        }
      }

      if (userSent > 0 && throttleMinutes > 0) {
        await client
          .from("push_throttle")
          .upsert(
            { user_id: pref.user_id, category, last_sent_at: new Date().toISOString() },
            { onConflict: "user_id,category" }
          );
      }
    }

    await client.from("push_events").update({ processed_at: new Date().toISOString() }).eq("id", eventId);

    console.log(JSON.stringify({
      level: "info",
      msg: "dispatch_complete",
      eventId,
      type: event.type,
      sent: totalSent,
      failed: totalFailed
    }));

    return json({ ok: true, sent: totalSent, failed: totalFailed });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error(JSON.stringify({ level: "error", msg: "dispatch_error", error: String(error) }));
    return json({ error: "server_error" }, 500);
  }
});
