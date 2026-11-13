import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { guard, ipOf, limited, newId, newSlug, newToken } from "@/lib/server";
import { cleanName, nameKey } from "@/lib/plan";
import { cleanEmail, cleanMapsUrl } from "@/lib/validate";
import type { Plan, Reply } from "@/lib/types";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export const POST = (req: Request) => guard(() => handle(req));

async function handle(req: Request): Promise<Response> {
  if (limited(`create:${ipOf(req)}`, 10, 60 * 60 * 1000)) {
    return fail("Too many plans from this connection. Try again in a bit.", 429);
  }

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return fail("Couldn't read that. Try again.");
  }

  const title = String(b.title ?? "").trim();
  const place = String(b.place ?? "").trim();
  const placeUrl = cleanMapsUrl(String(b.placeUrl ?? ""));
  const email = cleanEmail(String(b.email ?? ""));
  const tz = String(b.tz ?? "").slice(0, 60);
  const name = cleanName(String(b.name ?? ""));
  const clientId = String(b.clientId ?? "");
  const minPeople = Number(b.minPeople);
  let startsAt = Date.parse(String(b.startsAt ?? ""));
  const deadline = Date.parse(String(b.deadline ?? ""));
  const fromSlug = b.fromSlug ? String(b.fromSlug).slice(0, 40) : null;
  const now = Date.now();

  // "Let friends vote on the day": several candidate times instead of one.
  let slots: string[] | null = null;
  if (Array.isArray(b.slots) && b.slots.length > 1) {
    if (b.slots.length > 5) return fail("Pick up to 5 days.");
    const times = [...new Set(b.slots.map((s) => Date.parse(String(s))))];
    if (times.length < 2 || times.some((t) => Number.isNaN(t))) return fail("Pick at least 2 different days.");
    times.sort((x, y) => x - y);
    slots = times.map((t) => new Date(t).toISOString());
    startsAt = times[0];
  }

  if (!title || title.length > 80) return fail("Give the plan a name, up to 80 characters.");
  if (place.length > 80) return fail("Keep the place under 80 characters.");
  if (placeUrl === null) return fail("That doesn't look like a Google Maps link. Paste the one from Share in Google Maps.");
  if (email === null) return fail("That email doesn't look right. Check it, or leave it empty.");
  if (!name || name.length > 30) return fail("Add your name, up to 30 characters.");
  if (clientId.length < 8 || clientId.length > 64) return fail("Something went wrong. Refresh and try again.");
  if (!Number.isInteger(minPeople) || minPeople < 2 || minPeople > 30) return fail("Minimum must be between 2 and 30.");
  if (Number.isNaN(startsAt) || startsAt <= now) return fail("Pick a day and time that hasn't happened yet.");
  if (Number.isNaN(deadline) || deadline <= now) return fail("Pick a deadline that hasn't passed.");
  if (deadline >= startsAt) return fail("The deadline has to be before the plan starts.");

  const store = getStore();
  const created = await store.createPlan({
    id: newId(),
    slug: newSlug(),
    title,
    place: place || null,
    place_url: placeUrl || null,
    slots,
    locked_slot: null,
    organiser_email: email || null,
    organiser_tz: tz || null,
    notified_enough: false,
    notified_lock: false,
    notified_checkin: false,
    starts_at: new Date(startsAt).toISOString(),
    deadline: new Date(deadline).toISOString(),
    min_people: minPeople,
    organiser_name: name,
    manage_token: newToken(),
    from_slug: fromSlug,
    created_at: new Date().toISOString(),
  } satisfies Plan);

  // The person who makes the plan is the first yes.
  await store.insertReply({
    id: newId(),
    plan_id: created.id,
    name,
    name_key: nameKey(name),
    answer: "yes",
    client_id: clientId,
    updated_at: new Date().toISOString(),
    // On a vote plan the organiser proposed every one of these days, so they're free for all of them.
    slots,
  } satisfies Reply);

  return NextResponse.json({ slug: created.slug, manageToken: created.manage_token });
}
