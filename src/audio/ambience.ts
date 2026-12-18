import type { Period } from "../config/drivingEnvironment";

interface AmbienceState {
  active: boolean;
  theme?: import("../config/gameLevels").LevelTheme;
  cockpit: boolean;
  rain: boolean;
  period: Period;
  sheltered: boolean;
}

const TRAFFIC = { dawn: 0.78, day: 1, dusk: 0.94, night: 0.55 };

// Fixed source rate keeps both memory and timbre independent of the sound card.
// A shared centre holds distant sounds together when listening on headphones.
const RATE = 24000;

function airTexture(ctx: AudioContext) {
  const buffer = ctx.createBuffer(2, RATE * 8, RATE);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  for (let i = 0; i < buffer.length; i++) {
    const mid = Math.random() - 0.5;
    left[i] = mid + Math.random() - 0.5;
    right[i] = mid + Math.random() - 0.5;
  }
  return buffer;
}

// One layer of small, dense splashes on the ground and another of softer
// impacts on the roof. Bake the decays into loops rather than scheduling
// individual sources from the main thread while the player is driving.
function drops(ctx: AudioContext, roof: boolean) {
  const buffer = ctx.createBuffer(2, RATE * (roof ? 13 : 11), RATE);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const count = buffer.duration * (roof ? 105 : 320);
  for (let n = 0; n < count; n++) {
    const start = Math.floor(Math.random() * buffer.length);
    const size = Math.random();
    const angle = Math.PI * (0.055 + 0.39 * Math.random());
    const l = Math.cos(angle);
    const r = Math.sin(angle);
    const pitch = (roof ? 290 : 1150) * (2.8 - 1.8 * size) * (0.8 + Math.random() * 0.4);
    const step = 2 * Math.PI * pitch / RATE;
    const decay = RATE * (roof ? 0.009 : 0.003) * (0.7 + size * 0.6);
    const damping = Math.exp(-1 / decay);
    // Advance the two resonances recursively, with no per-sample trig.
    const base = 2 * Math.cos(step);
    const overtone = 2 * Math.cos(step * 1.83);
    let a = 0, b = -Math.sin(step);
    let c = 0, d = -Math.sin(step * 1.83);
    let envelope = 0.24 + size * size;
    for (let i = 0; i < 5 * decay; i++) {
      const j = (start + i) % buffer.length;
      const ring = a + 0.42 * c;
      const nextBase = base * a - b;
      const nextOvertone = overtone * c - d;
      b = a;
      a = nextBase;
      d = c;
      c = nextOvertone;
      const noise = Math.random() - 0.5;
      const sample = (ring * (roof ? 0.52 : 0.24) + noise) * envelope * Math.min(1, i / 7);
      left[j] += sample * l;
      right[j] += sample * r;
      envelope *= damping;
    }
  }
  return buffer;
}

// Several distant gull calls separated by long rests, synthesized once on entering the bay.
function gulls(ctx: AudioContext) {
  const buffer = ctx.createBuffer(1, RATE * 24, RATE);
  const data = buffer.getChannelData(0);
  for (const [start,duration,pitch] of [[1,.76,845],[2.02,.45,990],[11.7,.87,763],[13.24,.58,830],[19,.6,682]]) {
    let phase=0;
    for (let i=0;i<duration*RATE;i++) {
      const t=i/RATE, u=t/duration;
      const hz=pitch*(.73+.45*Math.sin(Math.PI*u**.63)-.15*u+.017*Math.sin(42*t)+.01*Math.random());
      phase+=2*Math.PI*hz/RATE;
      const envelope=Math.sin(Math.PI*u)**1.9*(1-.4*u);
      data[Math.floor(start*RATE)+i]=envelope*(.48*Math.sin(phase)+.21*Math.sin(2*phase)+.1*Math.sin(3.03*phase));
    }
  }
  return buffer;
}

export function createAmbience(ctx: AudioContext, output: AudioNode) {
  const sources: AudioBufferSourceNode[] = [];
  const bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(output);

  function smooth(param: AudioParam, tau: number) {
    let last = NaN;
    return (value: number) => {
      if (value === last) return;
      last = value;
      param.setTargetAtTime(value, ctx.currentTime, tau);
    };
  }

  function loop(buffer: AudioBuffer, rate = 1) {
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    node.playbackRate.value = rate;
    node.start(0, Math.random() * buffer.duration);
    sources.push(node);
    return node;
  }

  function filter(input: AudioNode, type: BiquadFilterType, hz: number, q: number) {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = hz;
    node.Q.value = q;
    input.connect(node);
    return node;
  }

  function mix(input: AudioNode, destination: AudioNode) {
    const node = ctx.createGain();
    node.gain.value = 0;
    input.connect(node).connect(destination);
    return smooth(node.gain, 0.14);
  }

  // The cabin attenuates the outside world. Roof impacts arrive through
  // the headliner and bypass the much darker window filter.
  const outside = ctx.createGain();
  const windows = filter(outside, "lowpass", 5500, -3);
  windows.connect(bus);
  const cutoff = smooth(windows.frequency, 0.075);
  const master = smooth(bus.gain, 0.03);
  const insulation = smooth(outside.gain, 0.08);

  const air = airTexture(ctx);
  const city = mix(filter(loop(air, 0.87), "bandpass", 135, 0.76), outside);
  const breeze = mix(filter(loop(air), "bandpass", 520, 0.64), outside);
  const passing = ctx.createStereoPanner();
  filter(loop(air, 0.74), "bandpass", 325, 0.84).connect(passing);
  const traffic = mix(passing, outside);
  const pan = smooth(passing.pan, 0.14);
  const shower = mix(filter(loop(air, 1.09), "bandpass", 1250, 0.51), outside);
  const splash = mix(filter(loop(drops(ctx, false)), "lowpass", 4450, -3), outside);
  const roof = mix(filter(loop(drops(ctx, true)), "lowpass", 1900, -3), bus);

  function makeCoast() {
    const surf=mix(filter(loop(air,.72),"bandpass",215,.74),outside);
    const foam=mix(filter(loop(air,1.21),"bandpass",1680,.59),outside);
    const gull=ctx.createStereoPanner();
    loop(gulls(ctx)).connect(gull);
    const calls=mix(gull,outside);
    const bearing=smooth(gull.pan,.3);
    return (enabled: boolean, time: number, daylight: boolean) => {
      const phase=time*1.24+.35*Math.sin(time*.33);
      const swell=.5+.5*Math.sin(phase);
      surf(enabled ? .108+.26*swell**1.8 : 0);
      foam(enabled ? .016+.096*(.5+.5*Math.sin(phase-.68))**2 : 0);
      calls(enabled && daylight ? .023 : 0);
      bearing(.66*Math.sin(time*.42));
    };
  }
  let shore: ReturnType<typeof makeCoast> | undefined;
  const offset = Math.random() * 100;
  let disposed = false;
  function update({ active, cockpit, rain, period, sheltered, theme }: AmbienceState) {
    if (disposed) return;
    master(active ? 1 : 0);
    if (!active) return;
    cutoff(cockpit ? 950 : 5500);
    insulation(cockpit ? 0.6 : 1);

    const time = ctx.currentTime + offset;
    const gust = 1 + 0.18 * Math.sin(time * 0.67) + 0.13 * Math.sin(time * 1.42);
    const indoor = theme === "garage";
    const desert = theme === "desert";
    const rooftop = theme === "roof";
    const offshore = theme === "carrier";
    const coast = offshore || theme === "coast";
    if (coast) shore ??= makeCoast();
    shore?.(coast, time, !offshore && period !== "night" && !rain);
    const density = TRAFFIC[period] * (offshore ? 0 : indoor ? .14 : theme === "iceland" ? .19 : coast ? .08 : rooftop ? .28 : desert ? .38 : 1);
    city((desert ? .06 : .27) * density);
    const wind = indoor ? .012 : theme === "iceland" ? .17 : offshore ? .21 + .065 * Math.sin(time * .43) : rooftop ? .17 + .055 * Math.sin(time * .36) : desert ? .15 + .065 * Math.sin(time * .29) : .086;
    breeze(wind * gust * (rain ? 1.25 : 1));

    // A passing tyre wash drifts across the stereo field. Two different
    // time scales vary the spacing and loudness of successive passes.
    const phase = time * 0.53 + 0.47 * Math.sin(time * 0.19);
    const proximity = Math.max(0, Math.cos(phase));
    pan(0.77 * Math.sin(phase));
    traffic(0.19 * density * proximity ** 3 * (1 + 0.3 * Math.sin(time * 0.31)));

    shower(rain ? (sheltered ? 0.11 : 0.21) * (0.7 + 0.3 * gust) : 0);
    splash(rain ? (sheltered ? 0.072 : 0.22) : 0);
    roof(rain ? (sheltered ? 0.058 : cockpit ? 0.34 : 0.06) : 0);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const source of sources) {
      source.stop();
      source.disconnect();
    }
    bus.disconnect();
  }

  return { update, dispose };
}
