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
}

const TIMES = [
  { label: "11 am", value: "11:00" },
  { label: "2 pm", value: "14:00" },
  { label: "7 pm", value: "19:00" },
  { label: "9 pm", value: "21:00" },
];

function timeLabel(v: string): string {
  const [h, m] = v.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "pm" : "am"}`;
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

export default function CreateForm({ prefill }: { prefill: Prefill | null }) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [days, setDays] = useState<Date[]>([]);
  const [title, setTitle] = useState(prefill?.title ?? "");
  const [place, setPlace] = useState(prefill?.place ?? "");
  const [placeUrl, setPlaceUrl] = useState(prefill?.placeUrl ?? "");
  const [dayIdx, setDayIdx] = useState<number | null>(null);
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
    setDays(Array.from({ length: 9 }, (_, i) => new Date(today.getTime() + i * 86400000)));
    setNameState(getName());
    setEmailState(getEmail());
    setMounted(true);
  }, []);

  const start = useMemo(() => (dayIdx === null || !days[dayIdx] ? null : buildStart(days[dayIdx], time)), [dayIdx, days, time]);
  const options = useMemo(() => (start ? deadlineOptions(start, Date.now()) : []), [start]);
  const chosen = options.find((o) => o.key === deadlineKey) ?? options[0] ?? null;

  const startInPast = start ? start.getTime() <= Date.now() : false;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!title.trim()) return setError("Give the plan a name first.");
    if (!start) return setError("Pick a day.");
    if (startInPast) return setError("That time has already passed. Pick a later one.");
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
    top: d.toLocaleDateString("en-IN", { weekday: "short" }),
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
              The last one fell through. Same idea, new day. Change anything you like.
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

          <fieldset className="field">
            <legend className="label">Which day</legend>
            {mounted ? (
              <div className="chips scroll" role="radiogroup">
                {days.map((d, i) => {
                  const l = dayLabel(d, i);
                  return (
                    <button
                      type="button"
                      key={d.toISOString()}
                      role="radio"
                      aria-checked={dayIdx === i}
                      className={`daychip ${dayIdx === i ? "on" : ""}`}
                      onClick={() => setDayIdx(i)}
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
            <p className="hint">The plan goes ahead if at least {minPeople} are in, counting you.</p>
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
                  {chosen ? <p className="hint">Friends answer by {fmtWhen(chosen.at.toISOString())}. Then it's on or off.</p> : null}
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
