"use client";

import { useEffect, useRef, useState } from "react";

const R = 10;
const CIRC = 2 * Math.PI * R;

/**
 * A button you press and hold. A ring fills while you hold, and the action only happens when it's full.
 * Let go early and it empties again. Keyboard and screen readers don't need to hold: Enter or Space acts at once.
 */
export default function HoldButton({
  children,
  onHold,
  className = "",
  disabled = false,
  ms = 700,
  ariaPressed,
}: {
  children: React.ReactNode;
  onHold: () => void;
  className?: string;
  disabled?: boolean;
  ms?: number;
  ariaPressed?: boolean;
}) {
  const [holding, setHolding] = useState(false);
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fire = useRef(onHold);
  fire.current = onHold;

  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function start(e: React.PointerEvent) {
    if (disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
    setDone(false);
    setHolding(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setHolding(false);
      setDone(true);
      try {
        navigator.vibrate?.(15);
      } catch {
        /* not every phone has it */
      }
      fire.current();
      setTimeout(() => setDone(false), 900);
    }, ms);
  }

  return (
    <button
      type="button"
      className={`hold ${holding ? "holding" : ""} ${done ? "done" : ""} ${className}`}
      aria-pressed={ariaPressed}
      disabled={disabled}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        // A real press has detail > 0 and is handled by the hold. detail 0 is a keyboard or assistive tech activation.
        if (e.detail === 0 && !disabled) fire.current();
      }}
    >
      <svg className="ring" width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
        <circle className="ring-track" cx="13" cy="13" r={R} />
        <circle
          className="ring-fill"
          cx="13"
          cy="13"
          r={R}
          strokeDasharray={CIRC}
          strokeDashoffset={holding || done ? 0 : CIRC}
          style={{ transitionDuration: holding ? `${ms}ms` : "180ms" }}
        />
      </svg>
      <span>{children}</span>
    </button>
  );
}
