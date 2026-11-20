"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  authHeaders,
  copyText,
  fetchPlan,
  fmtWhen,
  getClientId,
  getName,
  setManageToken,
  setName as saveName,
  timeLeft,
} from "@/lib/client";
import { derive } from "@/lib/plan";
import HoldButton from "../../HoldButton";
import type { Answer, PlanPayload } from "@/lib/types";

const ANSWERS: { value: Answer; label: string }[] = [
  { value: "yes", label: "I'm in" },
  { value: "maybe", label: "Maybe" },
  { value: "no", label: "Can't make it" },
];

const calStamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export default function PlanView({ slug }: { slug: string }) {
  const params = useSearchParams();
  const justMade = params.get("new") === "1";

  const [data, setData] = useState<PlanPayload | null>(null);
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [skew, setSkew] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [name, setNameState] = useState("");
  const [busy, setBusy] = useState<Answer | null>(null);
  const [error, setError] = useState("");
  const [ticks, setTicks] = useState<string[] | null>(null);
  const [changing, setChanging] = useState(false);
  const [popFrom, setPopFrom] = useState<number | null>(null);
  const [copied, setCopied] = useState("");
  const [editing, setEditing] = useState(false);
  const [editPlace, setEditPlace] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editError, setEditError] = useState("");
  const [saving, setSaving] = useState(false);
  const yesCount = useRef<number | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const apply = useCallback((payload: PlanPayload) => {
    const yes = payload.replies.filter((r) => r.answer === "yes").length;
    if (yesCount.current !== null && yes > yesCount.current) setPopFrom(yesCount.current);
    yesCount.current = yes;
    setSkew(Date.parse(payload.serverNow) - Date.now());
    setData(payload);
    const mine = payload.replies.find((r) => r.mine);
    if (mine) setNameState((n) => n || mine.name);
  }, []);

  const load = useCallback(async () => {
    try {
      const out = await fetchPlan(slug);
      if (out === "missing") return setMissing(true);
      setLoadError(false);
      apply(out);
    } catch {
      setLoadError(true);
    }
  }, [slug, apply]);

  useEffect(() => {
    // Links in the plan maker's emails carry a key so they get organiser rights on any device.
    const key = params.get("key");
    if (key) {
      setManageToken(slug, key);
      const u = new URL(window.location.href);
      u.searchParams.delete("key");
      window.history.replaceState(null, "", u.toString());
    }
    setNameState(getName());
    load();
    const poll = setInterval(load, 8000);
    const tick = setInterval(() => setNow(Date.now()), 20000);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  async function answer(a: Answer) {
    setError("");
    if (!name.trim()) {
      setError("Add your name first so everyone knows who's in.");
      nameRef.current?.focus();
      return;
    }
    setBusy(a);
    try {
      const res = await fetch(`/api/plans/${slug}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders(slug) },
        body: JSON.stringify({ name, answer: a, clientId: getClientId(), slots: a === "yes" ? (ticks ?? data?.replies.find((r) => r.mine)?.slots ?? []) : undefined }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || "That didn't go through. Try again.");
      saveName(name.trim());
      apply(out);
      setChanging(false);
      setTicks(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't go through. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function copy(key: string, text: string) {
    const ok = await copyText(text);
    setCopied(ok ? key : "");
    if (ok) setTimeout(() => setCopied(""), 1800);
  }

  function openEdit() {
    if (!data) return;
    setEditPlace(data.plan.place ?? "");
    setEditUrl(data.plan.place_url ?? "");
    setEditEmail("");
    setEditError("");
    setEditing(true);
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    setEditError("");
    setSaving(true);
    try {
      const res = await fetch(`/api/plans/${slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders(slug) },
        body: JSON.stringify({ place: editPlace, placeUrl: editUrl, email: editEmail }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || "That didn't save. Try again.");
      apply(out);
      setEditing(false);
      setCopied("saved");
      setTimeout(() => setCopied(""), 1800);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "That didn't save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  if (missing) {
    return (
      <main className="shell" data-tone="plain">
        <div className="column">
          <header className="topbar"><a href="/" className="wordmark">extrovert</a></header>
          <h1 className="plain-title">This plan isn't here.</h1>
          <p className="lede">The link may be mistyped or the plan was removed. Ask whoever sent it to share it again.</p>
          <a className="primary link" href="/">Make a plan</a>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="shell" data-tone="plain">
        <div className="column">
          <header className="topbar"><a href="/" className="wordmark">extrovert</a></header>
          {loadError ? (
            <>
              <h1 className="plain-title">Couldn't load the plan.</h1>
              <p className="lede">Check your connection. It'll try again on its own.</p>
            </>
          ) : (
            <div className="skeleton" aria-busy="true" aria-label="Loading the plan" />
          )}
        </div>
      </main>
    );
  }

  const { plan, replies, isOrganiser, organiserHasEmail } = data;
  const t = now + skew;
  const d = derive(plan, replies, t);
  const mine = replies.find((r) => r.mine);
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/p/${plan.slug}`;
  const emptySeats = Math.max(0, plan.min_people - d.yes.length);
  const closed = d.state === "off" || d.past;
  const showForm = !closed && (!mine || changing);
  const showConfirm = !closed && !!mine && !changing;
  const tone = d.state === "on" && !d.past ? "on" : d.state === "off" ? "off" : "plain";
  const leftMs = Date.parse(plan.deadline) - t;

  const poll = d.poll;
  const locked = !!plan.locked_slot;
  const when = poll && !locked && d.state !== "on" ? "Day to be decided by vote" : fmtWhen(d.startsAt);
  const bestWhen = d.best ? fmtWhen(d.best.slot) : when;
  const mySlots = mine?.slots ?? [];
  const sameT = (a: string, b: string) => Date.parse(a) === Date.parse(b);
  const picked = ticks ?? mySlots;
  const optionList = (plan.slots ?? []).map((sl) => `${fmtWhen(sl)}`).join("; ");
  const by = fmtWhen(plan.deadline);
  const where = plan.place ? ` at ${plan.place}` : "";
  const invite = poll
    ? `${plan.organiser_name} here. ${plan.title}${where}. Which day works? Tick the ones you can do: ${optionList}. It goes ahead on the day ${plan.min_people} of us can make. Vote by ${by}: ${url}`
    : plan.from_slug
    ? `That one didn't happen. New plan: ${plan.title}${where}, ${when}. It goes ahead if ${plan.min_people} of us are in. Answer by ${by}: ${url}`
    : `${plan.organiser_name} here. ${plan.title}${where}, ${when}. It goes ahead if ${plan.min_people} of us are in. Tap yes or no by ${by}: ${url}`;
  const checkin = `Still on: ${plan.title}${where}, ${fmtWhen(d.startsAt)}. ${d.yes.length} of us are in. If you can't make it any more, change your answer here so we know: ${url}`;
  const forward = `${plan.organiser_name} is planning ${plan.title}${where}, ${when}. Want in? ${url}`;
  const start = Date.parse(d.startsAt);
  const calendar =
    "https://calendar.google.com/calendar/render?action=TEMPLATE" +
    `&text=${encodeURIComponent(plan.title)}` +
    `&dates=${calStamp(start)}/${calStamp(start + 2 * 3600000)}` +
    `&location=${encodeURIComponent(plan.place ?? "")}` +
    `&details=${encodeURIComponent(`Plan page: ${url}`)}`;

  let headline = "";
  let sub = "";
  if (d.past && d.state !== "off") {
    headline = "This one has started.";
    sub = "Answers are closed.";
  } else if (d.state === "open") {
    headline = d.needed === 1 ? "Needs 1 more yes" : `Needs ${d.needed} more yeses`;
    sub = poll
      ? `Leading: ${bestWhen}. Votes close ${by}. ${timeLeft(leftMs)} left.`
      : `Answers close ${by}. ${timeLeft(leftMs)} left.`;
  } else if (d.state === "enough") {
    headline = poll ? `Enough can make ${bestWhen}` : "Enough are in";
    sub = `It locks ${by}. More people can still join.`;
  } else if (d.state === "on") {
    headline = "It's on.";
    sub = `${d.yes.length} are in. See you ${when}.`;
  } else {
    headline = "It's off.";
    sub = poll ? `No day got ${plan.min_people} people. Best was ${d.best?.count ?? 0}.` : `Only ${d.yes.length} of ${plan.min_people} said yes.`;
  }

  const confirm: { title: string; sub: string } | null = !mine
    ? null
    : mine.answer === "yes"
      ? poll
        ? {
            title: "You're in.",
            sub: `You ticked ${mySlots.length === 1 ? "1 time" : `${mySlots.length} times`}. ${d.yes.length >= plan.min_people ? `${d.yes.length} can make the leading day.` : `${d.yes.length} of ${plan.min_people} can make the leading day.`}`,
          }
        : {
          title: "You're in.",
          sub: isOrganiser
            ? `${d.yes.length} of ${plan.min_people} are in so far.`
            : `${plan.organiser_name} can see it. ${d.yes.length} of ${plan.min_people} are in.`,
        }
      : mine.answer === "maybe"
        ? { title: "You're a maybe.", sub: "A maybe doesn't count toward the minimum. Tap yes when you're sure." }
        : { title: "You're out.", sub: `Thanks for letting ${plan.organiser_name} know.` };
  void sameT;

  return (
    <main className="shell" data-tone={tone}>
      <div className="column">
        <header className="topbar">
          <a href="/" className="wordmark">extrovert</a>
        </header>

        <section className="hero">
          <p className="by">{plan.organiser_name} is asking</p>
          <h1>{plan.title}</h1>
          <p className="when">{when}</p>
          {plan.place || plan.place_url ? (
            <p className="where">
              {plan.place}
              {plan.place_url ? (
                <a className="maplink" href={plan.place_url} target="_blank" rel="noopener noreferrer">
                  Open in Maps
                </a>
              ) : null}
            </p>
          ) : null}
        </section>

        <section className="status" aria-live="polite">
          <div className="seats" aria-label={`${d.yes.length} of ${plan.min_people} needed are in`}>
            {d.yes.map((r, i) => (
              <span
                key={r.name}
                className={`seat full ${popFrom !== null && i >= popFrom ? "pop" : ""}`}
                title={r.name}
              >
                <i>{r.name.trim().charAt(0).toUpperCase()}</i>
                <b>{r.name}</b>
              </span>
            ))}
            {Array.from({ length: emptySeats }).map((_, i) => (
              <span key={`empty-${i}`} className="seat empty" aria-hidden="true" />
            ))}
          </div>

          {d.maybe.length || d.no.length ? (
            <p className="others">
              {d.maybe.length ? (
                <span>
                  <b>Maybe</b> {d.maybe.map((r) => r.name).join(", ")}
                </span>
              ) : null}
              {d.no.length ? (
                <span>
                  <b>Out</b> {d.no.map((r) => r.name).join(", ")}
                </span>
              ) : null}
            </p>
          ) : null}

          <h2 className="headline">{headline}</h2>
          <p className="sub">{sub}</p>
        </section>

        {poll ? (
          <section className="slots" aria-label="Days people can make">
            {d.tally.map((row) => {
              const lead = d.best && sameT(d.best.slot, row.slot);
              const on = picked.some((x) => sameT(x, row.slot));
              const interactive = showForm;
              const inner = (
                <>
                  {interactive ? <span className={`tick ${on ? "on" : ""}`} aria-hidden="true">{on ? "✓" : ""}</span> : null}
                  <span className="slot-when">{fmtWhen(row.slot)}</span>
                  <span className="slot-count">{row.count}</span>
                  {row.names.length ? <span className="slot-names">{row.names.join(", ")}</span> : null}
                </>
              );
              return interactive ? (
                <button
                  type="button"
                  key={row.slot}
                  role="checkbox"
                  aria-checked={on}
                  className={`slot ${lead ? "lead" : ""} ${on ? "ticked" : ""}`}
                  onClick={() =>
                    setTicks((cur) => {
                      const base = cur ?? mySlots;
                      return base.some((x) => sameT(x, row.slot)) ? base.filter((x) => !sameT(x, row.slot)) : [...base, row.slot];
                    })
                  }
                >
                  {inner}
                </button>
              ) : (
                <div key={row.slot} className={`slot ${lead ? "lead" : ""}`}>{inner}</div>
              );
            })}
          </section>
        ) : null}

        {showForm ? (
          <section className="answer" aria-label="Your answer">
            <label className="field">
              <span className="label">Your name</span>
              <input
                ref={nameRef}
                type="text"
                maxLength={30}
                autoComplete="given-name"
                placeholder="Type your name"
                value={name}
                onChange={(e) => setNameState(e.target.value)}
              />
            </label>

            <div className="buttons" role="group" aria-label="Pick one">
              {(poll ? ANSWERS.filter((a) => a.value !== "maybe").map((a) => ({ ...a, label: a.value === "yes" ? "I'm in for these" : "Can't make any" })) : ANSWERS).map((a) => (
                <HoldButton
                  key={a.value}
                  className={`ans ${a.value} ${mine?.answer === a.value ? "picked" : ""}`}
                  ariaPressed={mine?.answer === a.value}
                  disabled={busy !== null}
                  onHold={() => answer(a.value)}
                >
                  {busy === a.value ? "Saving…" : a.label}
                </HoldButton>
              ))}
            </div>
            <p className="hint">{poll ? "Tick every day you can make, then press and hold I'm in. You can change it until the votes close." : "Press and hold to answer. Only a yes counts toward the minimum, and you can change it until it starts."}</p>
            {error ? <p className="error" role="alert">{error}</p> : null}
          </section>
        ) : null}

        {showConfirm && confirm && mine ? (
          <section className="confirm" aria-live="polite">
            <p className="confirm-title">{confirm.title}</p>
            <p className="sub">{confirm.sub}</p>
            <div className="confirm-actions">
              {mine.answer === "yes" ? (
                <>
                  {!poll || d.state === "on" ? (
                    <a className="primary small" href={calendar} target="_blank" rel="noopener noreferrer">Add to calendar</a>
                  ) : null}
                  <a className="ghost wide" href={`https://wa.me/?text=${encodeURIComponent(forward)}`} target="_blank" rel="noopener noreferrer">
                    Invite someone else
                  </a>
                </>
              ) : null}
              {mine.answer === "maybe" ? (
                <>
                  <HoldButton className="primary small" disabled={busy !== null} onHold={() => answer("yes")}>
                    {busy === "yes" ? "Saving…" : "I'm in"}
                  </HoldButton>
                  <HoldButton className="ghost wide" disabled={busy !== null} onHold={() => answer("no")}>Can't make it</HoldButton>
                  <p className="hint">Press and hold to answer.</p>
                </>
              ) : null}
              {mine.answer === "no" ? (
                <>
                  {poll ? (
                    <button
                      className="primary small"
                      onClick={() => {
                        setTicks(mySlots);
                        setChanging(true);
                      }}
                    >
                      Actually, I can make it
                    </button>
                  ) : (
                    <>
                      <HoldButton className="primary small" disabled={busy !== null} onHold={() => answer("yes")}>
                        {busy === "yes" ? "Saving…" : "Actually, I'm in"}
                      </HoldButton>
                      <p className="hint">Press and hold to answer.</p>
                    </>
                  )}
                  <a className="ghost wide" href="/">Make your own plan</a>
                </>
              ) : null}
              {mine.answer === "yes" ? (
                <button className="textbtn" onClick={() => { setTicks(mySlots); setChanging(true); }}>Change my answer</button>
              ) : null}
            </div>
            {error ? <p className="error" role="alert">{error}</p> : null}
          </section>
        ) : null}

        {d.state === "off" && !d.past ? (
          <section className="followup">
            {isOrganiser ? (
              <>
                <p>Don't let it die here. Pick a new day and send it while people still care.</p>
                <a className="primary link" href={`/?from=${plan.slug}`}>Start a replacement plan</a>
              </>
            ) : (
              <p>{plan.organiser_name} can start another one. Keep an eye on the group.</p>
            )}
          </section>
        ) : null}

        {isOrganiser ? (
          <section className={`sendbox ${justMade ? "" : "quiet"}`} aria-label="Share this plan">
            {justMade ? <h2>Your plan is live. Send it to the group.</h2> : <h2>Share</h2>}
            <div className="row">
              <a className={justMade ? "primary wa" : "ghost"} href={`https://wa.me/?text=${encodeURIComponent(invite)}`} target="_blank" rel="noreferrer">
                Send on WhatsApp
              </a>
              <button className="ghost" onClick={() => copy("link", url)}>{copied === "link" ? "Link copied" : "Copy link"}</button>
              {d.state === "enough" || d.state === "on" ? (
                <button className="ghost" onClick={() => copy("checkin", checkin)}>
                  {copied === "checkin" ? "Message copied" : "Copy check-in message"}
                </button>
              ) : null}
              <button className="ghost" onClick={() => (editing ? setEditing(false) : openEdit())}>
                {copied === "saved" ? "Saved" : editing ? "Close" : "Edit details"}
              </button>
            </div>
            {!organiserHasEmail && !editing ? (
              <p className="hint">Add your email to hear when people answer, when it locks, and the day before.</p>
            ) : null}

            {editing ? (
              <form className="editform" onSubmit={saveEdit} noValidate>
                <label className="field">
                  <span className="label">Where</span>
                  <input type="text" maxLength={80} value={editPlace} onChange={(e) => setEditPlace(e.target.value)} placeholder="Toit, Indiranagar" />
                </label>
                <label className="field">
                  <span className="label">Google Maps link</span>
                  <input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" value={editUrl} onChange={(e) => setEditUrl(e.target.value)} placeholder="Paste from Share in Google Maps" />
                </label>
                <label className="field">
                  <span className="label">Your email</span>
                  <input
                    type="text"
                    inputMode="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder={organiserHasEmail ? "Saved. Type a new one to replace it" : "you@example.com"}
                  />
                </label>
                {editError ? <p className="error" role="alert">{editError}</p> : null}
                <button className="primary small" type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
              </form>
            ) : null}
          </section>
        ) : (
          <footer className="foot">
            <a href="/">Planning something yourself? Make a plan in a minute.</a>
          </footer>
        )}
      </div>
    </main>
  );
}
