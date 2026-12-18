import type { LevelTheme } from "../config/gameLevels";

export const scoreTitles: Record<LevelTheme, string> = {
  city: "Night Signal",
  coast: "樱花变奏",
  desert: "红岩口哨",
  garage: "恭喜发财五福来",
  roof: "塞纳河上",
  iceland: "冰原铃儿响",
  carrier: "弹射倒计时",
};

interface ScoreState {
  enabled: boolean;
  theme?: LevelTheme;
  session: number;
  speed: number;
  duck: boolean;
}

// Keep the two original stems on one sample clock.
export function createScore(ctx: AudioContext, output: AudioNode) {
  function bus() {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(output);
    let target = 0;
    function fade(value: number, seconds: number) {
      if (target === value) return;
      target = value;
      gain.gain.setTargetAtTime(value, ctx.currentTime, seconds);
    }
    return { gain, fade };
  }
  // Keep only the current pair decoded. Each outgoing pair fades on its own
  // gains, so a fast level switch cannot turn the previous song back up.
  let theme: LevelTheme = "city";
  let session: number | undefined;
  let decoded: AudioBuffer[] | undefined;
  let loading: AbortController | undefined;
  let current: ReturnType<typeof playStems> | undefined;
  let retryAt = 0;

  function playStems(buffers: AudioBuffer[]) {
    const horizon = bus(), motion = bus();
    const when = ctx.currentTime + .06;
    const end = Math.min(...buffers.map(s => s.duration), 60);
    const sources = buffers.map((buffer, index) => {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopEnd = end;
      source.connect(index ? motion.gain : horizon.gain);
      source.start(when);
      return source;
    });
    function stop() {
      horizon.fade(0, .035);
      motion.fade(0, .035);
      sources.forEach(source => source.stop(ctx.currentTime + .22));
    }
    return { horizon, motion, stop, when };
  }

  async function loadStems() {
    const request = new AbortController();
    loading = request;
    const folder = theme === "city" ? "./audio" : `./audio/${theme}`;
    try {
      const buffers = await Promise.all(["horizon", "motion"].map(async name => {
        const response = await fetch(`${folder}/${name}.mp3`, { signal: request.signal });
        if (!response.ok) throw new Error(response.statusText);
        return ctx.decodeAudioData(await response.arrayBuffer());
      }));
      // An in-flight decode can finish after fetch was aborted.
      if (!request.signal.aborted) decoded = buffers;
    } catch {
      if (!request.signal.aborted) retryAt = ctx.currentTime + 30;
    } finally {
      if (loading === request) loading = undefined;
    }
  }

  function update(state: ScoreState) {
    const now = ctx.currentTime;
    const nextTheme = state.theme ?? "city";
    const regional = nextTheme !== "city" && nextTheme !== "carrier";
    // Restart at the opening on retry, reusing the two decoded tracks.
    if (theme !== nextTheme || (regional && session !== state.session)) {
      current?.stop();
      current = undefined;
    }
    session = state.session;
    if (theme !== nextTheme) {
      loading?.abort();
      loading = undefined;
      decoded = undefined;
      theme = nextTheme;
      retryAt = 0;
    }
    if (state.enabled && !current) {
      if (decoded) current = playStems(decoded);
      else if (!loading && now >= retryAt) void loadStems();
    }
    const level = state.duck ? .3 : 1;
    const tau = state.duck ? .052 : .32;
    // Keep the hook audible at rest. Crossfade towards the rhythm section
    // on the way up, with a longer release between short taps on the pedal.
    const drive = Math.max(0, Math.min(1, state.speed / .26));
    const melody = .69 - drive * .13;
    // Open the melody gain before the first pluck, even on a slow decode.
    const opening = regional && current && now <= current.when;
    current?.horizon.fade(state.enabled ? level * melody : 0, opening ? .012 : tau);
    current?.motion.fade(state.enabled ? level * Math.sqrt(drive) * .96 : 0,
      state.duck || !state.enabled ? .052 : drive > 0 ? .15 : .4);
  }

  function dispose() {
    loading?.abort();
    current?.stop();
  }
  return { update, dispose };
}
