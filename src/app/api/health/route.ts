import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Temporary diagnostic. Shows what the server sees and what Supabase answers.
// It never prints the key. Delete this file once the app works.
export async function GET() {
  const url = process.env.SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_KEY ?? "";

  let keyKind = "missing";
  if (key) {
    if (key.startsWith("sb_secret_")) keyKind = "secret key (good)";
    else if (key.startsWith("sb_publishable_")) keyKind = "PUBLISHABLE key (wrong, need the secret key)";
    else if (key.startsWith("eyJ")) {
      try {
        const role = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString()).role;
        keyKind = role === "service_role" ? "legacy service_role key (good)" : `legacy ${role} key (wrong, need service_role)`;
      } catch {
        keyKind = "looks like a JWT but can't be read (copy it again)";
      }
    } else keyKind = "unrecognised format (copy it again)";
  }

  const info: Record<string, unknown> = {
    urlSet: Boolean(url),
    urlShape: /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) ? "good" : `unexpected: ${url.replace(/[a-z0-9]{20,}/gi, "…")}`,
    urlHasWhitespace: url !== url.trim(),
    keyKind,
    keyHasWhitespaceOrQuotes: key !== key.trim() || /["']/.test(key),
  };

  if (url && key) {
    const headers: Record<string, string> = { apikey: key.trim() };
    if (!key.trim().startsWith("sb_")) headers.Authorization = `Bearer ${key.trim()}`;
    try {
      const res = await fetch(`${url.trim().replace(/\/$/, "")}/rest/v1/plans?select=id&limit=1`, { headers, cache: "no-store" });
      info.supabaseStatus = res.status;
      info.supabaseSaid = (await res.text()).slice(0, 300);
    } catch (e) {
      info.supabaseStatus = "could not connect";
      info.supabaseSaid = e instanceof Error ? e.message : String(e);
    }
  }

  return NextResponse.json(info, { headers: { "Cache-Control": "no-store" } });
}
