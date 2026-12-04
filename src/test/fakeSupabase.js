/**
 * In-memory Supabase double.
 *
 * It is NOT a happy-path mock: it reproduces the behaviours of the real stack
 * that the production code actually depends on, so that tests fail when those
 * behaviours break the app:
 *
 *  - PostgREST `maybeSingle()` semantics: 0 rows -> `{data:null,error:null}`,
 *    >1 rows -> error "JSON object requested, multiple (or no) rows returned"
 *    (code PGRST116). This is what breaks when a query's filter matches two
 *    different `profiles` rows for the same auth user.
 *  - RLS policies from supabase/migrations/003_rls.sql and 015
 *    (`profiles_select_self_or_public`, `learning_own`, `user_is_profile_owner`).
 *  - Foreign keys: `learning_profiles.user_id` -> `profiles.id`, etc. Writing an
 *    unknown profile id fails with PostgreSQL code 23503.
 *  - `link_legacy_profile()` as implemented in migration 011 (copy + never
 *    destructive), because that is what creates the "two profiles rows for one
 *    auth user" state.
 *  - GoTrue-ish `auth` with INITIAL_SESSION / SIGNED_IN / SIGNED_OUT events.
 *  - Realtime channels (`postgres_changes`) that can be driven from tests.
 */

import { computeStreakState } from "../utils/streakRules.js";

const MULTIPLE_ROWS_ERROR = {
  message: "JSON object requested, multiple (or no) rows returned",
  details: "Results contain 2 rows, application/vnd.pgrst.object+json requires 1 row",
  hint: null,
  code: "PGRST116",
};

const NO_ROWS_ERROR = {
  message: "JSON object requested, multiple (or no) rows returned",
  details: "Results contain 0 rows, application/vnd.pgrst.object+json requires 1 row",
  hint: null,
  code: "PGRST116",
};

export function postgrestError(message, code, details = null) {
  return { message, details, hint: null, code };
}

function fkError(table, column, value) {
  return postgrestError(
    `insert or update on table "${table}" violates foreign key constraint "${table}_${column}_fkey"`,
    "23503",
    `Key (${column})=(${value}) is not present in table "profiles".`,
  );
}

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

export const DEFAULT_TABLES = () => ({
  profiles: [],
  learning_profiles: [],
  onboarding: [],
  plano_estudos: [],
  plano_dias: [],
  plano_itens: [],
  email_preferences: [],
  lesson_progress: [],
  quiz_completions: [],
  course_completions: [],
  user_achievements: [],
  xp_transactions: [],
  identity_links: [],
  courses: [],
  modules: [],
  lessons: [],
  achievements: [],
  community_projects: [],
  project_likes: [],
  project_comments: [],
  post_reports: [],
  push_subscriptions: [],
  push_preferences: [],
  push_events: [],
  notificacoes_enviadas: [],
  user_streaks: [],
  streak_notification_deliveries: [],
});

// Defaults espelham a migration 022 (public.get_push_preferences).
const DEFAULT_PUSH_PREFERENCES = {
  push_enabled: false,
  learning_enabled: true,
  streak_enabled: true,
  community_enabled: true,
  comments_enabled: true,
  reminders_enabled: false,
  study_activity_enabled: true,
  exercise_activity_enabled: true,
  reminder_hour: 19,
  reminder_days: [1, 2, 3, 4, 5],
  last_test_sent_at: null,
};

const PUSH_PREFERENCE_KEYS = new Set([
  "push_enabled",
  "learning_enabled",
  "streak_enabled",
  "community_enabled",
  "comments_enabled",
  "reminders_enabled",
  "study_activity_enabled",
  "exercise_activity_enabled",
  "reminder_hour",
  "reminder_days",
]);


// Tables whose `user_id` is a FK to profiles.id (migrations 001 + 007 + 022).
const PROFILE_OWNED_TABLES = new Set([
  "learning_profiles",
  "onboarding",
  "plano_estudos",
  "email_preferences",
  "lesson_progress",
  "quiz_completions",
  "course_completions",
  "user_achievements",
  "xp_transactions",
  "identity_links",
  "push_subscriptions",
  "push_preferences",
  "user_streaks",
  "streak_notification_deliveries",
]);

// ─── Storage (mirror of supabase/migrations/021_post_images.sql) ──────────

export class FakeStorageBucket {
  constructor(name, storage) {
    this.name = name;
    this.storage = storage;
    this.objects = new Map();
  }

  async upload(path, file, options = {}) {
    this.storage.calls.push({ op: "upload", bucket: this.name, path, file, options });
    if (!options.upsert && this.objects.has(path)) {
      return {
        data: null,
        error: postgrestError("The resource already exists", "409"),
      };
    }
    this.objects.set(path, { file, contentType: options.contentType || file?.type || null });
    return { data: { path }, error: null };
  }

  async remove(paths) {
    this.storage.calls.push({ op: "remove", bucket: this.name, paths });
    const list = Array.isArray(paths) ? paths : [paths];
    const removed = [];
    for (const path of list) {
      if (this.objects.delete(path)) removed.push(path);
    }
    return { data: removed.map((name) => ({ name })), error: null };
  }

  async list(prefix = "") {
    this.storage.calls.push({ op: "list", bucket: this.name, prefix });
    const data = [...this.objects.keys()]
      .filter((path) => path.startsWith(prefix))
      .map((name) => ({ name }));
    return { data, error: null };
  }

  getPublicUrl(path) {
    this.storage.calls.push({ op: "getPublicUrl", bucket: this.name, path });
    return {
      data: { publicUrl: `https://test.supabase.co/storage/v1/object/public/${this.name}/${path}` },
      error: null,
    };
  }
}

export class FakeStorage {
  constructor() {
    this.buckets = new Map();
    this.calls = [];
  }

  from(name) {
    if (!this.buckets.has(name)) {
      this.buckets.set(name, new FakeStorageBucket(name, this));
    }
    return this.buckets.get(name);
  }
}

class QueryBuilder {
  constructor(client, table, operation) {
    this.client = client;
    this.table = table;
    this.operation = operation;
    this.filters = [];
    this.orderSpec = null;
    this.limitCount = null;
    this.payload = null;
    this.onConflict = null;
    this.returnSingle = null; // null | 'maybeSingle' | 'single'
  }

  select() {
    if (this.operation === "select") return this;
    this.returning = true;
    return this;
  }

  returningRows(rows) {
    if (!this.returning) return { data: null, error: null, count: rows.length, status: 200 };
    if (this.returnSingle) {
      if (rows.length > 1) return { data: null, error: clone(MULTIPLE_ROWS_ERROR), count: null, status: 406 };
      if (rows.length === 0) {
        return this.returnSingle === "maybeSingle"
          ? { data: null, error: null, count: 0, status: 200 }
          : { data: null, error: clone(NO_ROWS_ERROR), count: null, status: 406 };
      }
      return { data: clone(rows[0]), error: null, count: 1, status: 200, statusText: "OK" };
    }
    return { data: clone(rows), error: null, count: rows.length, status: 200, statusText: "OK" };
  }

  eq(column, value) {
    this.filters.push({ kind: "eq", column, value });
    return this;
  }

  in(column, values) {
    this.filters.push({ kind: "in", column, value: values });
    return this;
  }

  ilike(column, value) {
    this.filters.push({ kind: "ilike", column, value });
    return this;
  }

  not(column, operator, value) {
    this.filters.push({ kind: "not", column, operator, value });
    return this;
  }

  is(column, value) {
    this.filters.push({ kind: "is", column, value });
    return this;
  }

  or(expression) {
    this.filters.push({ kind: "or", expression });
    return this;
  }

  order(column, { ascending = true } = {}) {
    this.orderSpec = { column, ascending };
    return this;
  }

  limit(count) {
    this.limitCount = count;
    return this;
  }

  insert(payload) {
    this.operation = "insert";
    this.payload = payload;
    return this;
  }

  update(payload) {
    this.operation = "update";
    this.payload = payload;
    return this;
  }

  upsert(payload, { onConflict } = {}) {
    this.operation = "upsert";
    this.payload = payload;
    this.onConflict = onConflict;
    return this;
  }

  delete() {
    this.operation = "delete";
    return this;
  }

  maybeSingle() {
    this.returnSingle = "maybeSingle";
    return this;
  }

  single() {
    this.returnSingle = "single";
    return this;
  }

  then(onFulfilled, onRejected) {
    return this.execute().then(onFulfilled, onRejected);
  }

  catch(onRejected) {
    return this.execute().catch(onRejected);
  }

  finally(cb) {
    return this.execute().finally(cb);
  }

  rows() {
    return this.client.db[this.table];
  }

  applyFilters(rows) {
    let out = rows;
    for (const filter of this.filters) {
      out = out.filter((row) => this.matchFilter(row, filter));
    }
    return out;
  }

  matchFilter(row, filter) {
    switch (filter.kind) {
      case "eq":
        return row[filter.column] === filter.value;
      case "in":
        return filter.value.includes(row[filter.column]);
      case "ilike": {
        const actual = String(row[filter.column] ?? "").toLowerCase();
        return actual === String(filter.value).trim().toLowerCase();
      }
      case "is":
        return row[filter.column] === filter.value;
      case "not": {
        if (filter.operator === "is") {
          return filter.value === null
            ? row[filter.column] !== null && row[filter.column] !== undefined
            : row[filter.column] === filter.value;
        }
        return row[filter.column] !== filter.value;
      }
      case "or": {
        // Supports the subset of PostgREST `or` syntax used by the app:
        //   "id.eq.<uuid>,auth_user_id.eq.<uuid>"
        return filter.expression.split(",").some((part) => {
          const [column, operator, ...rest] = part.trim().split(".");
          const value = rest.join(".");
          const actual = row[column];
          if (operator === "eq") return String(actual) === value;
          if (operator === "is") {
            return value === "null" ? actual === null : actual === value;
          }
          if (operator === "neq") return String(actual) !== value;
          return false;
        });
      }
      default:
        return true;
    }
  }

  // ─── RLS (security filters) ────────────────────────────────────────────
  rlsFilter(rows, mode) {
    const uid = this.client.currentUserId();
    const profiles = this.client.db.profiles;
    const isAdmin = this.client.isAdmin();

    if (this.table === "profiles") {
      if (mode === "write") {
        return rows.filter(
          (row) => row.id === uid || row.auth_user_id === uid || isAdmin,
        );
      }
      return rows.filter(
        (row) =>
          row.id === uid ||
          row.auth_user_id === uid ||
          row.is_public === true ||
          isAdmin,
      );
    }

    if (PROFILE_OWNED_TABLES.has(this.table)) {
      const ownerColumn = this.table === "identity_links" ? "auth_uid" : "user_id";
      return rows.filter((row) => {
        if (isAdmin) return true;
        if (row[ownerColumn] === uid) return true;
        const owner = profiles.find((p) => p.id === row[ownerColumn]);
        return Boolean(owner && owner.auth_user_id === uid);
      });
    }

    if (this.table === "project_likes" || this.table === "project_comments") {
      return rows.filter(
        (row) => row.user_id === uid || row.author_id === uid || isAdmin,
      );
    }

    return rows;
  }

  fkCheck(table, row) {
    if (!PROFILE_OWNED_TABLES.has(table)) return null;
    const column = table === "identity_links" ? "auth_uid" : "user_id";
    if (row[column] == null) return null;
    if (table === "identity_links") return null;
    const exists = this.client.db.profiles.some((p) => p.id === row[column]);
    if (!exists) return fkError(table, column, row[column]);
    // FK real (001_initial_schema.sql): lesson_progress.lesson_id → lessons.id.
    if (table === "lesson_progress" && row.lesson_id != null) {
      const lessonExists = this.client.db.lessons.some((l) => l.id === row.lesson_id);
      if (!lessonExists) return fkError(table, "lesson_id", row.lesson_id);
    }
    return null;
  }

  // ─── execution ────────────────────────────────────────────────────────
  async execute() {
    this.client.queries.push({
      table: this.table,
      operation: this.operation,
      filters: clone(this.filters),
    });
    this.client.queryCount = (this.client.queryCount || 0) + 1;
    if (this.table) {
      this.client.queryCountByTable = this.client.queryCountByTable || {};
      this.client.queryCountByTable[this.table] =
        (this.client.queryCountByTable[this.table] || 0) + 1;
    }

    const error = this.client.injectedError || this.client.persistentError;
    if (error) {
      this.client.injectedError = null;
      return { data: null, error, count: null, status: 400, statusText: "Bad Request" };
    }

    switch (this.operation) {
      case "select":
        return this.runSelect();
      case "insert":
        return this.runWrite("insert");
      case "upsert":
        return this.runWrite("upsert");
      case "update":
        return this.runWrite("update");
      case "delete":
        return this.runWrite("delete");
      default:
        return { data: null, error: postgrestError("unsupported operation", "PGRST100") };
    }
  }

  runSelect() {
    let rows = this.rlsFilter(this.applyFilters(this.rows()), "read");

    if (this.orderSpec) {
      const { column, ascending } = this.orderSpec;
      rows = [...rows].sort((a, b) => {
        const av = a[column];
        const bv = b[column];
        if (av === bv) return 0;
        if (av === null || av === undefined) return 1;
        if (bv === null || bv === undefined) return -1;
        return (av > bv ? 1 : -1) * (ascending ? 1 : -1);
      });
    }

    if (this.returnSingle) {
      // PostgREST: `Accept: application/vnd.pgrst.object+json` errors when the
      // result set is not exactly one row.
      if (rows.length > 1) {
        return { data: null, error: clone(MULTIPLE_ROWS_ERROR), count: null, status: 406 };
      }
      if (rows.length === 0) {
        if (this.returnSingle === "maybeSingle") {
          return { data: null, error: null, count: null, status: 200, statusText: "OK" };
        }
        return { data: null, error: clone(NO_ROWS_ERROR), count: null, status: 406 };
      }
      return { data: clone(rows[0]), error: null, count: 1, status: 200, statusText: "OK" };
    }

    if (this.limitCount != null) rows = rows.slice(0, this.limitCount);
    return { data: clone(rows), error: null, count: rows.length, status: 200, statusText: "OK" };
  }

  runWrite(kind) {
    const table = this.table;
    const rows = this.rows();
    const payload = clone(this.payload);

    if (kind === "insert" || kind === "upsert") {
      const incoming = Array.isArray(payload) ? payload : [payload];
      const inserted = [];
      for (const row of incoming) {
        const fk = this.fkCheck(table, row);
        if (fk) return { data: null, error: fk, count: null, status: 409 };

        if (kind === "upsert") {
          const keys = (this.onConflict || "id").split(",").map((k) => k.trim());
          const existingIndex = rows.findIndex((existing) =>
            keys.every((key) => existing[key] === row[key]),
          );
          if (existingIndex >= 0) {
            rows[existingIndex] = { ...rows[existingIndex], ...row };
            inserted.push(rows[existingIndex]);
            continue;
          }
        }

        const duplicate = rows.find((existing) => {
          if (this.onConflict) {
            const keys = this.onConflict.split(",").map((k) => k.trim());
            return keys.every((key) => existing[key] === row[key]);
          }
          // Surrogate PK (profiles.id) or the table's single PK column
          const pkColumns = PRIMARY_KEYS[table];
          if (pkColumns) return pkColumns.every((key) => existing[key] === row[key]);
          return false;
        });

        if (duplicate) {
          return {
            data: null,
            error: postgrestError(
              `duplicate key value violates unique constraint "${table}_pkey"`,
              "23505",
            ),
            count: null,
            status: 409,
          };
        }

        rows.push(row);
        inserted.push(row);
      }
      this.client.emitRealtime(table, "INSERT", inserted);
      if (this.returning) {
        const result = this.returningRows(inserted);
        return { ...result, count: result.count ?? inserted.length };
      }
      return { data: null, error: null, count: inserted.length, status: 201, statusText: "Created" };
    }

    if (kind === "update") {
      // profiles_guard_privileged_columns (supabase/migrations/018): `role`,
      // `is_premium` and `purchased_courses` are not the user's to change,
      // whichever path they take to the table. Without a session (migrations,
      // service_role) or for an admin, the write goes through.
      if (
        table === "profiles" &&
        this.client.currentUserId() !== null &&
        !this.client.isAdmin()
      ) {
        const guarded = ["role", "is_premium", "purchased_courses"].filter(
          (key) => key in payload,
        );
        if (guarded.length > 0) {
          return {
            data: null,
            error: postgrestError(
              "Alteração de campos privilegiados apenas pelo servidor.",
              "42501",
            ),
            count: null,
            status: 403,
          };
        }
      }

      const visible = this.rlsFilter(this.applyFilters(rows), "write");
      if (visible.length === 0) {
        return { data: null, error: null, count: 0, status: 204, statusText: "No Content" };
      }
      const ids = new Set(visible);
      const updated = [];
      for (let i = 0; i < rows.length; i += 1) {
        if (!ids.has(rows[i])) continue;
        const fk = this.fkCheck(table, { ...rows[i], ...payload });
        if (fk) return { data: null, error: fk, count: null, status: 409 };
        rows[i] = { ...rows[i], ...payload };
        updated.push(rows[i]);
      }
      this.client.emitRealtime(table, "UPDATE", updated);
      if (this.returning) return this.returningRows(updated);
      return { data: null, error: null, count: updated.length, status: 200, statusText: "OK" };
    }

    // delete
    const visible = this.rlsFilter(this.applyFilters(rows), "write");
    const ids = new Set(visible);
    let removed = 0;
    for (let i = rows.length - 1; i >= 0; i -= 1) {
      if (ids.has(rows[i])) {
        rows.splice(i, 1);
        removed += 1;
      }
    }
    return { data: null, error: null, count: removed, status: 200, statusText: "OK" };
  }
}

// Primary keys used only to emulate unique-constraint violations.
const PRIMARY_KEYS = {
  profiles: ["id"],
  learning_profiles: ["user_id"],
  email_preferences: ["user_id"],
  identity_links: ["auth_uid"],
  lesson_progress: ["user_id", "lesson_id"],
  quiz_completions: ["user_id", "module_id"],
  course_completions: ["user_id", "course_id"],
  user_achievements: ["user_id", "achievement_id"],
};

class FakeChannel {
  constructor(client, name) {
    this.client = client;
    this.name = name;
    this.bindings = [];
    this.status = "CLOSED";
    this.subscribed = false;
  }

  on(event, filter, callback) {
    this.bindings.push({ event, filter, callback });
    return this;
  }

  subscribe(callback) {
    this.subscribed = true;
    this.status = "SUBSCRIBED";
    if (callback) callback("SUBSCRIBED");
    return this;
  }

  unsubscribe() {
    this.subscribed = false;
    this.status = "CLOSED";
    this.client.channels.delete(this.name);
    return Promise.resolve("ok");
  }
}

class FakeAuth {
  constructor(client) {
    this.client = client;
  }

  getSession() {
    return Promise.resolve({
      data: { session: this.client.session },
      error: null,
    });
  }

  getUser() {
    return Promise.resolve({ data: { user: this.client.session?.user ?? null }, error: null });
  }

  signInWithPassword({ email, password }) {
    const record = this.client.authUsers.find(
      (u) => u.email.toLowerCase() === String(email).toLowerCase(),
    );
    if (!record || record.password !== password) {
      return Promise.resolve({
        data: { user: null, session: null },
        error: {
          name: "AuthApiError",
          message: "Invalid login credentials",
          code: "invalid_credentials",
          status: 400,
        },
      });
    }
    const session = { user: stripPassword(record), access_token: "token", expires_at: 0 };
    this.client.session = session;
    this.client.emitAuth("SIGNED_IN", session);
    return Promise.resolve({ data: { user: session.user, session }, error: null });
  }

  signUp({ email, password, options }) {
    const existing = this.client.authUsers.find(
      (u) => u.email.toLowerCase() === String(email).toLowerCase(),
    );
    if (existing) {
      return Promise.resolve({
        data: { user: null, session: null },
        error: {
          name: "AuthApiError",
          message: "User already registered",
          code: "email_already-in-use",
          status: 422,
        },
      });
    }
    const user = {
      id: crypto.randomUUID(),
      email,
      password,
      user_metadata: { name: options?.data?.name, provider: options?.data?.provider },
      app_metadata: { providers: [options?.data?.provider || "email"] },
    };
    this.client.authUsers.push(user);
    const session = { user: stripPassword(user), access_token: "token", expires_at: 0 };
    this.client.session = session;
    this.client.emitAuth("SIGNED_IN", session);
    return Promise.resolve({ data: { user: session.user, session }, error: null });
  }

  signOut() {
    this.client.session = null;
    this.client.emitAuth("SIGNED_OUT", null);
    return Promise.resolve({ error: null });
  }

  /** GoTrue guarda a senha em claro no duplo; o hash é do servidor, não nos cabe. */
  updateUser({ password } = {}) {
    if (password === undefined) {
      return Promise.resolve({
        data: { user: null },
        error: { name: "AuthApiError", message: "Bad request", status: 400 },
      });
    }
    if (String(password).length < 6) {
      return Promise.resolve({
        data: { user: null },
        error: {
          name: "AuthApiError",
          message: "New password should be at least 6 characters.",
          code: "weak_password",
          status: 422,
        },
      });
    }

    const record = this.client.authUsers.find(
      (u) => u.id === this.client.session?.user?.id,
    );
    if (!record) {
      return Promise.resolve({
        data: { user: null },
        error: { name: "AuthApiError", message: "Auth session missing!", status: 400 },
      });
    }
    record.password = password;
    const session = { user: stripPassword(record), access_token: "token", expires_at: 0 };
    this.client.session = session;
    this.client.emitAuth("USER_UPDATED", session);
    return Promise.resolve({ data: { user: session.user }, error: null });
  }

  signInWithOAuth({ provider }) {
    this.client.lastOAuthProvider = provider;
    return Promise.resolve({ data: { provider, url: "https://oauth.test" }, error: null });
  }

  onAuthStateChange(callback) {
    const entry = { callback };
    this.client.authListeners.add(entry);
    // Supabase emits INITIAL_SESSION right after subscribing, with `null` when
    // there is no persisted session.
    if (this.client.session) {
      callback("INITIAL_SESSION", this.client.session);
    } else {
      callback("INITIAL_SESSION", null);
    }
    return {
      data: {
        subscription: {
          unsubscribe: () => this.client.authListeners.delete(entry),
        },
      },
    };
  }
}

function stripPassword(user) {
  const rest = { ...user };
  delete rest.password;
  return clone(rest);
}

export class FakeSupabase {
  constructor({ tables, authUsers = [], session = null, adminIds = [] } = {}) {
    this.db = tables ? { ...DEFAULT_TABLES(), ...clone(tables) } : DEFAULT_TABLES();
    this.authUsers = clone(authUsers);
    this.session = session;
    this.adminIds = new Set(adminIds);
    this.authListeners = new Set();
    this.channels = new Map();
    this.queries = [];
    this.injectedError = null;
    this.auth = new FakeAuth(this);
    this.storage = new FakeStorage();
    this.lastOAuthProvider = null;
    // Edge Functions (supabase.functions.invoke): resposta configurável por
    // teste, com o mesmo formato { data, error } do supabase-js.
    const client = this;
    this.functions = {
      calls: [],
      responses: {},
      errors: {},
      async invoke(name, options = {}) {
        client.functions.calls.push({ name, body: clone(options.body) });
        if (client.functions.errors[name]) {
          const error = client.functions.errors[name];
          delete client.functions.errors[name];
          return { data: null, error };
        }
        const response = client.functions.responses[name];
        if (typeof response === "function") {
          return { data: clone(await response(options.body)), error: null };
        }
        return { data: clone(response ?? { ok: true }), error: null };
      },
    };
  }

  currentUserId() {
    return this.session?.user?.id ?? null;
  }

  isAdmin() {
    const uid = this.currentUserId();
    if (!uid) return false;
    if (this.adminIds.has(uid)) return true;
    const row = this.db.profiles.find(
      (p) => p.id === uid || p.auth_user_id === uid,
    );
    return row?.role === "admin";
  }

  from(table) {
    if (!Object.prototype.hasOwnProperty.call(this.db, table)) {
      throw new Error(`fake supabase: unknown table "${table}"`);
    }
    return new QueryBuilder(this, table, "select");
  }

  registerStudyActivity({ p_user_id, p_now }) {
    const profile = this.db.profiles.find((p) => p.id === p_user_id);
    if (!profile) {
      return { data: { error: "profile_not_found" }, error: null };
    }

    let row = this.db.user_streaks.find((s) => s.user_id === p_user_id);
    if (!row) {
      row = {
        user_id: p_user_id,
        current_streak: profile.streak || 0,
        longest_streak: profile.streak || 0,
        last_activity_on: profile.last_study_date || null,
        timezone: "Africa/Luanda",
        last_study_started_at: null,
        freezes_available: 0,
        updated_at: new Date().toISOString(),
      };
      this.db.user_streaks.push(row);
    }

    const state = computeStreakState(
      {
        lastActivityOn: row.last_activity_on,
        currentStreak: row.current_streak,
        longestStreak: row.longest_streak,
      },
      p_now ? new Date(p_now) : new Date(),
      row.timezone,
    );

    let xp = profile.xp || 0;
    if (state.changed) {
      row.current_streak = state.currentStreak;
      row.longest_streak = state.longestStreak;
      row.last_activity_on = state.lastActivityOn;
      row.updated_at = new Date().toISOString();
      xp = Math.max(0, xp - state.penaltyXp) + state.bonusXp;
      profile.xp = xp;
      profile.streak = state.currentStreak;
      profile.last_study_date = state.lastActivityOn;
      profile.level = xp >= 5000 ? 10 : xp >= 3000 ? 9 : xp >= 2000 ? 8
        : xp >= 1500 ? 7 : xp >= 1000 ? 6 : xp >= 700 ? 5
        : xp >= 400 ? 4 : xp >= 200 ? 3 : xp >= 50 ? 2 : 1;
    }

    return {
      data: {
        current_streak: state.currentStreak,
        longest_streak: state.longestStreak,
        last_activity_on: state.lastActivityOn,
        changed: state.changed,
        broke: state.broke,
        bonus_xp: state.bonusXp,
        penalty_xp: state.penaltyXp,
        milestone: state.milestone,
        xp,
      },
      error: null,
    };
  }

  registerStudyStarted({ p_user_id }) {
    const profile = this.db.profiles.find((item) => item.id === p_user_id);
    if (!profile) {
      return { data: null, error: postgrestError("profile_not_found", "P0002") };
    }
    let row = this.db.user_streaks.find((item) => item.user_id === p_user_id);
    if (!row) {
      row = {
        user_id: p_user_id,
        current_streak: profile.streak || 0,
        longest_streak: profile.streak || 0,
        last_activity_on: profile.last_study_date || null,
        timezone: "Africa/Luanda",
        last_study_started_at: null,
        freezes_available: 0,
      };
      this.db.user_streaks.push(row);
    }
    row.last_study_started_at = new Date().toISOString();
    return { data: null, error: null };
  }

  enqueueExerciseCompleted({ p_exercise, p_lesson_title, p_course }) {
    const profileId = this.resolveProfileId(this.currentUserId());
    if (!profileId) {
      return { data: null, error: postgrestError("profile_not_found", "42501") };
    }
    const id = `event-${this.db.push_events.length + 1}`;
    this.db.push_events.push({
      id,
      type: "exercise_completed",
      actor_profile_id: profileId,
      payload: {
        exercise: p_exercise,
        lessonTitle: p_lesson_title,
        course: p_course,
      },
    });
    return { data: id, error: null };
  }

  claimNotificationDelivery({
    p_user_id,
    p_tipo,
    p_variante,
    p_dedupe_key,
    p_daily_limit,
    p_window_start,
    p_window_end,
  }) {
    const rows = this.db.notificacoes_enviadas;
    if (rows.some((row) =>
      row.user_id === p_user_id &&
      row.tipo === p_tipo &&
      row.dedupe_key === p_dedupe_key
    )) {
      return { data: false, error: null };
    }

    if (p_tipo === "exercise_activity") {
      const start = Date.parse(p_window_start);
      const end = Date.parse(p_window_end);
      const sentToday = rows.filter((row) =>
        row.user_id === p_user_id &&
        row.tipo === p_tipo &&
        Date.parse(row.enviado_em) >= start &&
        Date.parse(row.enviado_em) < end
      ).length;
      if (sentToday >= p_daily_limit) return { data: false, error: null };
    }

    rows.push({
      user_id: p_user_id,
      tipo: p_tipo,
      variante: p_variante,
      enviado_em: new Date().toISOString(),
      dedupe_key: p_dedupe_key,
    });
    return { data: true, error: null };
  }

  rpc(fnName, args = {}) {
    this.rpcCalls = this.rpcCalls || [];
    this.rpcCalls.push({ fnName, args });
    if (this.rpcErrors && this.rpcErrors[fnName]) {
      const error = this.rpcErrors[fnName];
      delete this.rpcErrors[fnName];
      return Promise.reject(error);
    }
    if (fnName === "update_own_profile") {
      return Promise.resolve(this.updateOwnProfile(args));
    }
    if (fnName === "get_push_preferences") {
      return Promise.resolve(this.getPushPreferences());
    }
    if (fnName === "upsert_push_preferences") {
      return Promise.resolve(this.upsertPushPreferences(args));
    }
    if (fnName === "list_push_devices") {
      return Promise.resolve(this.listPushDevices());
    }
    if (fnName === "get_weekly_ranking") {
      return Promise.resolve(this.getWeeklyRanking(args));
    }
    if (fnName === "mark_app_installed") {
      return Promise.resolve(this.markAppInstalled(args));
    }
    if (fnName === "register_study_activity") {
      return Promise.resolve(this.registerStudyActivity(args));
    }
    if (fnName === "register_study_started") {
      return Promise.resolve(this.registerStudyStarted(args));
    }
    if (fnName === "enqueue_exercise_completed") {
      return Promise.resolve(this.enqueueExerciseCompleted(args));
    }
    if (fnName === "claim_notification_delivery") {
      return Promise.resolve(this.claimNotificationDelivery(args));
    }
    if (fnName !== "link_legacy_profile") {
      return Promise.resolve({ data: null, error: postgrestError(`unknown function ${fnName}`, "42883") });
    }
    return Promise.resolve({ data: this.linkLegacyProfile(args), error: null });
  }

  /**
   * profiles.id real do utilizador (perfis migrados têm id != auth.uid(),
   * ver supabase/migrations/015).
   */
  resolveProfileId(uid) {
    const row = this.db.profiles.find(
      (p) => p.id === uid || p.auth_user_id === uid,
    );
    return row?.id ?? null;
  }

  /** Mirror of public.get_push_preferences (migration 022). */
  getPushPreferences() {
    const uid = this.currentUserId();
    const fail = (message, code) => ({ data: null, error: postgrestError(message, code) });
    if (!uid) return fail("Sessão inválida.", "42501");

    const profileId = this.resolveProfileId(uid);
    if (!profileId) return fail("Sessão inválida.", "42501");

    const row = this.db.push_preferences.find((r) => r.user_id === profileId);
    if (!row) {
      return { data: clone(DEFAULT_PUSH_PREFERENCES), error: null };
    }

    const data = clone(DEFAULT_PUSH_PREFERENCES);
    for (const key of Object.keys(DEFAULT_PUSH_PREFERENCES)) {
      if (row[key] !== undefined) data[key] = row[key];
    }
    return { data, error: null };
  }

  /** Mirror of public.upsert_push_preferences (migration 022). */
  upsertPushPreferences({ p_patch: patch } = {}) {
    const uid = this.currentUserId();
    const fail = (message, code) => ({ data: null, error: postgrestError(message, code) });
    if (!uid) return fail("Sessão inválida.", "42501");

    const profileId = this.resolveProfileId(uid);
    if (!profileId) return fail("Sessão inválida.", "42501");

    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      return fail("Dados inválidos.", "22023");
    }

    for (const key of Object.keys(patch)) {
      if (!PUSH_PREFERENCE_KEYS.has(key)) {
        return fail("Campo não editável pelo utilizador.", "42501");
      }
    }

    for (const key of [
      "push_enabled",
      "learning_enabled",
      "streak_enabled",
      "community_enabled",
      "comments_enabled",
      "reminders_enabled",
      "study_activity_enabled",
      "exercise_activity_enabled",
    ]) {
      if (key in patch && typeof patch[key] !== "boolean") {
        return fail(`Valor inválido para ${key}.`, "22023");
      }
    }
    if ("reminder_hour" in patch) {
      const hour = patch.reminder_hour;
      if (typeof hour !== "number" || hour < 0 || hour > 23) {
        return fail("A hora do lembrete tem de estar entre 0 e 23.", "22023");
      }
    }
    if ("reminder_days" in patch) {
      const days = patch.reminder_days;
      if (!Array.isArray(days)) {
        return fail("Valor inválido para os dias do lembrete.", "22023");
      }
      if (days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
        return fail("Os dias do lembrete têm de estar entre 0 e 6.", "22023");
      }
    }

    const rows = this.db.push_preferences;
    const index = rows.findIndex((row) => row.user_id === profileId);
    const next = { ...(index >= 0 ? rows[index] : {}), ...patch, user_id: profileId };
    if (index >= 0) rows[index] = next;
    else rows.push(next);

    return this.getPushPreferences();
  }

  /**
   * Mirror of public.get_weekly_ranking (migrations 012 + 017 + 027).
   *
   * Calcula pontos por aulas completadas esta semana (10 pts) + streak (2 pts),
   * com empates desfechados por primeira aula da semana e data de registo.
   * Devolve username/photo_url/has_public_profile para a pagina de
   * ranking poder exibir avatar e ligar ao perfil.
   */
  getWeeklyRanking({ p_limit: limitArg = 10 } = {}) {
    const uid = this.currentUserId();
    const now = new Date();
    const day = (now.getUTCDay() + 6) % 7;
    const weekStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - day));
    const weekStartMs = weekStart.getTime();
    const currentProfileId = this.resolveProfileId(uid);

    const rows = this.db.profiles
      .filter((p) => p.is_public || p.id === currentProfileId || p.auth_user_id === uid)
      .map((p) => {
        const completedThisWeek = (this.db.lesson_progress || [])
          .filter((lp) => lp.user_id === p.id && lp.completed)
          .filter((lp) => new Date(lp.completed_at).getTime() >= weekStartMs)
          .map((lp) => lp.lesson_id);
        const lessonsCompleted = new Set(completedThisWeek).size;
        const streak = Number(p.streak) || 0;
        const points = lessonsCompleted * 10 + streak * 2;
        const firstCompletionAt = (this.db.lesson_progress || [])
          .filter((lp) => lp.user_id === p.id && lp.completed && new Date(lp.completed_at).getTime() >= weekStartMs)
          .map((lp) => new Date(lp.completed_at).getTime())
          .sort((a, b) => a - b)[0] ?? null;
        return {
          id: p.id,
          name: p.name,
          username: p.username,
          photo_url: p.photo_url,
          lessonsCompleted,
          streak,
          points,
          firstCompletionAt,
          createdAt: p.created_at ? new Date(p.created_at).getTime() : 0,
          isCurrentUser: p.id === currentProfileId || p.auth_user_id === uid,
          hasName: !this.isIncompleteProfileName(p.name),
          hasPublicProfile: !this.isIncompleteProfileName(p.name) && Boolean(p.is_public),
        };
      })
      .sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.streak !== a.streak) return b.streak - a.streak;
        const af = a.firstCompletionAt ?? Infinity;
        const bf = b.firstCompletionAt ?? Infinity;
        if (af !== bf) return af - bf;
        return a.createdAt - b.createdAt;
      });

    const ranked = rows.map((r, i) => ({ ...r, rank: i + 1 }));
    const limit = Math.max(1, Math.min(Number(limitArg) || 10, 100));
    const selected = ranked.filter((r) => r.rank <= limit || r.isCurrentUser);

    return {
      data: selected.map((r) => ({
        rank: r.rank,
        name: r.hasName ? r.name : 'Aluno anonimo',
        username: r.username,
        photo_url: r.photo_url,
        lessons_completed: r.lessonsCompleted,
        streak: r.streak,
        points: r.points,
        is_current_user: r.isCurrentUser,
        has_public_profile: r.hasPublicProfile,
      })),
      error: null,
    };
  }

  /**
   * Mirror of public.is_incomplete_profile_name (migration 017).
   * name null, vazio/s\u00f3 espa\u00e7os, ou igual ao default hist\u00f3rico
   * 'Aluno WebStart' (case-insensitive, espa\u00e7os colapsados).
   */
  isIncompleteProfileName(name) {
    if (name === null || name === undefined) return true;
    const normalized = String(name).trim().replace(/\s+/g, ' ');
    if (normalized === '') return true;
    return normalized.toLowerCase() === 'aluno webstart';
  }

  /**
   * Mirror of public.mark_app_installed (migration 027).
   * Idempotente: preserva a data e a plataforma da primeira instalação.
   */
  markAppInstalled({ p_platform: platform } = {}) {
    const uid = this.currentUserId();
    if (!uid) {
      return { data: null, error: postgrestError("Sessão inválida.", "42501") };
    }

    const rows = this.db.profiles.filter(
      (row) => row.id === uid || row.auth_user_id === uid,
    );
    if (rows.length === 0) {
      return {
        data: null,
        error: postgrestError("Perfil do utilizador não encontrado.", "P0002"),
      };
    }

    for (const row of rows) {
      row.app_installed = true;
      row.app_installed_at = row.app_installed_at || new Date().toISOString();
      row.app_installed_platform = row.app_installed_platform || platform || null;
    }

    this.emitRealtime("profiles", "UPDATE", rows.map(clone));
    return { data: null, error: null };
  }

  /** Mirror of public.list_push_devices (migration 022): só metadados. */
  listPushDevices() {
    const uid = this.currentUserId();
    const fail = (message, code) => ({ data: null, error: postgrestError(message, code) });
    if (!uid) return fail("Sessão inválida.", "42501");

    const profileId = this.resolveProfileId(uid);
    if (!profileId) return fail("Sessão inválida.", "42501");

    const devices = this.db.push_subscriptions
      .filter((row) => row.user_id === profileId)
      .map((row) => ({
        id: row.id,
        platform: row.platform,
        user_agent: row.user_agent,
        created_at: row.created_at,
        last_success_at: row.last_success_at,
        last_failure_at: row.last_failure_at,
        failure_count: row.failure_count,
      }));

    return { data: devices, error: null };
  }

  /**
   * Mirror of public.update_own_profile (supabase/migrations/018).
   *
   * The point of the fake is that the SERVER rules are enforced here too: a
   * test that tries to sneak `role` through the service must fail because the
   * RPC refuses it, not because the client filtered it out.
   */
  updateOwnProfile({ p_patch: patch } = {}) {
    const uid = this.currentUserId();
    const fail = (message, code) => ({ data: null, error: postgrestError(message, code) });

    if (!uid) return fail("Sessão inválida.", "42501");
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      return fail("Dados inválidos.", "22023");
    }

    const allowed = new Set([
      "name",
      "bio",
      "is_public",
      "github_url",
      "portfolio_url",
      "linkedin_url",
      "twitter_url",
      "instagram_url",
      "website_url",
    ]);
    const rejected = Object.keys(patch).filter((key) => !allowed.has(key));
    if (rejected.length > 0) {
      return fail(`Campo não editável pelo utilizador: ${rejected.join(", ")}`, "42501");
    }

    const row = this.db.profiles.find(
      (p) => p.id === uid || p.auth_user_id === uid,
    );
    if (!row) return fail("Perfil do utilizador não encontrado.", "P0002");

    const update = {};
    for (const [key, value] of Object.entries(patch)) {
      if (key === "name") {
        const name = String(value ?? "").trim();
        if (name.length < 2 || name.length > 60) {
          return fail("O nome tem de ter entre 2 e 60 caracteres.", "22023");
        }
        if (/^aluno\s+webstart$/i.test(name)) {
          return fail("Escolhe um nome próprio para apareceres na classificação.", "22023");
        }
        update.name = name;
        continue;
      }

      if (key === "bio") {
        const bio = String(value ?? "").trim();
        if (bio.length > 500) {
          return fail("A bio não pode ter mais de 500 caracteres.", "22023");
        }
        update.bio = bio || null;
        continue;
      }

      if (key === "is_public") {
        if (typeof value !== "boolean") {
          return fail("Valor inválido para a visibilidade do perfil.", "22023");
        }
        update.is_public = value;
        continue;
      }

      const url = value === null || value === undefined ? null : String(value).trim();
      if (url) {
        if (url.length > 300) return fail("URL demasiado longa.", "22023");
        if (!/^https?:\/\/\S+$/i.test(url)) {
          return fail("URL inválida. Exemplo: https://github.com/utilizador", "22023");
        }
      }
      update[key] = url || null;
    }

    if (Object.keys(update).length === 0) return { data: [clone(row)], error: null };

    // RLS + the privileged-columns trigger: the same guard the real database
    // has (018). Reaching `role` here is an escalation attempt, not a form bug.
    if (!this.isAdmin()) {
      for (const key of ["role", "is_premium", "purchased_courses"]) {
        if (key in update) {
          return fail("Alteração de campos privilegiados apenas pelo servidor.", "42501");
        }
      }
    }

    Object.assign(row, update);
    this.emitRealtime("profiles", "UPDATE", [clone(row)]);
    return { data: [clone(row)], error: null };
  }

  /**
   * Mirror of public.link_legacy_profile (supabase/migrations/011_*.sql).
   * Copy + never destructive; creates the "work profile" row at p_auth_uid.
   */
  linkLegacyProfile({ p_auth_uid: pAuthUid, p_firebase_uid: pFirebaseUid }) {
    const db = this.db;
    let legacy = null;

    if (pFirebaseUid) {
      legacy = db.profiles.find((p) => p.legacy_firebase_uid === pFirebaseUid) ?? null;
    }

    if (!legacy) {
      const authUser = this.authUsers.find((u) => u.id === pAuthUid);
      const email = authUser?.email;
      if (email) {
        const candidates = db.profiles
          .filter((p) => p.id !== pAuthUid && String(p.email || "").toLowerCase() === email.toLowerCase())
          .sort((a, b) => {
            if ((b.xp || 0) !== (a.xp || 0)) return (b.xp || 0) - (a.xp || 0);
            return String(a.created_at || "").localeCompare(String(b.created_at || ""));
          });
        legacy = candidates[0] ?? null;
      }
    }

    if (!legacy) return pAuthUid;
    if (legacy.auth_user_id && legacy.auth_user_id !== pAuthUid) return pAuthUid;

    let username = legacy.username;
    if (
      username &&
      db.profiles.some((p) => p.username === username && p.id !== pAuthUid)
    ) {
      username = `${username.slice(0, 80)}-${pAuthUid.replace(/-/g, "").slice(0, 8)}`;
    }

    const copy = {
      ...clone(legacy),
      id: pAuthUid,
      legacy_firebase_uid: null,
      username,
      auth_user_id: null,
      last_login: new Date().toISOString(),
    };

    const existing = db.profiles.find((p) => p.id === pAuthUid);
    if (existing) {
      const isEmptyWorkProfile =
        (existing.xp || 0) === 0 &&
        (existing.completed_lessons || []).length === 0 &&
        (existing.completed_courses || []).length === 0;
      if (isEmptyWorkProfile) {
        Object.assign(existing, copy);
      }
    } else {
      db.profiles.push(copy);
    }

    for (const [table, keys] of [
      ["lesson_progress", ["lesson_id"]],
      ["quiz_completions", ["module_id"]],
      ["course_completions", ["course_id"]],
      ["user_achievements", ["achievement_id"]],
      ["learning_profiles", []],
      ["email_preferences", []],
    ]) {
      for (const child of db[table].filter((row) => row.user_id === legacy.id)) {
        const alreadyThere = db[table].some((row) =>
          keys.every((key) => row[key] === child[key]),
        );
        if (alreadyThere) continue;
        db[table].push({ ...clone(child), user_id: pAuthUid });
      }
    }

    const legacyRow = db.profiles.find((p) => p.id === legacy.id);
    if (legacyRow && !legacyRow.auth_user_id) legacyRow.auth_user_id = pAuthUid;

    const link = db.identity_links.find((row) => row.auth_uid === pAuthUid);
    if (link) {
      link.source_profile_id = legacy.id;
      link.legacy_firebase_uid = legacyRow?.legacy_firebase_uid ?? null;
    } else {
      db.identity_links.push({
        auth_uid: pAuthUid,
        source_profile_id: legacy.id,
        legacy_firebase_uid: legacyRow?.legacy_firebase_uid ?? null,
        match_source: pFirebaseUid ? "firebase_uid" : "email",
      });
    }

    return pAuthUid;
  }

  channel(name) {
    const existing = this.channels.get(name);
    if (existing) return existing;
    const channel = new FakeChannel(this, name);
    this.channels.set(name, channel);
    return channel;
  }

  removeChannel(channel) {
    this.channels.delete(channel?.name);
    return Promise.resolve("ok");
  }

  emitAuth(event, session) {
    for (const { callback } of this.authListeners) callback(event, session);
  }

  emitRealtime(table, event, rows) {
    for (const channel of this.channels.values()) {
      if (!channel.subscribed) continue;
      for (const binding of channel.bindings) {
        if (binding.event !== "postgres_changes") continue;
        if (binding.filter?.schema && binding.filter.schema !== "public") continue;
        if (binding.filter?.table && binding.filter.table !== table) continue;
        for (const row of rows) {
          if (binding.filter?.filter) {
            const [column, operator, value] = binding.filter.filter.split(/[=.]+/);
            if (operator === "eq" && String(row[column]) !== value) continue;
          }
          binding.callback({ eventType: event.toLowerCase(), new: row, old: {}, table });
        }
      }
    }
  }

  // ─── test helpers ──────────────────────────────────────────────────────
  /** One-shot error: the next query fails, later ones succeed. */
  injectError(error) {
    this.injectedError = error;
  }

  /** Persistent outage: every query fails until cleared. */
  setError(error) {
    this.persistentError = error;
  }

  clearError() {
    this.persistentError = null;
    this.injectedError = null;
  }

  failRpc(fnName, error) {
    this.rpcErrors = this.rpcErrors || {};
    this.rpcErrors[fnName] = error;
  }

  setSession(user) {
    this.session = user ? { user, access_token: "token" } : null;
  }

  profileById(id) {
    return this.db.profiles.find((p) => p.id === id) ?? null;
  }

  /** Total de queries executadas (todas as tabelas). */
  queriesRun() {
    return this.queryCount || 0;
  }

  /** Queries executadas contra uma tabela específica. */
  queriesOn(table) {
    return this.queryCountByTable?.[table] || 0;
  }
}

export function createFakeSupabase(options) {
  return new FakeSupabase(options);
}

export function makeAuthUser({ id, email, password = "senha123", name, provider = "email" }) {
  return {
    id,
    email,
    password,
    user_metadata: { name, provider },
    app_metadata: { providers: [provider] },
  };
}

export function makeProfile(overrides = {}) {
  const id = overrides.id || crypto.randomUUID();
  return {
    id,
    legacy_firebase_uid: null,
    auth_user_id: null,
    name: "Aluna Teste",
    username: `aluna${id.slice(0, 6)}`,
    email: "aluna@webstart.test",
    provider: "email",
    role: "student",
    photo_url: null,
    xp: 0,
    level: 1,
    streak: 0,
    last_study_date: null,
    completed_exercises: 0,
    completed_projects: 0,
    current_course: null,
    current_lesson: null,
    total_study_time: 0,
    is_public: true,
    first_steps_done: false,
    app_installed: false,
    app_installed_at: null,
    app_installed_platform: null,
    created_at: "2024-01-01T00:00:00.000Z",
    last_login: null,
    welcome_email_sent: false,
    welcome_email_sent_at: null,
    last_reactivation_email: null,
    certificates: [],
    is_premium: false,
    purchased_courses: [],
    completed_lessons: [],
    completed_courses: [],
    completed_quizzes: [],
    github_url: null,
    portfolio_url: null,
    linkedin_url: null,
    twitter_url: null,
    instagram_url: null,
    website_url: null,
    bio: null,
    updated_at: "2024-01-01T00:00:00.000Z",
    ...overrides,
  };
}

export function learningProfileRow(
  userId,
  { completed = true, assessment = {}, roadmap = {}, metadataCompleted, metadata } = {},
) {
  const resolvedMetadataCompleted =
    metadataCompleted === undefined ? completed : metadataCompleted;
  return {
    user_id: userId,
    assessment,
    roadmap,
    metadata:
      metadata ??
      (resolvedMetadataCompleted
        ? {
            completed: true,
            version: 1,
            source: "signup",
            createdAt: "2024-05-01T00:00:00.000Z",
            updatedAt: "2024-05-01T00:00:00.000Z",
          }
        : { completed: false, version: 1, source: "signup" }),
    // Canonical column declared in 001_initial_schema.sql
    completed,
    source: "signup",
    created_at: "2024-05-01T00:00:00.000Z",
    updated_at: "2024-05-01T00:00:00.000Z",
  };
}
