import { introLeft, introRight, prepareIntroArt } from "./introArt";
import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";

const MASK_IN_MS = 160;
const SLIDE_IN_MS = 380;
const STAGGER_MS = 40;
const COVERED_MS = SLIDE_IN_MS + STAGGER_MS;
const HOLD_MS = 440;
const SLIDE_OUT_MS = 280;
const MASK_FADE_START_OFFSET = 180;
const MASK_FADE_MS = 320;

const EASE_IN_SMOOTH = "cubic-bezier(0.16, 1, 0.3, 1)";
const EASE_OUT_SNAP = "cubic-bezier(0.55, 0, 1, 0.45)";

type IntroPhase = "idle" | "entering" | "shown" | "exiting" | "fading";

const root: CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 8000,
  pointerEvents: "auto",
  contain: "strict",
};

const maskBase: CSSProperties = {
  position: "absolute",
  inset: 0,
  background: "rgba(20, 11, 5, 0.88)",
  willChange: "opacity",
};

const stage: CSSProperties = {
  position: "absolute",
  inset: 0,
  overflow: "hidden",
  pointerEvents: "none",
};

const artBase: CSSProperties = {
  position: "absolute",
  inset: 0,
  width: "100%",
  height: "100%",
  objectFit: "var(--intro-fit, cover)" as CSSProperties["objectFit"],
  objectPosition: "center center",
  pointerEvents: "none",
  userSelect: "none",
  willChange: "transform, opacity",
  backfaceVisibility: "hidden",
};

type Props = {
  active: boolean;
  onComplete: () => void;
};

export function GameStartIntro({ active, onComplete }: Props) {
  const [phase, setPhase] = useState<IntroPhase>("idle");
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const timer = window.setTimeout(prepareIntroArt, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!active) {
      setPhase("idle");
      return;
    }

    setPhase("entering");
    let slide = 0;
    const timers: number[] = [];
    const frame = requestAnimationFrame(() => {
      slide = requestAnimationFrame(() => {
        setPhase("shown");
        const exit = COVERED_MS + HOLD_MS;
        const fade = exit + MASK_FADE_START_OFFSET;
        timers.push(
          window.setTimeout(() => setPhase("exiting"), exit),
          window.setTimeout(() => setPhase("fading"), fade),
          window.setTimeout(() => onCompleteRef.current(), fade + MASK_FADE_MS + 30),
        );
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(slide);
      timers.forEach(t => window.clearTimeout(t));
    };
  }, [active]);

  if (!active || phase === "idle") return null;

  const isAtCenter = phase === "shown";
  const isExiting = phase === "exiting" || phase === "fading";
  const maskVisible = phase === "shown" || phase === "exiting";

  const artDuration = isExiting ? SLIDE_OUT_MS : SLIDE_IN_MS;
  const artEasing = isExiting ? EASE_OUT_SNAP : EASE_IN_SMOOTH;
  const artTransition = (delay = 0) =>
    phase === "entering"
      ? "none"
      : `transform ${artDuration}ms ${artEasing} ${delay}ms, opacity ${Math.round(artDuration * 0.85)}ms ease ${delay}ms`;

  const maskStyle: CSSProperties = {
    ...maskBase,
    opacity: maskVisible ? 1 : 0,
    transition:
      phase === "entering"
        ? "none"
        : `opacity ${phase === "fading" ? MASK_FADE_MS : MASK_IN_MS}ms ease-out`,
  };

  const leftArt: CSSProperties = {
    ...artBase,
    transform: isAtCenter
      ? "translate3d(0, 0, 0) scale(1)"
      : "translate3d(-105vw, 24vh, 0) scale(0.92)",
    opacity: isAtCenter ? 1 : 0,
    transition: artTransition(),
  };

  const rightArt: CSSProperties = {
    ...artBase,
    transform: isAtCenter
      ? "translate3d(0, 0, 0) scale(1)"
      : "translate3d(105vw, -24vh, 0) scale(0.92)",
    opacity: isAtCenter ? 1 : 0,
    transition: artTransition(STAGGER_MS),
  };

  return (
    <div style={root} aria-hidden>
      <div style={maskStyle} />
      <div style={stage}>
        <img
          src={introLeft}
          alt=""
          draggable={false}
          decoding="async"
          style={leftArt}
        />
        <img
          src={introRight}
          alt=""
          draggable={false}
          decoding="async"
          style={rightArt}
        />
      </div>
    </div>
  );
}
