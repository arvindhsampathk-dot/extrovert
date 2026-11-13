"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import TimeWheel from "./TimeWheel";
import { fmtWhen, getClientId, getEmail, getName, setEmail as saveEmail, setManageToken, setName as saveName } from "@/lib/client";

interface Prefill {
  title: string;
  place: string;
  placeUrl: string;
  minPeople: number;
  from: string;
  startsAt: string;
}

type Mode = "fixed" | "vote";
const MAX_VOTE_DAYS = 5;

const TIMES = [
  { label: "11 am", value: "11:00" },
  { label: "2 pm", value: "14:00" },
  { label: "7 pm", value: "19:00" },
  { label: "9 pm", value: "21:00" },
];

const pad = (n: number) => String(n).padStart(2, "0");

function timeLabel(v: string): string {
  const [h, m] = v.split(":").map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? "pm" : "am"}`;
}

function atTime(base: Date, h: number, m = 0) {
  const d = new Date(base);
  d.setHours(h, m, 0, 0);
  return d;
}

function buildStart(day: Date, time: string): Date {
  const [h, m] = time.split(":").map(Number);
  return atTime(day, h || 0, m || 0);
}

/** Sensible places to lock the plan, always before it starts and after right now. */
function deadlineOptions(start: Date, now: number) {
  const opts: { key: string; label: string; at: Date }[] = [];
  const twoDays = atTime(new Date(start.getTime() - 2 * 86400000), 20);
  const dayBefore = atTime(new Date(start.getTime() - 86400000), 11);
  const hours = new Date(start.getTime() - 3 * 3600000);
  opts.push({ key: "2d", label: "Two days before", at: twoDays });
  opts.push({ key: "1d", label: "Day before, 11 am", at: dayBefore });
  opts.push({ key: "3h", label: "3 hours before", at: hours });
  const valid = opts.filter((o) => o.at.getTime() > now + 30 * 60000 && o.at.getTime() < start.getTime());
  if (valid.length === 0) {
    const last = new Date(start.getTime() - 3600000);
    if (last.getTime() > now + 10 * 60000) valid.push({ key: "1h", label: "1 hour before", at: last });
  }
  return valid;
}

/**
 * The replacement rule: after a plan falls through, offer the next three weekend days
 * (Fri, Sat, Sun) from tomorrow on, skipping the day that just failed. If the coming
 * days don't have three weekend days, fill up with the soonest ordinary days.
 */
function suggestDayIdxs(days: Date[], original: Date): number[] {
  const candidates = days
    .map((d, i) => ({ d, i }))
    .filter(({ d, i }) => i >= 1 && d.toDateString() !== original.toDateString());
  const picked = candidates.filter(({ d }) => [5, 6, 0].includes(d.getDay())).slice(0, 3);
  for (const c of candidates) {
    if (picked.length >= 3) break;
    if (!picked.includes(c)) picked.push(c);
  }
  return picked.map((c) => c.i).sort((a, b) => a - b);
}

export default function CreateForm({ prefill }: { prefill: Prefill | null }) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [days, setDays] = useState<Date[]>([]);
  const [title, setTitle] = useState(prefill?.title ?? "");
  const [place, setPlace] = useState(prefill?.place ?? "");
  const [placeUrl, setPlaceUrl] = useState(prefill?.placeUrl ?? "");
  const [mode, setMode] = useState<Mode>("fixed");
  const [dayIdx, setDayIdx] = useState<number | null>(null);
  const [pollIdxs, setPollIdxs] = useState<number[]>([]);
  const [suggested, setSuggested] = useState(false);
  const [time, setTime] = useState("19:00");
  const [minPeople, setMinPeople] = useState(prefill?.minPeople ?? 4);
  const [deadlineKey, setDeadlineKey] = useState<string | null>(null);
  const [name, setNameState] = useState("");
  const [email, setEmailState] = useState("");
  const [otherOpen, setOtherOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const today = atTime(new Date(), 0);
    const list = Array.from({ length: 9 }, (_, i) => new Date(today.getTime() + i * 86400000));
    setDays(list);
    setNameState(getName());
    setEmailState(getEmail());

    if (prefill) {
      // A plan that fell through becomes a vote on the next few weekend days, at the same time of day.
      const original = new Date(prefill.startsAt);
      const idxs = suggestDayIdxs(list, original);
      if (idxs.length >= 2) {
        setMode("vote");
        setPollIdxs(idxs);
        setSuggested(true);
        setTime(`${pad(original.getHours())}:${pad(Math.floor(original.getMinutes() / 5) * 5)}`);
      }
    }
    setMounted(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const starts = useMemo(() => {
    if (!days.length) return [];
    const idxs = mode === "vote" ? pollIdxs : dayIdx === null ? [] : [dayIdx];
    return [...idxs].sort((a, b) => a - b).map((i) => buildStart(days[i], time));
  }, [mode, pollIdxs, dayIdx, days, time]);
  const start = starts[0] ?? null;
  const options = useMemo(() => (start ? deadlineOptions(start, Date.now()) : []), [start]);
  const chosen = options.find((o) => o.key === deadlineKey) ?? options[0] ?? null;
  const startInPast = starts.some((s) => s.getTime() <= Date.now());

  function switchMode(next: Mode) {
    if (next === mode) return;
    if (next === "vote" && dayIdx !== null && pollIdxs.length === 0) setPollIdxs([dayIdx]);
    if (next === "fixed" && dayIdx === null && pollIdxs.length) setDayIdx(Math.min(...pollIdxs));
    setMode(next);
    setSuggested(false);
  }

  function pickDay(i: number) {
    if (mode === "fixed") return setDayIdx(i);
    setPollIdxs((cur) => {
      if (cur.includes(i)) return cur.filter((x) => x !== i);
      return cur.length >= MAX_VOTE_DAYS ? cur : [...cur, i];
    });
  }

  const isPicked = (i: number) => (mode === "vote" ? pollIdxs.includes(i) : dayIdx === i);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!title.trim()) return setError("Give the plan a name first.");
    if (mode === "vote" && starts.length < 2) return setError("Pick at least 2 days for friends to vote on.");
    if (!start) return setError("Pick a day.");
    if (startInPast) return setError("One of those times has already passed. Pick a later one.");
    if (!chosen) return setError("There's no time left to collect answers. Pick a later day.");
    if (!name.trim()) return setError("Add your name so friends know who's asking.");

    setBusy(true);
    try {
      const res = await fetch("/api/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          place,
          placeUrl,
          email,
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
          name,
          minPeople,
          startsAt: start.toISOString(),
          slots: mode === "vote" ? starts.map((s) => s.toISOString()) : undefined,
          deadline: chosen.at.toISOString(),
          clientId: getClientId(),
          fromSlug: prefill?.from ?? null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't create the plan.");
      saveName(name.trim());
      saveEmail(email.trim());
      setManageToken(data.slug, data.manageToken);
      router.push(`/p/${data.slug}?new=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create the plan.");
      setBusy(false);
    }
  }

  const dayLabel = (d: Date, i: number) => ({
    top: i === 0 ? "Today" : d.toLocaleDateString("en-IN", { weekday: "short" }),
    num: String(d.getDate()),
    mon: d.toLocaleDateString("en-IN", { month: "short" }),
  });

  return (
    <main className="shell" data-tone="plain">
      <div className="column">
        <header className="topbar">
          <a href="/" className="wordmark">extrovert</a>
        </header>

        <form onSubmit={submit} className="create" noValidate>
          {prefill ? (
            <p className="note">
              {suggested
                ? "The last one fell through. I picked the next weekend days at the same time so everyone can vote on the day. Change anything you like."
                : "The last one fell through. Same idea, new day. Change anything you like."}
            </p>
          ) : null}

          <label className="bigfield">
            <span className="visually-hidden">What are you doing?</span>
            <textarea
              rows={2}
              maxLength={80}
              placeholder="What are we doing?"
              value={title}
              onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
              autoFocus={!prefill}
            />
          </label>

          <label className="field">
            <span className="label">Where</span>
            <input
              type="text"
              maxLength={80}
              placeholder="Toit, Indiranagar"
              value={place}
              onChange={(e) => setPlace(e.target.value)}
            />
            <p className="hint">Not decided yet? You can add it later.</p>
          </label>

          <label className="field">
            <span className="label">Google Maps link</span>
            <input
              type="text"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="Paste from Share in Google Maps"
              value={placeUrl}
              onChange={(e) => setPlaceUrl(e.target.value)}
            />
            <p className="hint">Friends get an "Open in Maps" button. You can add it later too.</p>
          </label>

          <div className="field">
            <span className="label" id="mode-label">When</span>
            <div className="seg" role="radiogroup" aria-labelledby="mode-label">
              <button type="button" role="radio" aria-checked={mode === "fixed"} className={mode === "fixed" ? "on" : ""} onClick={() => switchMode("fixed")}>
                I know the day
              </button>
              <button type="button" role="radio" aria-checked={mode === "vote"} className={mode === "vote" ? "on" : ""} onClick={() => switchMode("vote")}>
                Let friends vote
              </button>
            </div>
          </div>

          <fieldset className="field">
            <legend className="label">{mode === "vote" ? "Which days could work" : "Which day"}</legend>
            {mounted ? (
              <div className="chips scroll" role={mode === "vote" ? "group" : "radiogroup"}>
                {days.map((d, i) => {
                  const l = dayLabel(d, i);
                  return (
                    <button
                      type="button"
                      key={d.toISOString()}
                      role={mode === "vote" ? "checkbox" : "radio"}
                      aria-checked={isPicked(i)}
                      className={`daychip ${isPicked(i) ? "on" : ""}`}
                      onClick={() => pickDay(i)}
                    >
                      <span>{l.top}</span>
                      <strong>{l.num}</strong>
                      <span>{l.mon}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="chips-skeleton" />
            )}
            {mode === "vote" ? (
              <p className="hint">
                Pick 2 to {MAX_VOTE_DAYS}. Friends tick the ones they can do, and the day with the most people wins. You count as free on every day you pick.
              </p>
            ) : null}
          </fieldset>

          <fieldset className="field">
            <legend className="label">What time</legend>
            <div className="chips">
              {TIMES.map((t) => (
                <button
                  type="button"
                  key={t.value}
                  role="radio"
                  aria-checked={time === t.value}
                  className={`chip ${time === t.value ? "on" : ""}`}
                  onClick={() => {
                    setTime(t.value);
                    setOtherOpen(false);
                  }}
                >
                  {t.label}
                </button>
              ))}
              <button
                type="button"
                role="radio"
                aria-checked={otherOpen || !TIMES.some((t) => t.value === time)}
                className={`chip ${otherOpen || !TIMES.some((t) => t.value === time) ? "on" : ""}`}
                onClick={() => setOtherOpen((o) => !o)}
              >
                {TIMES.some((t) => t.value === time) && !otherOpen ? "Other" : timeLabel(time)}
              </button>
            </div>
            {otherOpen ? <TimeWheel value={time} onChange={setTime} /> : null}
          </fieldset>

          <div className="field">
            <span className="label" id="min-label">How many need to say yes</span>
            <div className="stepper" role="group" aria-labelledby="min-label">
              <button type="button" onClick={() => setMinPeople((n) => Math.max(2, n - 1))} aria-label="One fewer">−</button>
              <output aria-live="polite">{minPeople}</output>
              <button type="button" onClick={() => setMinPeople((n) => Math.min(20, n + 1))} aria-label="One more">+</button>
            </div>
            <p className="hint">
              {mode === "vote"
                ? `It goes ahead on the day that at least ${minPeople} people can make, counting you.`
                : `The plan goes ahead if at least ${minPeople} are in, counting you.`}
            </p>
          </div>

          {start ? (
            <fieldset className="field">
              <legend className="label">Lock the answers</legend>
              {options.length ? (
                <>
                  <div className="chips">
                    {options.map((o) => (
                      <button
                        type="button"
                        key={o.key}
                        role="radio"
                        aria-checked={chosen?.key === o.key}
                        className={`chip ${chosen?.key === o.key ? "on" : ""}`}
                        onClick={() => setDeadlineKey(o.key)}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                  {chosen ? (
                    <p className="hint">
                      {mode === "vote"
                        ? `Friends vote by ${fmtWhen(chosen.at.toISOString())}. Then the best day is on or off.`
                        : `Friends answer by ${fmtWhen(chosen.at.toISOString())}. Then it's on or off.`}
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="hint">{startInPast ? "That time has already passed." : "That's too soon to collect answers. Pick a later day."}</p>
              )}
            </fieldset>
          ) : null}

          <label className="field">
            <span className="label">Your name</span>
            <input
              type="text"
              maxLength={30}
              autoComplete="given-name"
              placeholder="So friends know who's asking"
              value={name}
              onChange={(e) => setNameState(e.target.value)}
            />
          </label>

          <label className="field">
            <span className="label">Your email</span>
            <input
              type="text"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmailState(e.target.value)}
            />
            <p className="hint">We'll email you when people answer, when it locks, and the day before. Friends never see it. You can add it later.</p>
          </label>

          {error ? <p className="error" role="alert">{error}</p> : null}

          <button className="primary" type="submit" disabled={busy}>
            {busy ? "Creating…" : "Create plan"}
          </button>
        </form>
      </div>
    </main>
  );
}
