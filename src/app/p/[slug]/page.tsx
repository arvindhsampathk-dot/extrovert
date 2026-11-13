import { Suspense } from "react";
import type { Metadata } from "next";
import { getStore } from "@/lib/store";
import PlanView from "./PlanView";

export const dynamic = "force-dynamic";

// Link previews get cached by WhatsApp, so they only carry the plan's name.
// No counts, no place, no times.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  let plan = null;
  try {
    plan = await getStore().getPlan(slug);
  } catch {
    /* the page itself shows the error */
  }
  if (!plan) return { title: "Extrovert" };
  return {
    title: `${plan.title}: are you in?`,
    description: "Tap to say yes, maybe or no.",
    robots: { index: false, follow: false },
  };
}

export default async function PlanPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <Suspense fallback={null}>
      <PlanView slug={slug} />
    </Suspense>
  );
}
