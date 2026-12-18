export type CollisionPreset = "realistic" | "cinematic" | "sample" | "legacy";
export type WinPreset = "racing" | "luxury" | "sample" | "legacy";
export type LosePreset = "comic" | "cyber" | "sample" | "legacy";

export interface SfxPresetSelection {
  collision: CollisionPreset;
  win: WinPreset;
  lose: LosePreset;
}

export const DEFAULT_SFX_PRESETS: SfxPresetSelection = {
  collision: "cinematic",
  win: "luxury",
  lose: "sample",
};

const BASE_SFX = `${import.meta.env.BASE_URL}audio/sfx/`;

/** 生成立体声车库/空间脉冲响应，让碰撞与结算短乐具备真实物理空间感而非干瘪蜂鸣 */
function createStudioReverbBuffer(ctx: AudioContext, duration = 1.35): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * duration);
  const buffer = ctx.createBuffer(2, length, rate);

  // 早期离散反射（毫秒级左右耳错位，建立车库/场地声场宽度）
  const earlyTaps: Array<[number, number, number]> = [
    [0.011, 0.52, 0.34],
    [0.019, 0.31, 0.48],
    [0.031, 0.38, 0.24],
    [0.047, 0.22, 0.36],
    [0.068, 0.25, 0.19],
    [0.092, 0.16, 0.22],
  ];

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      // 指数衰减 + 随时间高频吸收（模拟真实混凝土墙面对高频的阻尼）
      const env = Math.exp(-t * 4.4);
      const white = Math.random() * 2 - 1;
      const damp = Math.max(0.08, 0.42 - t * 0.28);
      lp += (white - lp) * damp;
      data[i] = lp * env * 0.55;
    }
    for (const [sec, lGain, rGain] of earlyTaps) {
      const idx = Math.floor(sec * rate);
      if (idx < length) {
        data[idx] += (ch === 0 ? lGain : rGain) * 0.72;
      }
    }
  }
  return buffer;
}

/** 模拟暖感软削波曲线，增加撞击瞬态与合成铜管的厚度与打击力 */
function createSoftClipCurve(drive = 2.6, samples = 1024): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

function createNoiseBuffer(ctx: AudioContext, seconds = 1.5): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      out[i] = Math.random() * 2 - 1;
    }
  }
  return buffer;
}

export function createSfxEngine(ctx: AudioContext, effectsDest: AudioNode) {
  const noiseBuf = createNoiseBuffer(ctx);

  // 共享空间混响总线（仅用一套 ConvolverNode，避免每次触发重复分配）
  const reverbSend = ctx.createGain();
  reverbSend.gain.value = 1;
  const convolver = ctx.createConvolver();
  convolver.buffer = createStudioReverbBuffer(ctx, 1.35);
  const reverbLP = ctx.createBiquadFilter();
  reverbLP.type = "lowpass";
  reverbLP.frequency.value = 5400;
  const reverbReturn = ctx.createGain();
  reverbReturn.gain.value = 0.46;
  reverbSend.connect(convolver).connect(reverbLP).connect(reverbReturn).connect(effectsDest);

  // 共享暖感软削波压缩总线（用于碰撞重击与铜管厚重层）
  const punchSend = ctx.createGain();
  punchSend.gain.value = 1;
  const shaper = ctx.createWaveShaper();
  shaper.curve = createSoftClipCurve(2.8);
  shaper.oversample = "2x";
  const punchOut = ctx.createGain();
  punchOut.gain.value = 0.9;
  punchSend.connect(shaper).connect(punchOut).connect(effectsDest);

  // 预缓存音效目录里的 mp3 采样，供 sample 方案零延迟触发
  const sampleCache = new Map<string, AudioBuffer | null>();
  const samplePromises = new Map<string, Promise<AudioBuffer | null>>();

  function preloadSample(file: string): Promise<AudioBuffer | null> {
    if (sampleCache.has(file)) return Promise.resolve(sampleCache.get(file) ?? null);
    const existing = samplePromises.get(file);
    if (existing) return existing;
    if (typeof fetch !== "function") return Promise.resolve(null);
    const task = fetch(`${BASE_SFX}${file}`)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
      .then((buf) => {
        sampleCache.set(file, buf);
        return buf;
      })
      .catch(() => {
        sampleCache.set(file, null);
        return null;
      });
    samplePromises.set(file, task);
    return task;
  }

  // 仅预加载当前默认使用的 Failure.mp3；其他采样按需懒加载，避免多余网络与内存开销
  void preloadSample("Failure.mp3");

  function route(
    node: AudioNode,
    pan: number,
    dry = 1,
    wet = 0,
    usePunch = false,
  ) {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    node.connect(panner);
    if (dry > 0) {
      const g = ctx.createGain();
      g.gain.value = dry;
      panner.connect(g).connect(usePunch ? punchSend : effectsDest);
    }
    if (wet > 0) {
      const g = ctx.createGain();
      g.gain.value = wet;
      panner.connect(g).connect(reverbSend);
    }
  }

  /** 带可控波形、弯音、包络、饱和与混响的基础音色 */
  function synthTone(opts: {
    type?: OscillatorType;
    hz: number;
    endHz?: number;
    pitchCurveTime?: number;
    level: number;
    duration: number;
    delay?: number;
    attack?: number;
    pan?: number;
    wet?: number;
    punch?: boolean;
    lpStart?: number;
    lpEnd?: number;
    lpQ?: number;
    vibratoHz?: number;
    vibratoDepth?: number;
  }) {
    const {
      type = "sine",
      hz,
      endHz = hz,
      pitchCurveTime,
      level,
      duration,
      delay = 0,
      attack = 0.005,
      pan = 0,
      wet = 0.14,
      punch = false,
      lpStart,
      lpEnd,
      lpQ = 1.2,
      vibratoHz,
      vibratoDepth,
    } = opts;
    const t0 = ctx.currentTime + 0.012 + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(18, hz), t0);
    if (endHz !== hz) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(18, endHz),
        t0 + (pitchCurveTime ?? duration * 0.45),
      );
    }

    if (vibratoHz && vibratoDepth) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(vibratoHz, t0);
      lfoGain.gain.setValueAtTime(0, t0);
      lfoGain.gain.linearRampToValueAtTime(vibratoDepth, t0 + Math.min(0.18, duration * 0.4));
      lfo.connect(lfoGain).connect(osc.frequency);
      lfo.start(t0);
      lfo.stop(t0 + duration + 0.03);
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(level, t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    let chain: AudioNode = osc;
    if (lpStart !== undefined) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.value = lpQ;
      filter.frequency.setValueAtTime(lpStart, t0);
      if (lpEnd !== undefined && lpEnd !== lpStart) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, lpEnd), t0 + duration * 0.8);
      }
      chain.connect(filter);
      chain = filter;
    }

    chain.connect(env);
    route(env, pan, 1, wet, punch);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  /** 带滤波器扫频与空间混响的噪声/瞬态层 */
  function noiseBurst(opts: {
    filterType?: BiquadFilterType;
    hz: number;
    endHz?: number;
    q?: number;
    level: number;
    duration: number;
    delay?: number;
    attack?: number;
    pan?: number;
    wet?: number;
    punch?: boolean;
  }) {
    const {
      filterType = "bandpass",
      hz,
      endHz = hz,
      q = 1,
      level,
      duration,
      delay = 0,
      attack = 0.002,
      pan = 0,
      wet = 0.15,
      punch = false,
    } = opts;
    const t0 = ctx.currentTime + 0.012 + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(30, hz), t0);
    if (endHz !== hz) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(30, endHz), t0 + duration * 0.85);
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(level, t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(filter).connect(env);
    route(env, pan, 1, wet, punch);
    src.start(t0, Math.random() * 0.8);
    src.stop(t0 + duration + 0.03);
  }

  /** FM 金属/钣金瞬态褶皱声（模拟保险杠硬碰与金属形变） */
  function fmCrunch(opts: {
    carrierHz: number;
    modHz: number;
    modIndex: number;
    level: number;
    duration: number;
    delay?: number;
    pan?: number;
    wet?: number;
    punch?: boolean;
  }) {
    const {
      carrierHz,
      modHz,
      modIndex,
      level,
      duration,
      delay = 0,
      pan = 0,
      wet = 0.2,
      punch = true,
    } = opts;
    const t0 = ctx.currentTime + 0.012 + delay;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const env = ctx.createGain();

    carrier.type = "triangle";
    carrier.frequency.setValueAtTime(carrierHz, t0);
    carrier.frequency.exponentialRampToValueAtTime(Math.max(35, carrierHz * 0.42), t0 + duration);

    mod.type = "sawtooth";
    mod.frequency.setValueAtTime(modHz, t0);
    modGain.gain.setValueAtTime(modIndex, t0);
    modGain.gain.exponentialRampToValueAtTime(12, t0 + duration * 0.72);

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(level, t0 + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    mod.connect(modGain).connect(carrier.frequency);
    carrier.connect(env);
    route(env, pan, 1, wet, punch);

    mod.start(t0);
    carrier.start(t0);
    mod.stop(t0 + duration + 0.03);
    carrier.stop(t0 + duration + 0.03);
  }

  /** 双失谐立体声合成铜管（胜利 Fanfare 与喜剧长号的核心厚度音色） */
  function brassVoice(opts: {
    hz: number;
    endHz?: number;
    pitchCurveTime?: number;
    level: number;
    duration: number;
    delay?: number;
    attack?: number;
    pan?: number;
    bright?: number;
    wet?: number;
    detuneCents?: number;
    vibratoHz?: number;
    vibratoDepth?: number;
    wahPeakHz?: number;
  }) {
    const {
      hz,
      endHz = hz,
      pitchCurveTime,
      level,
      duration,
      delay = 0,
      attack = 0.02,
      pan = 0,
      bright = 3600,
      wet = 0.34,
      detuneCents = 8,
      vibratoHz,
      vibratoDepth,
      wahPeakHz,
    } = opts;
    const t0 = ctx.currentTime + 0.012 + delay;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = wahPeakHz ? 3.2 : 1.5;

    if (wahPeakHz) {
      filter.frequency.setValueAtTime(bright * 0.35, t0);
      filter.frequency.exponentialRampToValueAtTime(wahPeakHz, t0 + Math.min(0.11, duration * 0.28));
      filter.frequency.exponentialRampToValueAtTime(Math.max(260, bright * 0.28), t0 + duration * 0.92);
    } else {
      filter.frequency.setValueAtTime(Math.max(320, bright * 0.28), t0);
      filter.frequency.exponentialRampToValueAtTime(bright, t0 + Math.min(0.075, duration * 0.25));
      filter.frequency.exponentialRampToValueAtTime(Math.max(480, bright * 0.45), t0 + duration * 0.9);
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(level, t0 + attack);
    env.gain.setValueAtTime(level * 0.88, t0 + Math.min(duration * 0.55, attack + 0.12));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    const offsets = [-detuneCents, detuneCents];
    for (const cents of offsets) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      const ratio = Math.pow(2, cents / 1200);
      osc.frequency.setValueAtTime(hz * ratio, t0);
      if (endHz !== hz) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(24, endHz * ratio),
          t0 + (pitchCurveTime ?? duration * 0.8),
        );
      }
      if (vibratoHz && vibratoDepth) {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.setValueAtTime(vibratoHz, t0);
        lfoGain.gain.setValueAtTime(0, t0);
        lfoGain.gain.linearRampToValueAtTime(vibratoDepth, t0 + Math.min(0.2, duration * 0.38));
        lfo.connect(lfoGain).connect(osc.frequency);
        lfo.start(t0);
        lfo.stop(t0 + duration + 0.04);
      }
      osc.connect(filter);
      osc.start(t0);
      osc.stop(t0 + duration + 0.04);
    }

    filter.connect(env);
    route(env, pan, 0.85, wet, true);
  }

  /** 温暖玻璃电钢/马林巴音色（高端智能座舱胜利音色） */
  function glassBellVoice(hz: number, delay: number, level: number, duration: number, pan = 0) {
    // 基音 + 轻微非谐波 2.756x 玻璃泛音 + 柔和八度尾音
    synthTone({
      type: "sine",
      hz,
      level,
      duration,
      delay,
      attack: 0.006,
      pan,
      wet: 0.42,
    });
    synthTone({
      type: "triangle",
      hz: hz * 2,
      level: level * 0.24,
      duration: duration * 0.52,
      delay,
      attack: 0.004,
      pan: pan * 0.7,
      wet: 0.35,
    });
    synthTone({
      type: "sine",
      hz: hz * 3.005,
      level: level * 0.11,
      duration: duration * 0.26,
      delay,
      attack: 0.002,
      pan: -pan * 0.5,
      wet: 0.45,
    });
  }

  function playSampleBuffer(file: string, rate = 1, level = 0.72, wet = 0.22, punch = false) {
    const startWith = (buf: AudioBuffer | null) => {
      if (!buf) return false;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.value = level;
      src.connect(gain);
      route(gain, 0, 1, wet, punch);
      src.start(ctx.currentTime + 0.008);
      return true;
    };
    const cached = sampleCache.get(file);
    if (cached) {
      startWith(cached);
      return true;
    }
    void preloadSample(file).then(startWith);
    return false;
  }

  // =========================================================================
  // 1. 碰撞音效（4 套对比方案：realistic / cinematic / sample / legacy）
  // =========================================================================
  function playCollision(speed: number, surface: string | undefined, preset: CollisionPreset) {
    const strength = 0.28 + 0.72 * Math.min(1, speed / 0.24);
    const scrape = speed <= 0.055;
    const pitch = 0.93 + Math.random() * 0.14;
    const cone = surface === "xuegaotong";
    const metal = ["fence", "gate-arm", "dianpingche", "lixiangbaimo", "shopping-cart"].includes(
      surface ?? "",
    );

    if (preset === "legacy") {
      const oldStrength = 0.21 + 0.79 * Math.min(1, speed / 0.26);
      noiseBurst({ hz: 1700 * pitch, q: 0.9, level: oldStrength * 0.58, duration: 0.17, wet: 0 });
      noiseBurst({ hz: 345 * pitch, q: 0.82, level: oldStrength * 1.36, duration: 0.49, delay: 0.012, wet: 0 });
      synthTone({
        hz: (cone ? 290 : 115) * pitch,
        endHz: cone ? 163 : 46,
        level: oldStrength * 0.39,
        duration: 0.56,
        wet: 0,
      });
      if (metal) {
        for (const hz of [344, 554, 895, 1565]) {
          synthTone({
            hz: hz * pitch,
            endHz: hz * pitch * 0.986,
            level: 0.058 * oldStrength,
            duration: 0.55 + Math.random() * 0.5,
            delay: 0.017,
            wet: 0,
          });
        }
      }
      noiseBurst({ hz: cone ? 650 : 2150, q: 1.2, level: oldStrength * 0.25, duration: 0.46, delay: 0.08, pan: 0.23, wet: 0 });
      return;
    }

    if (preset === "sample") {
      // 原 Crash.mp3 采样 + 音高微随机 + 底层 Sub 增强 + 材质共鸣
      const rate = (cone ? 1.18 : 0.95) * pitch;
      playSampleBuffer("Crash.mp3", rate, 0.78 * strength, 0.24, true);
      synthTone({
        type: "sine",
        hz: (cone ? 185 : 108) * pitch,
        endHz: cone ? 92 : 34,
        pitchCurveTime: 0.13,
        level: (scrape ? 0.3 : 0.56) * strength,
        duration: 0.28,
        attack: 0.002,
        wet: 0.18,
        punch: true,
      });
      if (metal) {
        for (const [hz, pan] of [[520, -0.3], [980, 0.25], [1740, -0.15]] as const) {
          synthTone({
            type: "triangle",
            hz: hz * pitch,
            endHz: hz * pitch * 0.96,
            level: 0.08 * strength,
            duration: 0.42,
            delay: 0.012,
            pan,
            wet: 0.34,
          });
        }
      }
      return;
    }

    if (preset === "cinematic") {
      // 方案 B：电影大片硬核碰撞（更强低音炮、更脆钣金挤压、更宽立体声碎屑）
      if (cone) {
        synthTone({
          type: "triangle",
          hz: 245 * pitch,
          endHz: 112,
          pitchCurveTime: 0.09,
          level: 0.62 * strength,
          duration: 0.24,
          attack: 0.002,
          wet: 0.26,
          punch: true,
        });
        synthTone({
          type: "sine",
          hz: 195 * pitch,
          endHz: 118,
          pitchCurveTime: 0.07,
          level: 0.32 * strength,
          duration: 0.18,
          delay: 0.115,
          pan: 0.28,
          wet: 0.22,
        });
        noiseBurst({
          filterType: "bandpass",
          hz: 960 * pitch,
          endHz: 420,
          q: 1.4,
          level: 0.45 * strength,
          duration: 0.14,
          wet: 0.22,
          punch: true,
        });
        return;
      }

      // 胸腔震感 Sub Drop
      synthTone({
        type: "sine",
        hz: 148 * pitch,
        endHz: 27,
        pitchCurveTime: 0.16,
        level: (scrape ? 0.38 : 0.78) * strength,
        duration: 0.44,
        attack: 0.002,
        wet: 0.28,
        punch: true,
      });
      // 双声道 FM 钣金撕裂瞬态
      fmCrunch({
        carrierHz: 195 * pitch,
        modHz: 562 * pitch,
        modIndex: scrape ? 240 : 620,
        level: (scrape ? 0.28 : 0.52) * strength,
        duration: scrape ? 0.12 : 0.18,
        pan: -0.22,
        wet: 0.32,
        punch: true,
      });
      fmCrunch({
        carrierHz: 318 * pitch,
        modHz: 874 * pitch,
        modIndex: scrape ? 180 : 480,
        level: (scrape ? 0.22 : 0.36) * strength,
        duration: 0.15,
        delay: 0.014,
        pan: 0.26,
        wet: 0.36,
        punch: true,
      });
      // 高能冲击爆裂噪声 + 立体声碎屑/玻璃颗粒尾音
      noiseBurst({
        filterType: "bandpass",
        hz: 1150 * pitch,
        endHz: 260,
        q: 0.75,
        level: (scrape ? 0.42 : 0.78) * strength,
        duration: 0.22,
        attack: 0.001,
        wet: 0.34,
        punch: true,
      });
      noiseBurst({
        filterType: "highpass",
        hz: 2400 * pitch,
        q: 0.9,
        level: (scrape ? 0.26 : 0.36) * strength,
        duration: 0.38,
        delay: 0.032,
        pan: -0.45,
        wet: 0.42,
      });
      noiseBurst({
        filterType: "bandpass",
        hz: 3600 * pitch,
        endHz: 1800,
        q: 1.6,
        level: 0.24 * strength,
        duration: 0.34,
        delay: 0.068,
        pan: 0.48,
        wet: 0.44,
      });
      if (metal || !scrape) {
        const partials = metal
          ? [418, 694, 1148, 1920, 2740]
          : [285, 512, 860];
        partials.forEach((hz, idx) => {
          synthTone({
            type: "triangle",
            hz: hz * pitch,
            endHz: hz * pitch * 0.94,
            level: (metal ? 0.11 : 0.065) * strength,
            duration: (metal ? 0.62 : 0.26) + idx * 0.04,
            delay: 0.012 + idx * 0.006,
            pan: (idx % 2 === 0 ? -1 : 1) * 0.35,
            wet: 0.4,
          });
        });
      }
      return;
    }

    // 方案 A（默认推荐）：写实厚重车体撞击（真实感强、不刺耳、材质与轻重区分细腻）
    if (cone) {
      // 雪糕筒：塑料空心闷弹 + 落地二次轻回弹
      synthTone({
        type: "triangle",
        hz: 255 * pitch,
        endHz: 132,
        pitchCurveTime: 0.08,
        level: 0.54 * strength,
        duration: 0.21,
        attack: 0.002,
        wet: 0.2,
        punch: true,
      });
      noiseBurst({
        filterType: "bandpass",
        hz: 820 * pitch,
        endHz: 460,
        q: 1.3,
        level: 0.36 * strength,
        duration: 0.11,
        wet: 0.16,
      });
      synthTone({
        type: "sine",
        hz: 205 * pitch,
        endHz: 138,
        pitchCurveTime: 0.05,
        level: 0.22 * strength,
        duration: 0.13,
        delay: 0.105,
        pan: 0.22,
        wet: 0.18,
      });
      return;
    }

    if (scrape) {
      // 低速刮蹭：清晰漆面/保险杠摩擦声 + 轻闷车体震动，不再像硬撞那样突兀
      synthTone({
        type: "sine",
        hz: 102 * pitch,
        endHz: 44,
        pitchCurveTime: 0.09,
        level: 0.32 * strength,
        duration: 0.18,
        attack: 0.003,
        wet: 0.16,
        punch: true,
      });
      fmCrunch({
        carrierHz: 280 * pitch,
        modHz: 710 * pitch,
        modIndex: 210,
        level: 0.24 * strength,
        duration: 0.14,
        pan: -0.15,
        wet: 0.2,
      });
      noiseBurst({
        filterType: "bandpass",
        hz: 2250 * pitch,
        endHz: 1200,
        q: 1.9,
        level: 0.38 * strength,
        duration: 0.22,
        attack: 0.004,
        pan: 0.18,
        wet: 0.22,
      });
      return;
    }

    // 中高速实撞：1. Sub 车体顿挫 2. FM 保险杠挤压 3. 车壳闷响 4. 材质共振/碎屑
    synthTone({
      type: "sine",
      hz: 124 * pitch,
      endHz: 33,
      pitchCurveTime: 0.13,
      level: 0.66 * strength,
      duration: 0.32,
      attack: 0.002,
      wet: 0.2,
      punch: true,
    });
    fmCrunch({
      carrierHz: 215 * pitch,
      modHz: 590 * pitch,
      modIndex: 430,
      level: 0.42 * strength,
      duration: 0.14,
      pan: -0.14,
      wet: 0.24,
      punch: true,
    });
    noiseBurst({
      filterType: "bandpass",
      hz: 680 * pitch,
      endHz: 220,
      q: 0.85,
      level: 0.68 * strength,
      duration: 0.19,
      attack: 0.001,
      wet: 0.24,
      punch: true,
    });
    noiseBurst({
      filterType: "bandpass",
      hz: 2650 * pitch,
      endHz: 1550,
      q: 1.35,
      level: 0.28 * strength,
      duration: 0.24,
      delay: 0.028,
      pan: 0.32,
      wet: 0.28,
    });
    if (metal) {
      // 铁栅栏 / 闸杆 / 电动车金属震颤泛音
      const metalHz = [412, 688, 1135, 1870];
      metalHz.forEach((hz, idx) => {
        synthTone({
          type: "triangle",
          hz: hz * pitch,
          endHz: hz * pitch * 0.96,
          level: 0.095 * strength,
          duration: 0.46 + idx * 0.05,
          delay: 0.01 + idx * 0.005,
          pan: (idx % 2 === 0 ? -1 : 1) * 0.28,
          wet: 0.34,
        });
      });
    } else {
      // 水泥墙/实车底盘余震
      synthTone({
        type: "triangle",
        hz: 168 * pitch,
        endHz: 94 * pitch,
        level: 0.22 * strength,
        duration: 0.2,
        delay: 0.015,
        pan: 0.12,
        wet: 0.26,
      });
    }
  }

  // =========================================================================
  // 2. 胜利音效（4 套对比方案：racing / luxury / sample / legacy）
  // =========================================================================
  function playWin(preset: WinPreset) {
    if (preset === "legacy") {
      [293.66, 440, 554.37, 659.25, 880].forEach((hz, i) => {
        const delay = i * 0.1;
        const pan = i * 0.11 - 0.22;
        synthTone({ hz, level: 0.135, duration: 1.35, delay, attack: 0.009, pan, wet: 0 });
        synthTone({ hz: hz * 2.004, endHz: hz * 2, level: 0.023, duration: 0.63, delay, pan, wet: 0 });
      });
      synthTone({ hz: 146.83, level: 0.135, duration: 1.6, delay: 0.41, attack: 0.043, wet: 0 });
      return;
    }

    if (preset === "sample") {
      playSampleBuffer("Success.mp3", 1, 0.78, 0.26, false);
      return;
    }

    if (preset === "luxury") {
      // 方案 B：智能座舱奢华迎宾和弦（温暖玻璃马林巴 + 宽广电钢垫音 + 空气感长混响）
      const arp: Array<[number, number, number]> = [
        [349.23, 0.0, -0.38],   // F4
        [440.0, 0.08, -0.2],    // A4
        [523.25, 0.16, 0.0],    // C5
        [659.25, 0.24, 0.2],    // E5
        [783.99, 0.34, 0.35],   // G5
        [1046.5, 0.46, 0.0],    // C6
      ];
      arp.forEach(([hz, delay, pan], idx) => {
        glassBellVoice(hz, delay, idx === arp.length - 1 ? 0.22 : 0.16, idx === arp.length - 1 ? 1.75 : 1.15, pan);
      });
      // 温暖 Cmaj9 立体声 Pad 托底
      for (const [hz, pan] of [[130.81, 0], [261.63, -0.35], [329.63, 0.35], [392.0, -0.2], [493.88, 0.25]] as const) {
        synthTone({
          type: "triangle",
          hz,
          level: hz < 200 ? 0.16 : 0.075,
          duration: 1.9,
          delay: 0.36,
          attack: 0.14,
          pan,
          wet: 0.5,
          lpStart: 2400,
          lpEnd: 980,
        });
      }
      // 柔滑空气感高潮闪光
      noiseBurst({
        filterType: "bandpass",
        hz: 5200,
        endHz: 2600,
        q: 1.6,
        level: 0.065,
        duration: 0.95,
        delay: 0.42,
        attack: 0.08,
        wet: 0.65,
      });
      return;
    }

    // 方案 A（默认推荐）：热血赛车通关 Fanfare（铜管号角三连音 + 宏大 Dmaj9 和弦 + 轻鼓镲片）
    // 1. 起手三连音跃升号角（D4 -> F#4 -> A4）
    const pickup: Array<[number, number, number]> = [
      [293.66, 0.0, -0.28],
      [369.99, 0.11, 0.0],
      [440.0, 0.22, 0.28],
    ];
    pickup.forEach(([hz, delay, pan]) => {
      brassVoice({
        hz,
        level: 0.14,
        duration: 0.24,
        delay,
        attack: 0.015,
        pan,
        bright: 3400,
        wet: 0.34,
      });
      glassBellVoice(hz * 2, delay, 0.09, 0.45, -pan);
    });

    // 2. 落点宏大 Dmaj9 合成铜管和弦（0.34s 同步引爆）
    const chord: Array<[number, number, number]> = [
      [293.66, 0.12, -0.48],  // D4
      [369.99, 0.11, 0.46],   // F#4
      [440.0, 0.11, -0.22],   // A4
      [554.37, 0.10, 0.22],   // C#5
      [659.25, 0.095, 0.0],   // E5
      [587.33, 0.12, 0.0],    // D5 主旋律高音
    ];
    chord.forEach(([hz, level, pan]) => {
      brassVoice({
        hz,
        level,
        duration: 1.48,
        delay: 0.34,
        attack: 0.022,
        pan,
        bright: 4600,
        wet: 0.42,
        detuneCents: 9,
      });
    });

    // 3. 落点坚实低音 Sub Kick + 贝斯根音（D2 + D3）
    synthTone({
      type: "sine",
      hz: 118,
      endHz: 46,
      pitchCurveTime: 0.08,
      level: 0.42,
      duration: 0.28,
      delay: 0.34,
      attack: 0.003,
      wet: 0.18,
      punch: true,
    });
    synthTone({
      type: "sawtooth",
      hz: 146.83,
      level: 0.15,
      duration: 1.5,
      delay: 0.34,
      attack: 0.025,
      lpStart: 620,
      lpEnd: 260,
      wet: 0.24,
      punch: true,
    });

    // 4. 顶部高潮星光闪烁（A5 -> D6）+ 柔和镲片扫尾
    glassBellVoice(880, 0.35, 0.14, 1.1, -0.3);
    glassBellVoice(1174.66, 0.48, 0.16, 1.45, 0.28);
    noiseBurst({
      filterType: "highpass",
      hz: 4600,
      q: 0.7,
      level: 0.11,
      duration: 0.92,
      delay: 0.34,
      attack: 0.012,
      wet: 0.55,
    });
  }

  // =========================================================================
  // 3. 失败音效（4 套对比方案：comic / cyber / sample / legacy）
  // =========================================================================
  function playLose(preset: LosePreset) {
    if (preset === "legacy") {
      [
        [369.99, 0, 0.11, 0.82],
        [293.66, 0.15, 0.12, 0.95],
        [220, 0.39, 0.15, 1.5],
      ].forEach(([hz, delay, level, dur]) => {
        synthTone({ hz, level, duration: dur, delay, attack: 0.009, wet: 0 });
      });
      synthTone({ hz: 124, endHz: 110, level: 0.14, duration: 1.27, delay: 0.39, wet: 0 });
      return;
    }

    if (preset === "sample") {
      playSampleBuffer("Failure.mp3", 1, 0.78, 0.24, false);
      return;
    }

    if (preset === "cyber") {
      // 方案 B：硬核赛博断电宕机（重低音止步 + 双音警示 + 引擎/系统下潜熄火）
      synthTone({
        type: "sine",
        hz: 130,
        endHz: 32,
        pitchCurveTime: 0.18,
        level: 0.62,
        duration: 0.45,
        attack: 0.003,
        wet: 0.28,
        punch: true,
      });
      noiseBurst({
        filterType: "bandpass",
        hz: 920,
        endHz: 180,
        q: 1.0,
        level: 0.36,
        duration: 0.3,
        wet: 0.32,
        punch: true,
      });
      // 系统警报低沉二连音
      for (const [hz, delay] of [[311.13, 0.05], [233.08, 0.28]] as const) {
        brassVoice({
          hz,
          endHz: hz * 0.96,
          level: 0.14,
          duration: 0.3,
          delay,
          attack: 0.012,
          bright: 1900,
          wet: 0.38,
        });
      }
      // 失速断电弯音下坠
      for (const [hz, endHz, pan] of [[220, 74, -0.32], [261.63, 86, 0.32], [110, 42, 0]] as const) {
        synthTone({
          type: "sawtooth",
          hz,
          endHz,
          pitchCurveTime: 1.05,
          level: hz < 150 ? 0.18 : 0.11,
          duration: 1.22,
          delay: 0.48,
          attack: 0.02,
          pan,
          lpStart: 1600,
          lpEnd: 210,
          wet: 0.42,
          punch: true,
        });
      }
      return;
    }

    // 方案 A（默认推荐）：搞笑翻车喜剧铜管（Wah-Wah-Wah-Waaah 下行滑音长号，绝配搞笑失败文案）
    // 第一拍先给一记清脆滑稽的闷响定调
    synthTone({
      type: "sine",
      hz: 112,
      endHz: 48,
      pitchCurveTime: 0.08,
      level: 0.36,
      duration: 0.22,
      attack: 0.003,
      wet: 0.22,
      punch: true,
    });

    const notes: Array<{
      hz: number;
      endHz: number;
      delay: number;
      duration: number;
      pan: number;
      vibrato?: boolean;
    }> = [
      { hz: 311.13, endHz: 304, delay: 0.0, duration: 0.29, pan: -0.18 },   // Eb4
      { hz: 293.66, endHz: 287, delay: 0.30, duration: 0.29, pan: 0.18 },   // D4
      { hz: 277.18, endHz: 270, delay: 0.60, duration: 0.29, pan: -0.14 },  // C#4
      { hz: 261.63, endHz: 184, delay: 0.90, duration: 1.02, pan: 0.0, vibrato: true }, // C4 滑落泄气
    ];

    notes.forEach((n) => {
      brassVoice({
        hz: n.hz,
        endHz: n.endHz,
        pitchCurveTime: n.vibrato ? 0.85 : 0.25,
        level: n.vibrato ? 0.22 : 0.18,
        duration: n.duration,
        delay: n.delay,
        attack: 0.018,
        pan: n.pan,
        bright: 2400,
        wahPeakHz: n.vibrato ? 2100 : 2550,
        wet: 0.36,
        detuneCents: 6,
        vibratoHz: n.vibrato ? 6.2 : undefined,
        vibratoDepth: n.vibrato ? 8.5 : undefined,
      });
      // 低八度大号烘托喜感厚度
      synthTone({
        type: "triangle",
        hz: n.hz * 0.5,
        endHz: n.endHz * 0.5,
        pitchCurveTime: n.vibrato ? 0.85 : 0.25,
        level: n.vibrato ? 0.22 : 0.14,
        duration: n.duration,
        delay: n.delay,
        attack: 0.02,
        pan: -n.pan * 0.5,
        lpStart: 560,
        lpEnd: 240,
        wet: 0.28,
        punch: true,
      });
    });
  }

  return {
    playCollision,
    playWin,
    playLose,
    preloadSample,
  };
}
