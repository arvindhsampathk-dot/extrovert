import { randomBytes, randomUUID, timingSafeEqual } from "crypto";
import type { Plan, PlanPayload, Reply } from "./types";

import { NextResponse } from "next/server";

/** Turns any thrown error into a JSON message the page can show, and logs the detail for Vercel. */
export async function guard(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    console.error("API error:", e);
    const msg = e instanceof Error && e.message.startsWith("Database isn't")
      ? e.message
      : e instanceof Error && e.message.startsWith("Supabase ")
        ? "The database rejected that. Check the Supabase URL and key in Vercel, and that the schema was run."
        : "Something broke on our side. Try again in a moment.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export const newSlug =() => randomBytes(9).toString("base64url"); // 12 chars, unguessable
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

export function safeEq(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export const originOf = (req: Request) => process.env.APP_URL?.replace(/\/$/, "") || new URL(req.url).origin;

export function ipOf(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

export function toPayload(
  plan: Plan,
  replies: Reply[],
  opts: { clientId: string | null; manageToken: string | null },
): PlanPayload {
  const isOrganiser = !!opts.manageToken && safeEq(opts.manageToken, plan.manage_token);
  return {
    plan: {
      slug: plan.slug,
      title: plan.title,
      place: plan.place,
      place_url: plan.place_url ?? null,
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
    isOrganiser,
    organiserHasEmail: isOrganiser && !!plan.organiser_email,
    serverNow: new Date().toISOString(),
  };
}
