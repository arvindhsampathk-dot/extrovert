"use client";

import type { PlanPayload } from "./types";

let memoryId = "";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: the app still works, it just forgets you */
  }
}

/** A random id for this browser. It's what keeps it to one seat per device. Not a fingerprint. */
export function getClientId(): string {
  const existing = read("ex_cid");
  if (existing) return existing;
  if (memoryId) return memoryId;
  const id = crypto.randomUUID();
  memoryId = id;
  write("ex_cid", id);
  return id;
}

export const getName = () => read("ex_name") ?? "";
export const setName = (n: string) => write("ex_name", n);
export const getEmail = () => read("ex_email") ?? "";
export const setEmail = (e: string) => write("ex_email", e);
export const getManageToken = (slug: string) => read(`ex_manage_${slug}`);
export const setManageToken = (slug: string, t: string) => write(`ex_manage_${slug}`, t);

export function authHeaders(slug: string): Record<string, string> {
  const h: Record<string, string> = { "x-client-id": getClientId() };
  const t = getManageToken(slug);
  if (t) h["x-manage-token"] = t;
  return h;
}

export async function fetchPlan(slug: string): Promise<PlanPayload | "missing"> {
  const res = await fetch(`/api/plans/${slug}`, { headers: authHeaders(slug), cache: "no-store" });
  if (res.status === 404) return "missing";
  if (!res.ok) throw new Error("load failed");
  return res.json();
}

const WHEN: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
};

export const fmtWhen = (iso: string) => new Date(iso).toLocaleString("en-IN", WHEN).replace(/\bam\b/, "am").replace(/\bpm\b/, "pm");

export function fmtDay(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
}

export function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

export function timeLeft(ms: number): string {
  if (ms <= 0) return "now";
  const m = Math.floor(ms / 60000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d >= 1) return `${d} ${d === 1 ? "day" : "days"} ${h} h`;
  if (h >= 1) return `${h} h ${m % 60} min`;
  if (m >= 1) return `${m} min`;
  return "under a minute";
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}
