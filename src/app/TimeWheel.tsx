"use client";

import { useEffect, useRef } from "react";

const ITEM = 44; // px, must match .wheel-item in globals.css
const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));
const HALVES = ["AM", "PM"];

function Column({ items, index, label, onPick }: { items: string[]; index: number; label: string; onPick: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep the wheel in step with the value, without fighting the user's finger.
  useEffect(() => {
    const el = ref.current;
    if (el && Math.abs(el.scrollTop - index * ITEM) > 2) el.scrollTop = index * ITEM;
  }, [index]);

  return (
    <div
      className="wheel-col"
      ref={ref}
      role="listbox"
      aria-label={label}
      tabIndex={0}
      onScroll={() => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          const el = ref.current;
          if (!el) return;
          const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM)));
          if (i !== index) onPick(i);
        }, 90);
      }}
    >
      <div className="wheel-pad" />
      {items.map((t, i) => (
        <div
          key={t}
          role="option"
          aria-selected={i === index}
          className={`wheel-item ${i === index ? "on" : ""}`}
          onClick={() => {
            ref.current?.scrollTo({ top: i * ITEM, behavior: "smooth" });
            onPick(i);
          }}
        >
          {t}
        </div>
      ))}
      <div className="wheel-pad" />
    </div>
  );
}

/** An alarm-clock style picker. value and onChange use 24-hour "HH:MM". */
export default function TimeWheel({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  // Always read the newest value, so two columns settling together can't overwrite each other.
  const latest = useRef(value);
  latest.current = value;

  const [h, m] = value.split(":").map(Number);
  const hour12 = h % 12 || 12;
  const pm = h >= 12;
  const minuteIdx = Math.min(11, Math.round((m || 0) / 5));

  const apply = (patch: { hour12?: number; minute?: number; pm?: boolean }) => {
    const [ch, cm] = latest.current.split(":").map(Number);
    const nextHour12 = patch.hour12 ?? (ch % 12 || 12);
    const nextPm = patch.pm ?? ch >= 12;
    const minute = patch.minute ?? cm;
    const next = `${String((nextHour12 % 12) + (nextPm ? 12 : 0)).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    latest.current = next;
    onChange(next);
  };

  return (
    <div className="wheel" aria-label="Pick a time">
      <div className="wheel-band" aria-hidden="true" />
      <Column items={HOURS} index={hour12 - 1} label="Hour" onPick={(i) => apply({ hour12: i + 1 })} />
      <Column items={MINUTES} index={minuteIdx} label="Minute" onPick={(i) => apply({ minute: i * 5 })} />
      <Column items={HALVES} index={pm ? 1 : 0} label="AM or PM" onPick={(i) => apply({ pm: i === 1 })} />
    </div>
  );
}
