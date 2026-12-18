interface DriveState {
  speed: number;
  game: boolean;
  active: boolean;
  cockpit: boolean;
  rain: boolean;
  model: string;
  w: boolean;
  a: boolean;
  s: boolean;
  d: boolean;
}

// A shared mid component keeps the contact patch centred. The independent sides
// carry tiny changes in surface texture as the left and right tyres roll over it.
function contactTexture(ctx: AudioContext) {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(2, rate * 6, rate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const decay = Math.exp(-1 / (rate * 0.025));
  let grain = 0;
  for (let i = 0; i < left.length; i++) {
    grain *= decay;
    if (Math.random() < 14 / rate) grain += Math.random() * 0.75;
    const level = 0.84 + Math.min(grain, 0.85);
    const mid = (Math.random() - 0.5) * 1.5;
    left[i] = level * (mid + (Math.random() - 0.5) * 1.3);
    right[i] = level * (mid + (Math.random() - 0.5) * 1.3);
  }
  return buffer;
}

/** All sources stay phase-continuous across shifts, changes of camera and weather. */
export function createPowertrain(ctx: AudioContext, output: AudioNode) {
  const buffer = contactTexture(ctx);
  const sources: AudioScheduledSourceNode[] = [];
  const bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(output);

  function texture(offset: number) {
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    node.start(0, offset);
    sources.push(node);
    return node;
  }

  // Don't enqueue identical targets at display refresh rate while cruising.
  function target(param: AudioParam, tau: number) {
    let previous = NaN;
    return (value: number) => {
      if (value === previous) return;
      previous = value;
      param.setTargetAtTime(value, ctx.currentTime, tau);
    };
  }

  function fader(input: AudioNode, tau: number) {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    input.connect(gain).connect(bus);
    return target(gain.gain, tau);
  }

  function band(input: AudioNode, centre: number, q: number, tau = 0.06) {
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = centre;
    filter.Q.value = q;
    input.connect(filter);
    const pitch = target(filter.frequency, 0.045);
    const volume = fader(filter, tau);
    return (hz: number, rms: number) => {
      pitch(hz);
      // Approximate equivalent noise bandwidth. Keeps a sweeping resonance
      // from gaining 3 dB per octave and compensates for the device sample rate.
      volume(rms * Math.sqrt((3 * q * ctx.sampleRate) / (Math.PI * hz)));
    };
  }

  const surface = texture(0);
  const air = texture(1.91);
  const contactRate = target(surface.playbackRate, 0.065);
  const chassis = band(surface, 90, 1.3);
  const tread = band(surface, 360, 0.85);
  const spray = band(surface, 2400, 0.85, 0.095);
  const wind = band(air, 380, 0.63, 0.17);
  const pads = band(air, 1050, 2.5, 0.035);
  const scrub = band(surface, 670, 5.5, 0.085);

  // The second harmonic carries the motor pitch. Uneven lower orders give
  // it weight, and the upper orders come through on small speakers under load.
  const rotor = ctx.createOscillator();
  const partials = new Float32Array([
    0, .46, 1, .31, .55, .16, .32, .08, .27, .045, .09, .035, .14, 0, 0, 0, .075,
  ]);
  rotor.frequency.value = 21;
  rotor.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(partials.length), partials));
  const rpm = target(rotor.frequency, .035);
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.Q.value = -3;
  rotor.connect(tone);
  const brightness = target(tone.frequency, .045);
  const torque = fader(tone, .035);
  rotor.start();
  sources.push(rotor);

  // Small irregular speed fluctuations broaden the harmonics together. The
  // low end stays centred while the stereo resonances sweep past it.
  const motor = texture(3.76);
  const flutter = ctx.createBiquadFilter();
  flutter.type = "lowpass";
  flutter.frequency.value = 32;
  const depth = ctx.createGain();
  depth.gain.value = 0;
  motor.connect(flutter).connect(depth).connect(rotor.detune);
  const roughness = target(depth.gain, .06);
  const growl = band(motor, 100, 2.3, .04);
  const mesh = band(motor, 240, 4.8, .045);
  const regen = band(motor, 300, 7, .04);

  const master = target(bus.gain, .022);
  let previousSpeed = 0;
  let lastRise = -1;
  let disposed = false;
  function update(state: DriveState) {
    if (disposed) return;
    const { active, speed, game, w, s, a, d, model, cockpit } = state;
    const moving = active && Math.abs(speed) >= .006;
    const wet = game && state.rain;
    const ultra = model === "su7U2";
    const suv = model === "xiaomi-yu7";
    const reverse = speed < 0;
    const braking = reverse ? w : s;
    const powered = moving && !braking && (w || s);
    // The carrier allows another 50% of wheel travel above the lot limit.
    const travel = moving ? Math.min(1.5, Math.abs(speed) / (game ? .3 : .79)) : 0;
    const v = Math.min(1, travel);
    const roll = Math.sqrt(v);

    // Hold the attack across uneven physics frames. At the limiter the
    // motor settles into a quieter sustain even with the accelerator held.
    const now = ctx.currentTime;
    if (!powered) lastRise = -1;
    else if (Math.abs(speed) > Math.abs(previousSpeed) || speed * previousSpeed <= 0) lastRise = now;
    previousSpeed = moving ? speed : 0;
    const pull = Math.max(0, Math.min(1, 1.4 - (now - lastRise) / .32));
    const load = powered ? .48 + .52 * pull : braking ? .10 : .16;
    const drive = roll * (reverse ? .36 : 1) * (ultra ? 1.1 : suv ? .96 : 1);
    const hz = (42 + 88 * travel) * (ultra ? 1.09 : suv ? .9 : 1);

    master(moving ? 1 : 0);
    rpm(hz / 2);
    brightness(hz * (2.2 + 6 * load));
    roughness((640 + 2450 * load) * Math.sqrt(ctx.sampleRate / 48000));
    torque(drive * load * (cockpit ? .185 : .16));
    // Keep broadband texture behind the pitched rotor, even on lift-off.
    growl(hz * 1.48, drive * load * .017);
    mesh(hz * (ultra ? 4.8 : 4), drive * (.0015 + load * .007));
    regen(hz * 5.6, powered ? 0 : drive * (braking ? .008 : .0045));

    const corner = game && a !== d ? Math.max(0, (v - .34) / .66) : 0;
    const rate = .58 + .56 * v;
    const road = .12 * Math.sqrt(rate) * roll * (reverse ? .65 : 1);
    contactRate(rate);
    chassis((suv ? 68 : 79) + 34 * v, road * (suv ? .033 : .027));
    tread(260 + 360 * v, road * (wet ? .013 : .017));
    wind(190 + 270 * travel, .10 * v * travel * (reverse ? .009 : cockpit ? .018 : .026));
    spray(1450 + 1550 * roll, wet ? road * .024 : 0);
    pads(800 + 470 * roll, braking ? .012 * roll : 0);
    scrub(530 + 340 * v, corner * road * (wet ? .009 : .017));
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const node of sources) {
      node.stop();
      node.disconnect();
    }
    bus.disconnect();
  }
  return { update, dispose };
}
