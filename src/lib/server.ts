import { randomBytes, randomUUID } from "crypto";
import type { Plan, PlanPayload, Reply } from "./types";

export const newSlug = () => randomBytes(9).toString("base64url"); // 12 chars, unguessable
export const newToken = () => randomBytes(18).toString("base64url");
export const newId = () => randomUUID();

/** Best-effort limiter. In-memory, so it resets on redeploy and is per instance. */
const hits = new Map<string, number[]>();
export function limited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  return recent.length > max;
}

export function ipOf(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

export function toPayload(
  plan: Plan,
  replies: Reply[],
  opts: { clientId: string | null; manageToken: string | null },
): PlanPayload {
  return {
    plan: {
      slug: plan.slug,
      title: plan.title,
      place: plan.place,
      starts_at: plan.starts_at,
      deadline: plan.deadline,
      min_people: plan.min_people,
      organiser_name: plan.organiser_name,
      from_slug: plan.from_slug,
    },
    replies: replies.map((r) => ({
      name: r.name,
      answer: r.answer,
      updated_at: r.updated_at,
      mine: !!opts.clientId && r.client_id === opts.clientId,
    })),
    isOrganiser: !!opts.manageToken && opts.manageToken === plan.manage_token,
    serverNow: new Date().toISOString(),
  };
}
