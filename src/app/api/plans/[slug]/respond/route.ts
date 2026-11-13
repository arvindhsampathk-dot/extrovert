import { after, NextResponse } from "next/server";
import { notifyAnswer } from "@/lib/notify";
import { getStore } from "@/lib/store";
import { guard, ipOf, limited, newId, originOf, toPayload } from "@/lib/server";
import { ensureLocked } from "@/lib/lock";
import { cleanName, derive, isPoll, nameKey, publicReplies } from "@/lib/plan";
import type { Answer } from "@/lib/types";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export const POST = (req: Request, ctx: { params: Promise<{ slug: string }> }) => guard(() => handle(req, ctx));

async function handle(req: Request, ctx: { params: Promise<{ slug: string }> }): Promise<Response> {
  const { slug } = await ctx.params;
  if (limited(`respond:${ipOf(req)}`, 60, 60 * 1000)) return fail("Slow down a little and try again.", 429);

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return fail("Couldn't read that. Try again.");
  }

  const name = cleanName(String(b.name ?? ""));
  const answer = String(b.answer ?? "") as Answer;
  const clientId = String(b.clientId ?? "");
  const slotsIn = Array.isArray(b.slots) ? b.slots.map((s) => String(s)) : null;
  if (!name || name.length > 30) return fail("Add your name, up to 30 characters.");
  if (!["yes", "maybe", "no"].includes(answer)) return fail("Pick yes, maybe or no.");
  if (clientId.length < 8 || clientId.length > 64) return fail("Something went wrong. Refresh and try again.");

  const store = getStore();
  const found = await store.getPlan(slug);
  if (!found) return fail("This plan doesn't exist.", 404);
  const replies = await store.listReplies(found.id);

  // If the deadline has passed on a vote plan, write the winning time down before this answer changes anything.
  const plan = await ensureLocked(store, found, replies);

  const view = derive(plan, publicReplies(replies), Date.now());
  if (view.state === "off") return fail("This plan didn't get enough yeses, so it's closed.", 403);
  if (view.past) return fail("This plan has already started.", 403);

  // On a vote plan an answer is the list of times the person can make.
  let mySlots: string[] | null = null;
  if (isPoll(plan)) {
    const options = plan.slots as string[];
    if (answer === "maybe") return fail("Tick the times you can make, or say you can't make any.");
    if (answer === "yes") {
      const picked = new Set((slotsIn ?? []).map((s) => Date.parse(s)));
      if (picked.size === 0) return fail("Tick at least one time you can make.");
      if ([...picked].some((t) => !options.some((o) => Date.parse(o) === t))) {
        return fail("One of those times isn't part of this plan. Refresh and try again.");
      }
      mySlots = options.filter((o) => picked.has(Date.parse(o)));
      if (plan.locked_slot && !mySlots.some((s) => Date.parse(s) === Date.parse(plan.locked_slot as string))) {
        return fail("This plan is locked to one time. You can only join if you can make that time.");
      }
    } else {
      mySlots = [];
    }
  }

  const key = nameKey(name);
  const mine = replies.find((r) => r.client_id === clientId);
  const sameName = replies.find((r) => r.name_key === key);
  const now = new Date().toISOString();

  if (sameName && sameName.client_id !== clientId) {
    return fail("Someone already used that name. Add your last initial.", 409);
  }

  if (mine) {
    // One seat per device. Changing your answer, or fixing your name, edits the same seat.
    await store.updateReply(mine.id, { name, name_key: key, answer, updated_at: now, slots: mySlots });
  } else {
    await store.insertReply({
      id: newId(),
      plan_id: plan.id,
      name,
      name_key: key,
      answer,
      client_id: clientId,
      updated_at: now,
      slots: mySlots,
    });
  }

  const fresh = await store.listReplies(plan.id);

  // Email the plan maker after the response has gone out, so taps stay fast.
  const prevAnswer = (mine ?? sameName)?.answer ?? null;
  const origin = originOf(req);
  after(() =>
    notifyAnswer({ plan, repliesAfter: fresh, stateBefore: view.state, who: name, answer, prevAnswer, origin }).catch((e) =>
      console.error("notify failed", e),
    ),
  );

  return NextResponse.json(toPayload(plan, fresh, { clientId, manageToken: req.headers.get("x-manage-token") }));
}
