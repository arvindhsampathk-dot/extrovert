import { getStore } from "@/lib/store";
import CreateForm from "./CreateForm";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  let prefill: { title: string; place: string; minPeople: number; from: string } | null = null;
  if (from) {
    let old = null;
    try {
      old = await getStore().getPlan(from);
    } catch {
      /* no database yet: show the plain form */
    }
    if (old) prefill = { title: old.title, place: old.place ?? "", minPeople: old.min_people, from: old.slug };
  }
  return <CreateForm prefill={prefill} />;
}
