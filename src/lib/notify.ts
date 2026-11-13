import { derive, nameKey, publicReplies, type PlanState } from "./plan";
import { ensureLocked } from "./lock";
import { limited } from "./server";
import { getStore } from "./store";
import type { Answer, Plan, Reply } from "./types";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function tzOf(plan: Plan): string {
  const tz = plan.organiser_tz || "Asia/Kolkata";
  try {
    new Intl.DateTimeFormat("en-IN", { timeZone: tz });
    return tz;
  } catch {
    return "Asia/Kolkata";
  }
}

function when(plan: Plan, iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: tzOf(plan),
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Opens the plan with organiser rights, even on a different device. */
const manageLink = (plan: Plan, origin: string) => `${origin}/p/${plan.slug}?key=${plan.manage_token}`;
const publicLink = (plan: Plan, origin: string) => `${origin}/p/${plan.slug}`;
const replaceLink = (plan: Plan, origin: string) => `${origin}/?from=${plan.slug}`;

function html(heading: string, lines: string[], cta?: { label: string; url: string }) {
  return `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#14221a">
<h1 style="font-size:24px;line-height:1.15;margin:0 0 16px">${esc(heading)}</h1>
${lines.map((l) => `<p style="font-size:16px;line-height:1.5;margin:0 0 12px">${esc(l)}</p>`).join("\n")}
${cta ? `<p style="margin:24px 0"><a href="${esc(cta.url)}" style="background:#14221a;color:#fff;text-decoration:none;padding:14px 22px;border-radius:12px;font-weight:700;display:inline-block">${esc(cta.label)}</a></p>` : ""}
<p style="font-size:13px;color:#5b685f;margin-top:28px">You got this because someone entered this email when making a plan on Extrovert. If that wasn't you, ignore it.</p>
</div>`;
}

export async function sendEmail(to: string, subject: string, lines: string[], cta?: { label: string; url: string }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log("[email skipped, no RESEND_API_KEY]", subject);
    return false;
  }
  // Stops anyone using a plan to spam an inbox they typed in.
  if (limited(`mail:${to.toLowerCase()}`, 25, 24 * 60 * 60 * 1000)) {
    console.warn("[email skipped, daily cap hit]", to);
    return false;
  }
  const text = [...lines, cta ? `${cta.label}: ${cta.url}` : ""].filter(Boolean).join("\n\n");
  const res = await fetch(`${process.env.RESEND_API_URL ?? "https://api.resend.com"}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM ?? "Extrovert <onboarding@resend.dev>",
      to: [to],
      subject,
      text,
      html: html(subject, lines, cta),
    }),
  });
  if (!res.ok) {
    console.error("[email failed]", res.status, await res.text());
    return false;
  }
  return true;
}

const VERB: Record<Answer, string> = { yes: "is in", maybe: "is a maybe", no: "can't make it" };

/** Called after a friend answers. Decides whether the plan maker needs an email, and which one. */
export async function notifyAnswer(a: {
  plan: Plan;
  repliesAfter: Reply[];
  stateBefore: PlanState;
  who: string;
  answer: Answer;
  prevAnswer: Answer | null;
  origin: string;
}) {
  const { plan, origin } = a;
  const to = plan.organiser_email;
  if (!to) return;
  if (nameKey(a.who) === nameKey(plan.organiser_name)) return;
  if (a.prevAnswer === a.answer) return;

  const after = derive(plan, publicReplies(a.repliesAfter), Date.now());
  const count = `${after.yes.length} of ${plan.min_people}`;
  const link = { label: "Open the plan", url: manageLink(plan, origin) };

  // A locked plan just lost someone and fell under the minimum. This is the one that matters.
  if (a.stateBefore === "on" && after.state === "off") {
    await sendEmail(
      to,
      `It's off: ${a.who} dropped out of ${plan.title}`,
      [`${a.who} can't make it, so it's down to ${count}.`, "Pick a new day and send it while people still care."],
      { label: "Start a replacement plan", url: replaceLink(plan, origin) },
    );
    return;
  }

  if (a.stateBefore === "enough" && after.state === "open") {
    await sendEmail(to, `Back under the minimum: ${plan.title}`, [`${a.who} ${VERB[a.answer]}, so it's down to ${count}.`], link);
    return;
  }

  if (a.stateBefore === "open" && after.state === "enough" && !plan.notified_enough) {
    await sendEmail(
      to,
      `Enough are in for ${plan.title}`,
      [`${count} are in. It locks ${when(plan, plan.deadline)}, and more people can still join.`],
      link,
    );
    await getStore().updatePlan(plan.id, { notified_enough: true });
    return;
  }

  await sendEmail(to, `${a.who} ${VERB[a.answer]}: ${count} for ${plan.title}`, [`${count} are in so far.`], link);
}

/** Called on a schedule. Sends the lock result and the day-before reminder, once each. */
export async function runScheduled(origin: string): Promise<{ checked: number; lockEmails: number; checkinEmails: number }> {
  const store = getStore();
  const now = Date.now();
  const plans = await store.listUpcomingPlans(new Date(now).toISOString());
  let lockEmails = 0;
  let checkinEmails = 0;

  for (const listed of plans) {
    const replies = await store.listReplies(listed.id);
    // On a vote plan, write down the winning time before anything else reads the plan.
    const plan = await ensureLocked(store, listed, replies, now);
    const d = derive(plan, publicReplies(replies), now);

    if (d.locked && !plan.notified_lock) {
      await store.updatePlan(plan.id, { notified_lock: true });
      plan.notified_lock = true;
      if (plan.organiser_email) {
        if (d.state === "on") {
          await sendEmail(
            plan.organiser_email,
            `It's on: ${plan.title}`,
            [`${d.yes.length} are in. See you ${when(plan, plan.starts_at)}.`, "I'll remind you the day before so you can check everyone is still coming."],
            { label: "Open the plan", url: manageLink(plan, origin) },
          );
        } else {
          await sendEmail(
            plan.organiser_email,
            `It's off: ${plan.title}`,
            [`Only ${d.yes.length} of ${plan.min_people} said yes. Pick a new day and send it while people still care.`],
            { label: "Start a replacement plan", url: replaceLink(plan, origin) },
          );
        }
        lockEmails++;
      }
    }

    const hoursToStart = (Date.parse(plan.starts_at) - now) / 3600000;
    if (d.state === "on" && !plan.notified_checkin && hoursToStart <= 30 && hoursToStart > 0) {
      await store.updatePlan(plan.id, { notified_checkin: true });
      if (plan.organiser_email) {
        const msg = `Still on: ${plan.title}, ${when(plan, plan.starts_at)}. ${d.yes.length} of us are in. If you can't make it any more, change your answer here so we know: ${publicLink(plan, origin)}`;
        await sendEmail(
          plan.organiser_email,
          `Check in with the group: ${plan.title}`,
          [`${plan.title} is ${when(plan, plan.starts_at)} and ${d.yes.length} are in. Send the group a quick check-in so nobody bails silently.`],
          { label: "Send check-in on WhatsApp", url: `https://wa.me/?text=${encodeURIComponent(msg)}` },
        );
        checkinEmails++;
      }
    }
  }
  return { checked: plans.length, lockEmails, checkinEmails };
}
