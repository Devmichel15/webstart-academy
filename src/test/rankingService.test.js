import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockSupabase } from "./harness.js";
import { makeProfile } from "./fakeSupabase.js";

let fake;
let rankingService;

beforeEach(async () => {
  vi.resetModules();
  fake = mockSupabase();
  rankingService = await import("../services/rankingService.js");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getWeeklyRanking", () => {
  it("requests the weekly RPC and returns the top profiles of this week", async () => {
    const first = makeProfile({ name: "First", username: "first" });
    const second = makeProfile({ name: "Second", username: "second" });
    const hidden = makeProfile({
      name: "Private",
      is_public: false,
      auth_user_id: "99999999-9999-4999-8999-999999999999",
    });

    const now = new Date().toISOString();
    fake.db.profiles.push(first, second, hidden);
    fake.db.lesson_progress.push(
      { user_id: first.id, lesson_id: "l1", completed: true, completed_at: now },
      { user_id: first.id, lesson_id: "l2", completed: true, completed_at: now },
      { user_id: second.id, lesson_id: "l1", completed: true, completed_at: now },
      { user_id: hidden.id, lesson_id: "l1", completed: true, completed_at: now },
    );

    const users = await rankingService.getWeeklyRanking(10);

    expect(users.map((user) => user.name)).toEqual(["First", "Second"]);
    expect(users[0]).toMatchObject({
      rank: 1,
      username: "first",
      lessons_completed: 2,
      points: 20,
      has_public_profile: true,
    });
    expect(fake.rpcCalls.at(-1)).toMatchObject({
      fnName: "get_weekly_ranking",
      args: { p_limit: 10 },
    });
  });

  it("propagates RPC errors", async () => {
    fake.failRpc("get_weekly_ranking", new Error("Database unavailable"));

    await expect(rankingService.getWeeklyRanking()).rejects.toThrow(
      "Database unavailable",
    );
  });
});
