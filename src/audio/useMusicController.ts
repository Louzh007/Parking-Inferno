import { useEffect, useRef, type RefObject } from "react";
import { isSheltered } from "../components/parking/rainShelter";
import { Vector3, type Group } from "three";
import { useGameTimerStore, useInputStore } from "../components/state";
import { useDrivingEnvironment } from "../config/drivingEnvironment";
import { createAmbience } from "./ambience";
import { listenToVehicle } from "./events";
import { createFoley } from "./foley";
import { createPowertrain } from "./powertrain";
import { createScore } from "./score";
import { useAudioSettings } from "./settings";

interface AudioScene {
  wheelSpeedRef: RefObject<number>;
  carRef: RefObject<Group | null>;
  gameResult: "win" | "lose" | null;
  loadingLevel: boolean;
  gameSessionKey: number;
  gameIntroActive: boolean;
  theme?: import("../config/gameLevels").LevelTheme;
  cockpit: boolean;
  editor: boolean;
  model: string;
}

function createMix(ctx: AudioContext, read: () => AudioScene) {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -8;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = .002;
  limiter.release.value = .15;
  const output = ctx.createGain();
  output.gain.value = 0;
  limiter.connect(output).connect(ctx.destination);

  const channel = () => {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(limiter);
    return gain;
  };
  const music = channel(), effects = channel(), vehicle = channel(), environment = channel();
  const cabin = ctx.createBiquadFilter();
  cabin.type = "lowpass";
  cabin.frequency.value = 16000;
  cabin.Q.value = -3;
  cabin.connect(vehicle);

  const drive = createPowertrain(ctx, cabin);
  const ambience = createAmbience(ctx, environment);
  const foley = createFoley(ctx, effects, vehicle);
  const score = createScore(ctx, music);
  const volume = () => {
    const settings = useAudioSettings.getState();
    const buses = { music, effects, vehicle, environment };
    for (const key of Object.keys(buses) as (keyof typeof buses)[]) {
      buses[key].gain.setTargetAtTime(settings[key], ctx.currentTime, .014);
    }
    output.gain.setTargetAtTime(settings.muted ? 0 : .91, ctx.currentTime, .009);
  };
  volume();
  const unsubscribe = useAudioSettings.subscribe(volume);
  let previous = read();
  let duckUntil = 0;
  let side = 0;
  let turnStarted = 0;
  let phase = -1;
  let gear = 0;
  let stopped = 0;
  let timer = 0;
  let cockpit = false;
  const position = new Vector3();
  function duck(seconds: number) { duckUntil = Math.max(duckUntil, ctx.currentTime + seconds); }

  const stopListening = listenToVehicle(event => {
    const scene = read();
    if (scene.editor || scene.loadingLevel || scene.gameIntroActive || scene.gameResult ||
      document.hidden || useAudioSettings.getState().muted) return;
    if (event.type === "contact") duck(.48);
    if (event.type === "proximity") duck(.26);
    foley.event(event);
  });

  function update() {
    if (document.hidden) return;
    const state = read();
    const settings = useAudioSettings.getState();
    const now = ctx.currentTime;
    const active = !state.editor && !state.gameIntroActive && !state.gameResult && !state.loadingLevel;
    const speed = active ? state.wheelSpeedRef.current : 0;
    const keys = useInputStore.getState().keys;
    const weather = useDrivingEnvironment.getState();
    const inside = state.cockpit;
    const session = state.gameSessionKey !== previous.gameSessionKey;
    if (session) duckUntil = 0;
    if (state.gameIntroActive && !previous.gameIntroActive) foley.cue("enter");
    if (active && previous.gameIntroActive) foley.cue("start");
    if (state.gameResult && state.gameResult !== previous.gameResult) {
      foley.cue(state.gameResult);
      duck(1.6);
    }
    if (!session && state.model !== previous.model) { foley.cue("model"); duck(.86); }
    if (inside !== cockpit) {
      cabin.frequency.setTargetAtTime(inside ? 1650 : 16000, now, .066);
      if (active) foley.cue("camera");
      cockpit = inside;
    }

    if (session || !active) {
      gear = 0;
      side = 0;
      timer = 0;
    } else {
      const moving = Math.abs(speed) > .006;
      if (moving) {
        const next = Math.sign(speed);
        if (next !== gear) foley.gear(next < 0);
        gear = next;
        stopped = now;
      } else if (now - stopped > .55) gear = 0;

      const direction = Number(keys.d) - Number(keys.a);
      if (direction !== side) {
        turnStarted = now;
        side = direction;
        phase = -1;
      }
      const blink = Math.floor((now - turnStarted) / .36);
      if (side && blink !== phase) {
        foley.indicator(side, blink % 2 === 0);
        phase = blink;
      }
      const remaining = useGameTimerStore.getState().remainingTime;
      if (remaining !== timer && remaining > 0 && remaining <= 5) foley.cue("timer");
      timer = remaining;
    }
    drive.update({ ...keys, speed, game: true, active, cockpit, rain: weather.rain && state.theme !== "garage", model: state.model });
    const car = state.carRef.current;
    if (weather.rain && car) car.getWorldPosition(position);
    ambience.update({
      active, cockpit, theme: state.theme, rain: weather.rain && state.theme !== "garage", period: weather.period,
      sheltered: weather.rain && !!car && isSheltered(position.x, position.y, position.z),
    });
    score.update({
      enabled: (active || state.gameIntroActive) && !settings.muted && settings.music > 0,
      speed, theme: state.theme, session: state.gameSessionKey,
      duck: state.gameIntroActive || now < duckUntil || gear < 0,
    });
    previous = state;
  }
  const click = (event: MouseEvent) => {
    if (!(event.target instanceof Element) || event.target.closest("[data-audio-control]")) return;
    if (event.target.closest("button:not(:disabled), [role=switch], .game-period")) foley.cue("button");
  };
  document.addEventListener("click", click, true);
  const interval = window.setInterval(update, 40);
  update();
  return () => {
    clearInterval(interval);
    document.removeEventListener("click", click, true);
    unsubscribe();
    stopListening();
    drive.dispose();
    ambience.dispose();
    score.dispose();
  };
}

/** One context for the whole app. Scene and speed changes never recreate the sources. */
export function useMusicController(scene: AudioScene) {
  const latest = useRef(scene);
  useEffect(() => { latest.current = scene; }, [scene]);
  useEffect(() => {
    let ctx: AudioContext | undefined;
    let cleanup: (() => void) | undefined;
    const unlock = () => {
      if (document.hidden || !window.AudioContext) return;
      if (!ctx) {
        try {
          ctx = new AudioContext({ latencyHint: "interactive" });
          cleanup = createMix(ctx, () => latest.current);
        } catch {
          void ctx?.close();
          return;
        }
      }
      if (ctx.state !== "running") void ctx.resume().catch(() => undefined);
    };
    const visibility = () => {
      if (!ctx) return;
      if (document.hidden) void ctx.suspend().catch(() => undefined);
      else unlock();
    };
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock, true);
      document.removeEventListener("visibilitychange", visibility);
      cleanup?.();
      void ctx?.close();
    };
  }, []);
}
