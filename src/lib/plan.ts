import type { PublicPlan, PublicReply, Reply } from "./types";

export type PlanState = "open" | "enough" | "on" | "off";

export interface SlotTally {
  slot: string;
  count: number;
  names: string[];
}

export interface Derived {
  /** People who count toward the minimum. In a vote plan, those who are free at the leading time. */
  yes: PublicReply[];
  maybe: PublicReply[];
  no: PublicReply[];
  locked: boolean;
  state: PlanState;
  needed: number;
  past: boolean;
  /** True when friends are voting on the day. */
  poll: boolean;
  /** One row per candidate time. Empty for a plan with a single fixed time. */
  tally: SlotTally[];
  /** The leading time, or the locked one. Null for a single-time plan. */
  best: SlotTally | null;
  /** When it happens. For a vote plan that isn't locked yet, this is the earliest option. */
  startsAt: string;
}

const same = (a: string, b: string) => Date.parse(a) === Date.parse(b);

export const isPoll = (plan: Pick<PublicPlan, "slots">) => !!plan.slots && plan.slots.length > 1;

export const publicReplies = (replies: Reply[], clientId: string | null = null): PublicReply[] =>
  replies.map((r) => ({
    name: r.name,
    answer: r.answer,
    updated_at: r.updated_at,
    mine: !!clientId && r.client_id === clientId,
    slots: r.slots ?? null,
  }));

/**
 * All the plan rules live here, as plain code, so the server and the page always agree.
 *
 * One fixed time: yes votes are counted against the minimum.
 * Vote on the day: each yes lists the times that person can do. The time with the most people
 * is the leader (ties go to the earlier time). The minimum is checked against that time.
 * At the deadline the leader is frozen, so a later bail can't quietly switch the day.
 */
export function derive(plan: PublicPlan, replies: PublicReply[], now: number): Derived {
  const byTime = [...replies].sort((a, b) => a.updated_at.localeCompare(b.updated_at));
  const no = byTime.filter((r) => r.answer === "no");
  const locked = now >= Date.parse(plan.deadline);

  if (!isPoll(plan)) {
    const yes = byTime.filter((r) => r.answer === "yes");
    const maybe = byTime.filter((r) => r.answer === "maybe");
    const enough = yes.length >= plan.min_people;
    const state: PlanState = locked ? (enough ? "on" : "off") : enough ? "enough" : "open";
    return {
      yes,
      maybe,
      no,
      locked,
      state,
      needed: Math.max(0, plan.min_people - yes.length),
      past: now >= Date.parse(plan.starts_at),
      poll: false,
      tally: [],
      best: null,
      startsAt: plan.starts_at,
    };
  }

  const slots = [...(plan.slots as string[])].sort((a, b) => Date.parse(a) - Date.parse(b));
  const free = (r: PublicReply, slot: string) => r.answer === "yes" && !!r.slots?.some((s) => same(s, slot));
  const tally: SlotTally[] = slots.map((slot) => {
    const people = byTime.filter((r) => free(r, slot));
    return { slot, count: people.length, names: people.map((p) => p.name) };
  });

  const frozen = plan.locked_slot ? tally.find((t) => same(t.slot, plan.locked_slot as string)) : undefined;
  // Strictly greater, so on a tie the earlier time stays in front.
  const best = frozen ?? tally.reduce((a, b) => (b.count > a.count ? b : a));
  const yes = byTime.filter((r) => free(r, best.slot));
  const enough = best.count >= plan.min_people;
  const state: PlanState = locked ? (enough ? "on" : "off") : enough ? "enough" : "open";

  return {
    yes,
    maybe: [],
    no,
    locked,
    state,
    needed: Math.max(0, plan.min_people - best.count),
    past: locked && enough ? now >= Date.parse(best.slot) : false,
    poll: true,
    tally,
    best,
    startsAt: locked && enough ? best.slot : plan.starts_at,
  };
}

export function nameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}
