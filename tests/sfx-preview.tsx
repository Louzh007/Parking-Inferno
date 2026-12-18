import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  createSfxEngine,
  DEFAULT_SFX_PRESETS,
  type CollisionPreset,
  type LosePreset,
  type WinPreset,
} from "../src/audio/sfxPresets";

interface EngineHandle {
  ctx: AudioContext;
  master: GainNode;
  analyser: AnalyserNode;
  sfx: ReturnType<typeof createSfxEngine>;
}

const COLLISION_OPTIONS: Array<{
  id: CollisionPreset;
  title: string;
  tag: string;
  desc: string;
}> = [
  {
    id: "realistic",
    title: "方案 A · 写实厚重车体撞击",
    tag: "写实风",
    desc: "胸腔 Sub 顿挫 + FM 保险杠褶皱 + 材质区分（墙体/金属栏杆/雪糕筒/轻刮）+ 车库混响",
  },
  {
    id: "cinematic",
    title: "方案 B · 电影大片震撼碰撞",
    tag: "当前默认",
    desc: "更深低音炮下潜、双声道钣金撕裂瞬态与更宽的立体声碎屑回响",
  },
  {
    id: "sample",
    title: "方案 C · 原 Crash.mp3 采样增强",
    tag: "复用原采样",
    desc: "播放你 public/audio/sfx/Crash.mp3 并叠加音高微随机、低频 Sub 增强与金属共鸣",
  },
  {
    id: "legacy",
    title: "旧版对照 · 原纯正弦/白噪版本",
    tag: "改造前",
    desc: "改造前的单根正弦扫频 + 白噪声，用于 A/B 对比听感差距",
  },
];

const WIN_OPTIONS: Array<{
  id: WinPreset;
  title: string;
  tag: string;
  desc: string;
}> = [
  {
    id: "racing",
    title: "方案 A · 热血赛车通关 Fanfare",
    tag: "热血风",
    desc: "三连音跃升合成铜管 + 宏大 Dmaj9 和弦 + 轻鼓镲片 + 高音星光尾韵",
  },
  {
    id: "luxury",
    title: "方案 B · 智能座舱奢华迎宾",
    tag: "当前默认",
    desc: "温暖玻璃马林巴上行琶音 + 宽立体声 Cmaj9 电钢垫音 + 空气感长混响",
  },
  {
    id: "sample",
    title: "方案 C · 原 Success.mp3 采样增强",
    tag: "复用原采样",
    desc: "播放你 public/audio/sfx/Success.mp3 并加入轻度立体声空间混响",
  },
  {
    id: "legacy",
    title: "旧版对照 · 原五音纯正弦叮咚",
    tag: "改造前",
    desc: "改造前的 5 个单薄纯正弦波，用于 A/B 对比",
  },
];

const LOSE_OPTIONS: Array<{
  id: LosePreset;
  title: string;
  tag: string;
  desc: string;
}> = [
  {
    id: "comic",
    title: "方案 A · 搞笑翻车喜剧铜管",
    tag: "搞笑风",
    desc: "Wah-Wah-Wah-Waaah 下行滑音长号 + 大号低音，绝配你的搞笑失败文案",
  },
  {
    id: "cyber",
    title: "方案 B · 硬核赛博断电宕机",
    tag: "酷炫紧张",
    desc: "重低音止步 + 双音系统警报 + 引擎/电力弯音失速熄火",
  },
  {
    id: "sample",
    title: "方案 C · 原 Failure.mp3 采样增强",
    tag: "当前默认",
    desc: "播放你 public/audio/sfx/Failure.mp3 并加入立体声空间混响",
  },
  {
    id: "legacy",
    title: "旧版对照 · 原三音纯正弦下行",
    tag: "改造前",
    desc: "改造前的 3 个平淡正弦波，用于 A/B 对比",
  },
];

const COLLISION_SCENARIOS: Array<{
  label: string;
  speed: number;
  surface?: string;
}> = [
  { label: "轻刮蹭", speed: 0.035, surface: "wall" },
  { label: "重撞墙/车", speed: 0.22, surface: "wall" },
  { label: "撞铁栅栏", speed: 0.2, surface: "fence" },
  { label: "撞雪糕筒", speed: 0.18, surface: "xuegaotong" },
];

function SfxPreviewApp() {
  const engineRef = useRef<EngineHandle | null>(null);
  const [volume, setVolume] = useState(0.85);
  const [ctxState, setCtxState] = useState<string>("未初始化");
  const [meterLevel, setMeterLevel] = useState(0);
  const [lastPlayed, setLastPlayed] = useState("点击任意按钮开始试听");

  const getOrCreateEngine = () => {
    if (!engineRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx({ latencyHint: "interactive" });
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.15;
      const master = ctx.createGain();
      master.gain.value = volume;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      limiter.connect(master).connect(analyser).connect(ctx.destination);
      const sfx = createSfxEngine(ctx, limiter);
      ctx.onstatechange = () => setCtxState(ctx.state);
      setCtxState(ctx.state);
      engineRef.current = { ctx, master, analyser, sfx };
    }
    return engineRef.current;
  };

  // 首次按下即提前唤醒 AudioContext，避免点击事件内异步 resume 导致首声丢帧
  useEffect(() => {
    const unlock = () => {
      const handle = getOrCreateEngine();
      if (handle.ctx.state !== "running") {
        void handle.ctx.resume().then(() => setCtxState(handle.ctx.state)).catch(() => undefined);
      }
    };
    window.addEventListener("pointerdown", unlock, true);
    return () => window.removeEventListener("pointerdown", unlock, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 实时监测输出声波电平，直观确认音频引擎是否有真实波形输出
  useEffect(() => {
    let raf = 0;
    const data = new Uint8Array(128);
    const loop = () => {
      const handle = engineRef.current;
      if (handle && handle.ctx.state === "running") {
        handle.analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs(data[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        setMeterLevel((prev) => Math.max(peak, prev * 0.84));
      } else {
        setMeterLevel(0);
      }
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const triggerPlay = async (label: string, fn: (sfx: ReturnType<typeof createSfxEngine>) => void) => {
    const handle = getOrCreateEngine();
    if (handle.ctx.state !== "running") {
      try {
        await handle.ctx.resume();
      } catch {
        // ignore
      }
    }
    setCtxState(handle.ctx.state);
    handle.master.gain.setValueAtTime(volume, handle.ctx.currentTime);
    fn(handle.sfx);
    setLastPlayed(label);
  };

  return (
    <div style={{ maxWidth: 1020, margin: "0 auto", padding: "28px 20px 56px" }}>
      <header
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          paddingBottom: 20,
          borderBottom: "1px solid rgba(255,255,255,0.1)",
          marginBottom: 24,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 22, letterSpacing: 0.5 }}>
            炼狱停车场 · 音效试听对比实验室
          </h1>
          <p style={{ margin: "6px 0 0", color: "rgba(255,255,255,0.6)", fontSize: 13 }}>
            游戏内当前已启用默认组合：碰撞({DEFAULT_SFX_PRESETS.collision}) / 胜利(
            {DEFAULT_SFX_PRESETS.win}) / 失败({DEFAULT_SFX_PRESETS.lose})。试听后告诉我你最喜欢哪一套即可秒切。
          </p>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "8px 14px",
            borderRadius: 999,
            background: "rgba(255,255,255,0.06)",
            border: "1px solid rgba(255,255,255,0.14)",
            fontSize: 13,
          }}
        >
          <span>主音量</span>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => {
              const v = Number(e.target.value);
              setVolume(v);
              if (engineRef.current) {
                engineRef.current.master.gain.setTargetAtTime(
                  v,
                  engineRef.current.ctx.currentTime,
                  0.015,
                );
              }
            }}
          />
          <span style={{ width: 36, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
            {Math.round(volume * 100)}%
          </span>
        </div>
      </header>

      <div
        style={{
          marginBottom: 22,
          padding: "12px 14px",
          borderRadius: 10,
          background: "rgba(255, 168, 76, 0.1)",
          border: "1px solid rgba(255, 168, 76, 0.3)",
          color: "#ffd7a6",
          fontSize: 13,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <span>当前试听：{lastPlayed}</span>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span
            style={{
              fontSize: 12,
              padding: "2px 8px",
              borderRadius: 999,
              background: ctxState === "running" ? "rgba(72, 232, 156, 0.18)" : "rgba(255, 110, 96, 0.18)",
              color: ctxState === "running" ? "#7cffc0" : "#ff9b92",
            }}
          >
            音频引擎: {ctxState}
          </span>
          <div
            title="实时输出电平"
            style={{
              width: 96,
              height: 8,
              borderRadius: 999,
              background: "rgba(255,255,255,0.12)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${Math.min(100, Math.round(meterLevel * 140))}%`,
                background: "linear-gradient(90deg, #4df0a8, #ffd54a, #ff6b57)",
                transition: "width 45ms linear",
              }}
            />
          </div>
        </div>
      </div>

      <div
        style={{
          marginBottom: 20,
          padding: "8px 14px",
          borderRadius: 8,
          background: "rgba(255,255,255,0.04)",
          border: "1px solid rgba(255,255,255,0.08)",
          fontSize: 12,
          color: "rgba(255,255,255,0.62)",
        }}
      >
        💡 如果上方电平条有跳动但听不到声音，说明当前内置浏览器标签页被静音了，直接把网址复制到 <strong>Chrome / Safari</strong> 打开即可正常听音。
      </div>

      {/* 1. 碰撞音效 */}
      <section style={{ marginBottom: 30 }}>
        <h2 style={{ fontSize: 17, margin: "0 0 12px", color: "#ff9b70" }}>1. 碰撞音效（点击不同场景试听）</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(225px, 1fr))", gap: 12 }}>
          {COLLISION_OPTIONS.map((opt) => (
            <div
              key={opt.id}
              style={{
                padding: 14,
                borderRadius: 12,
                background: "rgba(255,255,255,0.04)",
                border:
                  opt.id === DEFAULT_SFX_PRESETS.collision
                    ? "1px solid rgba(255, 155, 112, 0.65)"
                    : "1px solid rgba(255,255,255,0.1)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <strong style={{ fontSize: 14 }}>{opt.title}</strong>
                  <span
                    style={{
                      fontSize: 11,
                      padding: "2px 7px",
                      borderRadius: 999,
                      background:
                        opt.id === DEFAULT_SFX_PRESETS.collision
                          ? "rgba(255, 155, 112, 0.22)"
                          : "rgba(255,255,255,0.08)",
                      color: opt.id === DEFAULT_SFX_PRESETS.collision ? "#ffb997" : "rgba(255,255,255,0.68)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {opt.tag}
                  </span>
                </div>
                <p style={{ margin: "8px 0 0", fontSize: 12, lineHeight: 1.5, color: "rgba(255,255,255,0.62)" }}>
                  {opt.desc}
                </p>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                {COLLISION_SCENARIOS.map((sc) => (
                  <button
                    key={sc.label}
                    type="button"
                    onClick={() => {
                      void triggerPlay(`${opt.title} — ${sc.label}`, (sfx) =>
                        sfx.playCollision(sc.speed, sc.surface, opt.id),
                      );
                    }}
                    style={{
                      padding: "7px 8px",
                      borderRadius: 8,
                      border: "1px solid rgba(255,255,255,0.18)",
                      background: "rgba(255,255,255,0.07)",
                      color: "#fff",
                      fontSize: 12,
                      cursor: "pointer",
                    }}
                  >
                    ▶ {sc.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 2. 胜利音效 */}
      <section style={{ marginBottom: 30 }}>
        <h2 style={{ fontSize: 17, margin: "0 0 12px", color: "#58f0b2" }}>2. 胜利通关音效</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(225px, 1fr))", gap: 12 }}>
          {WIN_OPTIONS.map((opt) => (
            <div
              key={opt.id}
              style={{
                padding: 14,
                borderRadius: 12,
                background: "rgba(255,255,255,0.04)",
                border:
                  opt.id === DEFAULT_SFX_PRESETS.win
                    ? "1px solid rgba(88, 240, 178, 0.65)"
                    : "1px solid rgba(255,255,255,0.1)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <strong style={{ fontSize: 14 }}>{opt.title}</strong>
                  <span
                    style={{
                      fontSize: 11,
                      padding: "2px 7px",
                      borderRadius: 999,
                      background:
                        opt.id === DEFAULT_SFX_PRESETS.win
                          ? "rgba(88, 240, 178, 0.2)"
                          : "rgba(255,255,255,0.08)",
                      color: opt.id === DEFAULT_SFX_PRESETS.win ? "#88ffce" : "rgba(255,255,255,0.68)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {opt.tag}
                  </span>
                </div>
                <p style={{ margin: "8px 0 0", fontSize: 12, lineHeight: 1.5, color: "rgba(255,255,255,0.62)" }}>
                  {opt.desc}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void triggerPlay(opt.title, (sfx) => sfx.playWin(opt.id));
                }}
                style={{
                  padding: "9px 12px",
                  borderRadius: 8,
                  border: "1px solid rgba(88, 240, 178, 0.45)",
                  background: "rgba(88, 240, 178, 0.14)",
                  color: "#dcffef",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                ▶ 试听胜利音效
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 3. 失败音效 */}
      <section>
        <h2 style={{ fontSize: 17, margin: "0 0 12px", color: "#ff6b6b" }}>3. 失败结算音效</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(225px, 1fr))", gap: 12 }}>
          {LOSE_OPTIONS.map((opt) => (
            <div
              key={opt.id}
              style={{
                padding: 14,
                borderRadius: 12,
                background: "rgba(255,255,255,0.04)",
                border:
                  opt.id === DEFAULT_SFX_PRESETS.lose
                    ? "1px solid rgba(255, 107, 107, 0.65)"
                    : "1px solid rgba(255,255,255,0.1)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <strong style={{ fontSize: 14 }}>{opt.title}</strong>
                  <span
                    style={{
                      fontSize: 11,
                      padding: "2px 7px",
                      borderRadius: 999,
                      background:
                        opt.id === DEFAULT_SFX_PRESETS.lose
                          ? "rgba(255, 107, 107, 0.22)"
                          : "rgba(255,255,255,0.08)",
                      color: opt.id === DEFAULT_SFX_PRESETS.lose ? "#ffadad" : "rgba(255,255,255,0.68)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {opt.tag}
                  </span>
                </div>
                <p style={{ margin: "8px 0 0", fontSize: 12, lineHeight: 1.5, color: "rgba(255,255,255,0.62)" }}>
                  {opt.desc}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void triggerPlay(opt.title, (sfx) => sfx.playLose(opt.id));
                }}
                style={{
                  padding: "9px 12px",
                  borderRadius: 8,
                  border: "1px solid rgba(255, 107, 107, 0.45)",
                  background: "rgba(255, 107, 107, 0.14)",
                  color: "#ffe0e0",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                ▶ 试听失败音效
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<SfxPreviewApp />);
