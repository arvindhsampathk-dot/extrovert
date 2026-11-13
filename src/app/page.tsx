import { getStore } from "@/lib/store";
import CreateForm from "./CreateForm";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  let prefill: { title: string; place: string; placeUrl: string; minPeople: number; from: string; startsAt: string } | null = null;
  if (from) {
    let old = null;
    try {
      old = await getStore().getPlan(from);
    } catch {
      /* no database yet: show the plain form */
    }
    if (old) prefill = { title: old.title, place: old.place ?? "", placeUrl: old.place_url ?? "", minPeople: old.min_people, from: old.slug, startsAt: old.starts_at };
  }
  return <CreateForm prefill={prefill} />;
}
