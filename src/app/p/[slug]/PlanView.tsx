"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { authHeaders, copyText, fetchPlan, fmtWhen, getClientId, getName, setName as saveName, timeLeft } from "@/lib/client";
import { derive } from "@/lib/plan";
import type { Answer, PlanPayload } from "@/lib/types";

const ANSWERS: { value: Answer; label: string }[] = [
  { value: "yes", label: "I'm in" },
  { value: "maybe", label: "Maybe" },
  { value: "no", label: "Can't make it" },
];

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
  const [popFrom, setPopFrom] = useState<number | null>(null);
  const [copied, setCopied] = useState("");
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
  }, [load]);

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
        body: JSON.stringify({ name, answer: a, clientId: getClientId() }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || "That didn't go through. Try again.");
      saveName(name.trim());
      apply(out);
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

  const { plan, replies, isOrganiser } = data;
  const t = now + skew;
  const d = derive(plan, replies, t);
  const mine = replies.find((r) => r.mine);
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/p/${plan.slug}`;
  const seatTotal = Math.max(plan.min_people, d.yes.length);
  const closed = d.state === "off" || d.past;
  const tone = d.state === "on" && !d.past ? "on" : d.state === "off" ? "off" : "plain";
  const leftMs = Date.parse(plan.deadline) - t;

  const when = fmtWhen(plan.starts_at);
  const by = fmtWhen(plan.deadline);
  const where = plan.place ? ` at ${plan.place}` : "";
  const invite = plan.from_slug
    ? `That one didn't happen. New plan: ${plan.title}${where}, ${when}. It goes ahead if ${plan.min_people} of us are in. Answer by ${by}: ${url}`
    : `${plan.organiser_name} here. ${plan.title}${where}, ${when}. It goes ahead if ${plan.min_people} of us are in. Tap yes or no by ${by}: ${url}`;
  const checkin = `Still on: ${plan.title}${where}, ${when}. ${d.yes.length} of us are in. If you can't make it any more, change your answer here so we know: ${url}`;

  let headline = "";
  let sub = "";
  if (d.past && d.state !== "off") {
    headline = "This one has started.";
    sub = "Answers are closed.";
  } else if (d.state === "open") {
    headline = d.needed === 1 ? "Needs 1 more yes" : `Needs ${d.needed} more yeses`;
    sub = `Answers close ${by}. ${timeLeft(leftMs)} left.`;
  } else if (d.state === "enough") {
    headline = "Enough are in";
    sub = `It locks ${by}. More people can still join.`;
  } else if (d.state === "on") {
    headline = "It's on.";
    sub = `${d.yes.length} are in. See you ${when}.`;
  } else {
    headline = "It's off.";
    sub = `Only ${d.yes.length} of ${plan.min_people} said yes.`;
  }

  return (
    <main className="shell" data-tone={tone}>
      <div className="column">
        <header className="topbar">
          <a href="/" className="wordmark">extrovert</a>
        </header>

        {isOrganiser && justMade ? (
          <section className="sendbox" aria-label="Share this plan">
            <h2>Your plan is live. Send it to the group.</h2>
            <a className="primary wa" href={`https://wa.me/?text=${encodeURIComponent(invite)}`} target="_blank" rel="noreferrer">
              Send on WhatsApp
            </a>
            <button className="ghost" onClick={() => copy("link", url)}>{copied === "link" ? "Link copied" : "Copy link"}</button>
          </section>
        ) : null}

        <section className="hero">
          <p className="by">{plan.organiser_name} is asking</p>
          <h1>{plan.title}</h1>
          <p className="when">{fmtWhen(plan.starts_at)}</p>
          {plan.place ? <p className="where">{plan.place}</p> : null}
        </section>

        <section className="status" aria-live="polite">
          <ol className="seats" aria-label={`${d.yes.length} of ${plan.min_people} needed are in`}>
            {Array.from({ length: seatTotal }).map((_, i) => {
              const person = d.yes[i];
              const cls = [
                "seat",
                person ? "full" : "empty",
                i === plan.min_people && person ? "extra" : "",
                person && popFrom !== null && i >= popFrom ? "pop" : "",
              ].join(" ");
              return (
                <li key={i} className={cls} title={person?.name}>
                  {person ? person.name.trim().charAt(0).toUpperCase() : ""}
                </li>
              );
            })}
          </ol>
          <p className="count">
            <strong>{d.yes.length}</strong> of {plan.min_people} needed
          </p>
          <h2 className="headline">{headline}</h2>
          <p className="sub">{sub}</p>
        </section>

        {!closed ? (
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
              {ANSWERS.map((a) => (
                <button
                  key={a.value}
                  className={`ans ${a.value} ${mine?.answer === a.value ? "picked" : ""}`}
                  aria-pressed={mine?.answer === a.value}
                  disabled={busy !== null}
                  onClick={() => answer(a.value)}
                >
                  {busy === a.value ? "Saving…" : a.label}
                </button>
              ))}
            </div>
            <p className="hint">Only a yes counts toward the minimum. You can change your answer until it starts.</p>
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

        <section className="people" aria-label="Who's answered">
          <PeopleGroup title="In" items={d.yes.map((r) => r.name)} mine={mine?.name} />
          <PeopleGroup title="Maybe" items={d.maybe.map((r) => r.name)} mine={mine?.name} />
          <PeopleGroup title="Out" items={d.no.map((r) => r.name)} mine={mine?.name} />
          {replies.length === 0 ? <p className="hint">Nobody has answered yet.</p> : null}
        </section>

        {isOrganiser && !justMade ? (
          <section className="sendbox quiet" aria-label="Share">
            <h2>Share</h2>
            <div className="row">
              <a className="ghost" href={`https://wa.me/?text=${encodeURIComponent(invite)}`} target="_blank" rel="noreferrer">
                Send on WhatsApp
              </a>
              <button className="ghost" onClick={() => copy("link", url)}>{copied === "link" ? "Link copied" : "Copy link"}</button>
              {d.state === "enough" || d.state === "on" ? (
                <button className="ghost" onClick={() => copy("checkin", checkin)}>
                  {copied === "checkin" ? "Message copied" : "Copy check-in message"}
                </button>
              ) : null}
            </div>
          </section>
        ) : null}

        {!isOrganiser ? (
          <footer className="foot">
            <a href="/">Planning something yourself? Make a plan in a minute.</a>
          </footer>
        ) : null}
      </div>
    </main>
  );
}

function PeopleGroup({ title, items, mine }: { title: string; items: string[]; mine?: string }) {
  if (!items.length) return null;
  return (
    <div className="group">
      <h3>{title} <span>{items.length}</span></h3>
      <ul>
        {items.map((n) => (
          <li key={n}>
            {n}
            {mine && n === mine ? <em> you</em> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
