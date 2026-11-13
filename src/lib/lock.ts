import { derive, isPoll, publicReplies } from "./plan";
import type { Store } from "./store";
import type { Plan, Reply } from "./types";

/**
 * Once the deadline passes on a vote plan, write the winning time down.
 * Call this before applying any new answer, so a bail that arrives right after the
 * deadline can't change which time won. It does nothing for plans with one fixed time,
 * for plans that aren't locked yet, and for plans that didn't reach the minimum.
 */
export async function ensureLocked(store: Store, plan: Plan, replies: Reply[], now = Date.now()): Promise<Plan> {
  if (!isPoll(plan) || plan.locked_slot) return plan;
  if (now < Date.parse(plan.deadline)) return plan;

  const d = derive(plan, publicReplies(replies), now);
  if (d.state !== "on" || !d.best) return plan;

  await store.updatePlan(plan.id, { locked_slot: d.best.slot, starts_at: d.best.slot });
  return { ...plan, locked_slot: d.best.slot, starts_at: d.best.slot };
}
