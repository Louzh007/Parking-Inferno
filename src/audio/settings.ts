import { create } from "zustand";

export interface AudioSettings {
  muted: boolean;
  music: number;
  vehicle: number;
  environment: number;
  effects: number;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  muted: false,
  music: 0.32,
  vehicle: 0.82,
  environment: 0.65,
  effects: 0.78,
};

const STORAGE_KEY = "parking.audio.v1";

function loadSettings(): AudioSettings {
  const settings = { ...DEFAULT_AUDIO_SETTINGS };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!saved || typeof saved !== "object") return settings;
    for (const key of ["muted"] as const) {
      if (typeof saved[key] === "boolean") settings[key] = saved[key];
    }
    for (const key of ["music", "vehicle", "environment", "effects"] as const) {
      if (Number.isFinite(saved[key])) settings[key] = Math.min(1, Math.max(0, saved[key]));
    }
  } catch { /* 存档损坏或浏览器禁用本地存储时沿用默认设置。 */ }
  return settings;
}

export const useAudioSettings = create<AudioSettings>(() => loadSettings());

useAudioSettings.subscribe((settings) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch { /* 存储不可用时保留本次会话的设置。 */ }
});
