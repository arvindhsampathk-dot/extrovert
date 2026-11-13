import { promises as fs } from "fs";
import path from "path";
import type { Plan, Reply } from "./types";

export type PlanPatch = Partial<
  Pick<Plan, "notified_enough" | "notified_lock" | "notified_checkin" | "place" | "place_url" | "organiser_email" | "locked_slot" | "starts_at">
>;

export interface Store {
  createPlan(p: Plan): Promise<Plan>;
  getPlan(slug: string): Promise<Plan | null>;
  updatePlan(id: string, patch: PlanPatch): Promise<void>;
  /** Plans that haven't started yet and still have an email to send. */
  listUpcomingPlans(nowIso: string): Promise<Plan[]>;
  listReplies(planId: string): Promise<Reply[]>;
  insertReply(r: Reply): Promise<Reply>;
  updateReply(id: string, patch: Partial<Pick<Reply, "name" | "name_key" | "answer" | "updated_at" | "slots">>): Promise<void>;
}

/* ---------- Local JSON file (no setup, for development) ---------- */

const FILE = path.join(process.cwd(), ".data", "db.json");

interface Db {
  plans: Plan[];
  replies: Reply[];
}

async function readDb(): Promise<Db> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8")) as Db;
  } catch {
    return { plans: [], replies: [] };
  }
}

async function writeDb(db: Db) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(db, null, 2));
}

const fileStore: Store = {
  async createPlan(p) {
    const db = await readDb();
    db.plans.push(p);
    await writeDb(db);
    return p;
  },
  async getPlan(slug) {
    return (await readDb()).plans.find((p) => p.slug === slug) ?? null;
  },
  async updatePlan(id, patch) {
    const db = await readDb();
    const p = db.plans.find((x) => x.id === id);
    if (p) Object.assign(p, patch);
    await writeDb(db);
  },
  async listUpcomingPlans(nowIso) {
    return (await readDb()).plans.filter(
      (p) => p.starts_at > nowIso && (!p.notified_lock || !p.notified_checkin),
    );
  },
  async listReplies(planId) {
    return (await readDb()).replies.filter((r) => r.plan_id === planId);
  },
  async insertReply(r) {
    const db = await readDb();
    db.replies.push(r);
    await writeDb(db);
    return r;
  },
  async updateReply(id, patch) {
    const db = await readDb();
    const r = db.replies.find((x) => x.id === id);
    if (r) Object.assign(r, patch);
    await writeDb(db);
  },
};

/* ---------- Supabase over plain REST (no SDK needed) ---------- */

function supabaseStore(url: string, key: string): Store {
  const base = `${url.replace(/\/$/, "")}/rest/v1`;
  // Legacy service_role keys are JWTs and go in both headers. The newer sb_secret_ keys
  // are not JWTs, so they only go in apikey.
  const headers: Record<string, string> = {
    apikey: key,
    "Content-Type": "application/json",
  };
  if (!key.startsWith("sb_")) headers.Authorization = `Bearer ${key}`;

  async function call<T>(pathAndQuery: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${base}/${pathAndQuery}`, {
      ...init,
      cache: "no-store",
      headers: { ...headers, ...(init?.headers ?? {}) },
    });
    if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  }

  return {
    async createPlan(p) {
      const { id: _id, created_at: _c, ...row } = p;
      void _id;
      void _c;
      const out = await call<Plan[]>("plans", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(row),
      });
      return out[0];
    },
    async getPlan(slug) {
      const out = await call<Plan[]>(`plans?slug=eq.${encodeURIComponent(slug)}&limit=1`);
      return out[0] ?? null;
    },
    async updatePlan(id, patch) {
      await call(`plans?id=eq.${id}`, { method: "PATCH", body: JSON.stringify(patch) });
    },
    async listUpcomingPlans(nowIso) {
      return call<Plan[]>(
        `plans?starts_at=gt.${encodeURIComponent(nowIso)}&or=(notified_lock.eq.false,notified_checkin.eq.false)`,
      );
    },
    async listReplies(planId) {
      return call<Reply[]>(`responses?plan_id=eq.${planId}&order=updated_at.asc`);
    },
    async insertReply(r) {
      const { id: _id, ...row } = r;
      void _id;
      const out = await call<Reply[]>("responses", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(row),
      });
      return out[0];
    },
    async updateReply(id, patch) {
      await call(`responses?id=eq.${id}`, { method: "PATCH", body: JSON.stringify(patch) });
    },
  };
}

export function getStore(): Store {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (url && key) return supabaseStore(url, key);
  if (process.env.VERCEL) {
    throw new Error("Database isn't connected. Add SUPABASE_URL and SUPABASE_SERVICE_KEY in Vercel's environment variables, then redeploy.");
  }
  return fileStore;
}

export const usingSupabase = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY);
