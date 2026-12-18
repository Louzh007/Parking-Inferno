import type { VehicleEvent } from "./events";
import { createSfxEngine, DEFAULT_SFX_PRESETS } from "./sfxPresets";

// Single-use voices terminate in the audio thread, independent of rendering stalls.
export function createFoley(ctx: AudioContext, effects: AudioNode, vehicle: AudioNode) {
  const sfx = createSfxEngine(ctx, effects);
  const texture = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = texture.getChannelData(0);
  for (let i = 0; i < samples.length; ++i) samples[i] = Math.random() * 2 - 1;
  let lastContact = -1;
  let lastPing = -1;

  function voice(dest: AudioNode, delay: number, duration: number, level: number, pan: number, rise: number) {
    const start = ctx.currentTime + delay;
    const gain = ctx.createGain();
    const stereo = ctx.createStereoPanner();
    stereo.pan.value = pan;
    gain.connect(stereo).connect(dest);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + rise);
    gain.gain.exponentialRampToValueAtTime(.00005, start + duration);
    return { start, gain };
  }

  function tone(dest: AudioNode, hz: number, endHz: number, level: number,
    duration: number, delay = 0, pan = 0, attack = .004) {
    const { start, gain } = voice(dest, delay, duration, level, pan, attack);
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(hz, start);
    osc.frequency.exponentialRampToValueAtTime(endHz, start + duration * .42);
    osc.connect(gain);
    osc.start(start);
    osc.stop(start + duration);
  }

  function rustle(dest: AudioNode, hz: number, q: number, level: number,
    duration: number, delay = 0, pan = 0, attack = .002) {
    const { start, gain } = voice(dest, delay, duration, level, pan, attack);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = hz;
    filter.Q.value = q;
    const noise = ctx.createBufferSource();
    noise.buffer = texture;
    noise.loop = true;
    noise.connect(filter).connect(gain);
    noise.start(start, Math.random());
    noise.stop(start + duration);
  }

  function chime(hz: number, delay: number, level = .1, tail = .8, pan = 0) {
    tone(effects, hz, hz, level, tail, delay, pan, .009);
    tone(effects, hz*2.004, hz*2, level*.17, tail*.47, delay, pan);
    tone(effects, hz*1.002, hz, level*.18, tail, delay+.135, -pan, .018);
  }

  function cue(name: "enter" | "win" | "lose" | "start" | "button" | "camera" | "model" | "timer") {
    switch (name) {
      case "button":
        rustle(effects, 2600, 1, .125, .065);
        tone(effects, 840, 570, .049, .074);
        break;
      case "camera":
        rustle(effects, 840, .72, .18, .29, 0, 0, .05);
        tone(effects, 320, 205, .055, .19);
        break;
      case "model":
      case "enter":
        rustle(effects, 450, .6, .32, .91, 0, -.4, .32);
        rustle(effects, 1650, .8, .16, .75, .125, .44, .23);
        tone(effects, 114, 43, .27, .88, .355);
        chime(440, .4, .09);
        chime(659.25, .49, .076, 1.15, .2);
        break;
      case "start":
        chime(587.33, 0, .065, .36);
        chime(880, .095, .06, .47);
        break;
      case "win":
        sfx.playWin(DEFAULT_SFX_PRESETS.win);
        break;
      case "lose":
        sfx.playLose(DEFAULT_SFX_PRESETS.lose);
        break;
      case "timer":
        tone(effects, 988, 988, .06, .125);
    }
  }

  function gear(reverse: boolean) {
    rustle(vehicle, 1250, 1.2, .14, .105);
    tone(vehicle, 266, 154, .095, .117);
    if (reverse) {
      tone(vehicle, 880, 880, .063, .23, .04);
      tone(vehicle, 659, 659, .067, .31, .129);
    }
  }

  function indicator(side: number, on: boolean) {
    const pitch = on ? 1220 : 960;
    rustle(vehicle, pitch, 1.8, .16, .073, 0, side*.42);
    tone(vehicle, pitch*.54, pitch*.41, .036, .066, 0, side*.42);
  }

  function event(e: VehicleEvent) {
    if (e.type === "scene") {
      if (e.cue === "warning") {
        for (const delay of [0, .29]) tone(effects, 765, 660, .085, .36, delay);
      } else if (e.cue === "wallDrop") {
        tone(effects, 128, 43, .2, .47);
        rustle(effects, 185, .58, .69, .55);
        rustle(effects, 1340, .85, .14, .32, .03);
      } else if (e.cue === "star") {
        tone(effects, 587, 594, .085, .22, 0, 0, .008);
        tone(effects, 880, 892, .095, .26, .065, 0, .008);
        tone(effects, 1175, 1192, .09, .38, .13, 0, .01);
      } else if (e.cue === "spool") {
        rustle(effects, 185, .66, .29, 3.85, 0, -.12, 2.8);
        tone(effects, 154, 367, .046, 3.42, .08, 0, 2.78);
      } else if (e.cue === "horn") {
        for (const hz of [365, 452]) tone(effects, hz, hz*.986, .045, .49, 0, -.5, .034);
        rustle(effects, 955, 2, .08, .39, 0, -.5, .025);
      } else if (e.cue === "breach") {
        rustle(effects, 630, .55, .14, 1.65, 0, -.2, .38);
        rustle(effects, 1880, .72, .06, 1.4, .2, -.12, .41);
      } else if (e.cue === "splash") {
        // Flank impact, then the wider wash and falling spray.
        rustle(effects, 135, .55, .48, 1.45, 0, .18, .095);
        rustle(effects, 470, .64, .32, 2.15, .05, .09, .29);
        for (const side of [-1, 1]) rustle(effects, 1600, .69, .105, 1.88, .19, .38*side, .48);
      } else if (e.cue === "wind") {
        // Gust front, sustained low roar, then a sweep of grit across the car.
        rustle(effects, 425, .62, .29, 4.7, 0, -.55, 1.35);
        rustle(effects, 215, .55, .45, 7.5, .6, -.15, 2.55);
        rustle(effects, 1520, .84, .16, 4.6, 1.24, .41, 1.1);
        rustle(effects, 660, .91, .22, 3.9, 3.1, .58, .86);
      } else {
        rustle(effects, 285, .65, .74, 3.6, 0, -.53, 1.05);
        rustle(effects, 1140, .8, .32, 2.6, .6, .55, .64);
        tone(effects, 178, 74, .13, 2.4, .44, .13, .65);
      }
      return;
    }
    if (e.type === "console") return cue("button");
    if (e.type === "proximity") {
      const distance = Math.max(0, Math.min(1, e.distance / 1.15));
      // Re-evaluate every sample so a rapidly approaching bumper shortens an existing gap.
      if (ctx.currentTime - lastPing < .115 + distance ** 1.55 * .59) return;
      lastPing = ctx.currentTime;
      tone(effects, 1046, 1046, .11, .145, 0, e.side * .38, .009);
      return;
    }
    if (e.type === "part") {
      if (e.part === "cheweiyi") {
        rustle(vehicle, 610, 3, .14, .65, 0, 0, .09);
        tone(vehicle, 250, e.open ? 420 : 170, .047, .62, 0, 0, .1);
        return;
      }
      const pan = e.part.toLowerCase().includes("left") ? -.4 : .4;
      const delay = e.open ? 0 : e.delay;
      rustle(vehicle, 1840, 1.3, .24, .102, delay, pan);
      rustle(vehicle, 515, 1, .48, .23, delay+.032, pan);
      tone(vehicle, e.open ? 187 : 122, e.open ? 94 : 54, e.open ? .105 : .21, .36, delay+.029, pan);
      return;
    }
    if (ctx.currentTime - lastContact < .19) return;
    lastContact = ctx.currentTime;
    sfx.playCollision(e.speed, e.surface, DEFAULT_SFX_PRESETS.collision);
  }
  return { event, indicator, gear, cue };
}
