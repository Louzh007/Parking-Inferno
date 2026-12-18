import { create } from "zustand";

export type Period = "dawn" | "day" | "dusk" | "night";

interface Weather {
  period: Period;
  rain: boolean;
}

// 晴天白昼只保留灯罩本身的颜色。雨天和晨昏仍需局部照明。
export function outdoorLampsOn({ period, rain }: Weather) {
  return rain || period !== "day";
}

interface DrivingEnvironment extends Weather {
  previousWeather?: Weather;
  setPeriod: (period: Period) => void;
  setRain: (rain: boolean) => void;
}

const STORAGE_KEY = "parking.driving-environment.v1";
function loadWeather(): Weather {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (saved && ["dawn", "day", "dusk", "night"].includes(saved.period) &&
      typeof saved.rain === "boolean") return { period: saved.period, rain: saved.rain };
  } catch { /* 浏览器限制存储时仍可在本次游戏里切换 */ }
  return { period: "dusk", rain: false };
}

export const useDrivingEnvironment = create<DrivingEnvironment>((set) => ({
  ...loadWeather(),
  setPeriod: (period) => set({ period }),
  setRain: (rain) => set({ rain }),
}));

// A themed arrival never replaces the player's saved weather.
export function enterSceneWeather(arrival: Period, arrivalRain = false) {
  const { period, rain } = useDrivingEnvironment.getState();
  useDrivingEnvironment.setState({ previousWeather: { period, rain }, period: arrival, rain: arrivalRain });
  return () => useDrivingEnvironment.setState({ period, rain, previousWeather: undefined });
}

useDrivingEnvironment.subscribe(({ period, rain, previousWeather }) => {
  if (previousWeather) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ period, rain }));
  } catch { /* 存储不可用不影响游戏 */ }
});

// 天空、雾、补光与方向光共用同一组参数。光源位置同时决定天空中太阳/月亮的方位。
interface Lighting {
  sun: [number, number, number];
  key: string;
  power: number;
  sky: string;
  horizon: string;
  fill: string;
  ambient: number;
  environment: number;
  haze: string;
  distance: number;
  windows: number;
}

const profiles: Record<Period, Lighting> = {
  dawn: {
    sun: [-24, 9, -14], key: "#ffdbbc", power: 3.15,
    sky: "#719bd6", horizon: "#ffceb9", fill: "#c9dfff", ambient: 1.05,
    environment: 0.25, haze: "#afabc1", distance: 48, windows: 0.23,
  },
  day: {
    sun: [-9, 30, 7], key: "#fff7ea", power: 3.65,
    sky: "#367ed1", horizon: "#d1eeff", fill: "#b9dbff", ambient: 1.15,
    environment: 0.29, haze: "#a6c8dd", distance: 64, windows: 0,
  },
  dusk: {
    sun: [-16, 19, -12], key: "#fedfb8", power: .83,
    sky: "#35465f", horizon: "#e7ae79", fill: "#aabad6", ambient: 0.65,
    environment: 0.166, haze: "#504f55", distance: 63, windows: 0.84,
  },
  night: {
    sun: [12, 22, 14], key: "#91bafa", power: 0.76,
    sky: "#060c20", horizon: "#345079", fill: "#91afe3", ambient: 0.69,
    environment: 0.155, haze: "#263c5f", distance: 51, windows: 1,
  },
};

const desertProfiles: Record<Period, Lighting> = {
  dawn: { ...profiles.dawn, sky: "#7083bb", horizon: "#ffb88d", haze: "#d39687", distance: 82 },
  day: { ...profiles.day, sun: [-13, 28, -6], key: "#ffebce", haze: "#efc6a9", distance: 97 },
  dusk: {
    sun: [6, 8, -24], key: "#ffbf86", power: 4.32,
    sky: "#536892", horizon: "#ffb779", haze: "#ea9871", distance: 90,
    fill: "#c6c8ec", ambient: .98, environment: .32, windows: .86,
  },
  night: { ...profiles.night, ambient: .94, power: 1.1, haze: "#302e49", distance: 70 },
};

const coastProfiles: Record<Period, Lighting> = {
  dawn: { ...profiles.dawn, sun: [-15, 6, -25], sky: "#7aaada", horizon: "#ffe1de", haze: "#e1c6cd", distance: 88 },
  day: { ...profiles.day, sky: "#0866c7", horizon: "#71c5ff", haze: "#9bdaff", distance: 128 },
  dusk: {
    sun: [-2, 7, -26], key: "#ffcfaa", power: 3.85,
    sky: "#758ac4", horizon: "#ffbdab", haze: "#eebeb4", distance: 96,
    fill: "#cad4ff", ambient: 1.01, environment: .33, windows: .78,
  },
  night: { ...profiles.night, sun: [-9, 14, -25], ambient: .93, power: 1.02, haze: "#323b62", distance: 78 },
};

const roofProfiles: Record<Period, Lighting> = {
  dawn: { ...profiles.dawn, distance: 122, haze: "#b8afae", windows: .47 },
  day: { ...profiles.day, distance: 148, haze: "#9eb4c2" },
  dusk: { ...profiles.dusk, sun: [-19, 6, -24], power: 2.5, distance: 115,
    sky: "#485680", horizon: "#f8ba86", haze: "#ac8390", ambient: .95 },
  night: { ...profiles.night, sky: "#091221", horizon: "#2c3848", haze: "#253040",
    key: "#c8dcff", fill: "#aec6ec", sun: [-13, 22, -9], distance: 110,
    ambient: .78, power: .84, environment: .16 },
};

const carrierProfiles: Record<Period, Lighting> = {
  dawn: { ...profiles.dawn, distance: 165, haze: "#9ca9b6", horizon: "#e4bba6" },
  day: { ...profiles.day, distance: 196, haze: "#99b5cb" },
  dusk: { ...profiles.dusk, distance: 148, sun: [-18, 16, -27], power: 1.14,
    sky: "#10243a", horizon: "#425875", haze: "#3c5268", fill: "#b2caff",
    key: "#ccd9ea", ambient: .84, environment: .15 },
  night: { ...roofProfiles.night, distance: 132, haze: "#182838" },
};

const iceProfiles: Record<Period, Lighting> = {
  day: { ...profiles.day, distance: 142, haze: "#bdd3e7", power: 2.65 },
  dawn: { ...profiles.dawn, distance: 127, haze: "#d3c1cb" },
  dusk: { ...profiles.dusk, distance: 119, haze: "#886f95", power: 1.7 },
  night: { ...profiles.night, sky: "#06142d", horizon: "#31496a", haze: "#324766",
    key: "#bbd7ff", fill: "#bcd6ff", sun: [-13, 21, -17], distance: 115,
    ambient: .99, power: 1.18, environment: .19 },
};

export function getLighting({ period, rain }: Weather, theme?: import("./gameLevels").LevelTheme): Lighting {
  if (theme === "garage") return { ...profiles.day, fill: "#fffcf4", key: "#fcffff",
    power: .73, ambient: 1.32, environment: .22, sun: [3,26,-3], distance: 96, haze: "#bcb8ae" };
  const base = (theme === "iceland" ? iceProfiles : theme === "carrier" ? carrierProfiles : theme === "roof" ? roofProfiles : theme === "coast" ? coastProfiles : theme === "desert" ? desertProfiles : profiles)[period];
  if (!rain) return base;
  const dark = period === "night";
  const mist = { dawn: "#adb4c6", day: "#9aadbb", dusk: "#776779", night: "#24314a" }[period];
  return {
    ...base, sky: dark ? "#0b1020" : "#424f65", horizon: mist, haze: mist,
    key: dark ? "#92b7e8" : "#d9e4f8", power: base.power * 0.36,
    fill: "#adc5e0", ambient: dark ? 0.78 : 1.18, distance: theme === "carrier" ? 86 : theme === "roof" ? 70 : theme === "coast" ? 69 : 39,
    environment: base.environment * 0.94, windows: Math.max(0.3, base.windows),
  };
}
