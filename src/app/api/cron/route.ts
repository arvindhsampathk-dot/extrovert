import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { runScheduled } from "@/lib/notify";
import { guard, originOf } from "@/lib/server";

export const dynamic = "force-dynamic";

/**
 * Hit this every few minutes from a scheduler (see README). It sends the "it's on / it's off"
 * email at each deadline and the day-before reminder. Each email goes out once per plan.
 */
export const GET = (req: Request) =>
  guard(async () => {
    const secret = process.env.CRON_SECRET;
    if (!secret) return NextResponse.json({ error: "CRON_SECRET isn't set on the server." }, { status: 500 });

    const given =
      new URL(req.url).searchParams.get("key") ?? req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
    const a = Buffer.from(given);
    const b = Buffer.from(secret);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return NextResponse.json({ error: "Not allowed." }, { status: 401 });
    }

    return NextResponse.json(await runScheduled(originOf(req)), { headers: { "Cache-Control": "no-store" } });
  });
