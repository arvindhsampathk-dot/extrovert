import { NextResponse } from "next/server";
import { getStore, type PlanPatch } from "@/lib/store";
import { guard, ipOf, limited, safeEq, toPayload } from "@/lib/server";
import { ensureLocked } from "@/lib/lock";
import { cleanEmail, cleanMapsUrl } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ slug: string }> };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export const GET = (req: Request, ctx: Ctx) => guard(() => read(req, ctx));
export const PATCH = (req: Request, ctx: Ctx) => guard(() => edit(req, ctx));

async function read(req: Request, ctx: Ctx): Promise<Response> {
  const { slug } = await ctx.params;
  const store = getStore();
  const plan = await store.getPlan(slug);
  if (!plan) return fail("This plan doesn't exist.", 404);
  const replies = await store.listReplies(plan.id);
  const current = await ensureLocked(store, plan, replies);
  return NextResponse.json(
    toPayload(current, replies, {
      clientId: req.headers.get("x-client-id"),
      manageToken: req.headers.get("x-manage-token"),
    }),
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** The plan maker adds the details they skipped: place, Maps link, email. */
async function edit(req: Request, ctx: Ctx): Promise<Response> {
  const { slug } = await ctx.params;
  if (limited(`edit:${ipOf(req)}`, 30, 60 * 1000)) return fail("Slow down a little and try again.", 429);

  const store = getStore();
  const plan = await store.getPlan(slug);
  if (!plan) return fail("This plan doesn't exist.", 404);
  const token = req.headers.get("x-manage-token") ?? "";
  if (!token || !safeEq(token, plan.manage_token)) return fail("Only the plan maker can change this.", 403);

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return fail("Couldn't read that. Try again.");
  }

  const patch: PlanPatch = {};
  if (typeof b.place === "string") {
    const place = b.place.trim();
    if (place.length > 80) return fail("Keep the place under 80 characters.");
    patch.place = place || null;
  }
  if (typeof b.placeUrl === "string") {
    const url = cleanMapsUrl(b.placeUrl);
    if (url === null) return fail("That doesn't look like a Google Maps link. Paste the one from Share in Google Maps.");
    patch.place_url = url || null;
  }
  if (typeof b.email === "string" && b.email.trim()) {
    const email = cleanEmail(b.email);
    if (email === null) return fail("That email doesn't look right. Check it and try again.");
    patch.organiser_email = email;
  }
  if (Object.keys(patch).length === 0) return fail("Nothing to change.");

  await store.updatePlan(plan.id, patch);
  const fresh = await store.getPlan(slug);
  const replies = await store.listReplies(plan.id);
  return NextResponse.json(
    toPayload(fresh ?? plan, replies, { clientId: req.headers.get("x-client-id"), manageToken: token }),
  );
}
