/**
 * Friends tap this link from a chat, so only real Google Maps links get through.
 * Returns the cleaned link, "" for none, or null if it isn't a Maps link.
 */
export function cleanMapsUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return "";
  if (v.length > 300) return null;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const h = u.hostname.toLowerCase();
  const path = u.pathname.toLowerCase();
  const short = h === "maps.app.goo.gl" || (h === "goo.gl" && path.startsWith("/maps"));
  const google = /^(www\.|maps\.)?google\.(com|co\.in|co\.uk|[a-z]{2,3})$/.test(h) && (h.startsWith("maps.") || path.startsWith("/maps"));
  if (!short && !google) return null;
  u.protocol = "https:";
  return u.toString();
}

/** Returns the lowercased email, "" for none, or null if it doesn't look like one. */
export function cleanEmail(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  if (!v) return "";
  if (v.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return null;
  return v;
}
