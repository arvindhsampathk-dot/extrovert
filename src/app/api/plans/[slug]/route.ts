import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { guard, toPayload } from "@/lib/server";

export const dynamic = "force-dynamic";

export const GET = (req: Request, ctx: { params: Promise<{ slug: string }> }) => guard(() => handle(req, ctx));

async function handle(req: Request, ctx: { params: Promise<{ slug: string }> }): Promise<Response> {
  const { slug } = await ctx.params;
  const store = getStore();
  const plan = await store.getPlan(slug);
  if (!plan) return NextResponse.json({ error: "This plan doesn't exist." }, { status: 404 });
  const replies = await store.listReplies(plan.id);
  return NextResponse.json(
    toPayload(plan, replies, {
      clientId: req.headers.get("x-client-id"),
      manageToken: req.headers.get("x-manage-token"),
    }),
    { headers: { "Cache-Control": "no-store" } },
  );
}
