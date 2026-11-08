import type { PublicPlan, PublicReply } from "./types";

export type PlanState = "open" | "enough" | "on" | "off";

export interface Derived {
  yes: PublicReply[];
  maybe: PublicReply[];
  no: PublicReply[];
  locked: boolean;
  state: PlanState;
  needed: number;
  past: boolean;
}

/** All the plan rules live here so the server and the page agree. */
export function derive(plan: PublicPlan, replies: PublicReply[], now: number): Derived {
  const byTime = [...replies].sort((a, b) => a.updated_at.localeCompare(b.updated_at));
  const yes = byTime.filter((r) => r.answer === "yes");
  const maybe = byTime.filter((r) => r.answer === "maybe");
  const no = byTime.filter((r) => r.answer === "no");
  const locked = now >= Date.parse(plan.deadline);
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
  };
}

export function nameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}
