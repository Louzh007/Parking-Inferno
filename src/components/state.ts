import { create } from "zustand";
import { Vector3 } from "three";

import { getVehicleConfig } from "../config/vehicles";
import { GAME_LEVELS } from "../config/gameLevels";

// export const CAMERAS = ["Side", "Closeup", "Front", "Top", "Rear "];

export interface KeyPressedState {
  w: boolean;
  a: boolean;
  s: boolean;
  d: boolean;
  space: boolean;
}

const INITIAL_KEYS: KeyPressedState = {
  w: false,
  a: false,
  s: false,
  d: false,
  space: false,
};

export type TouchGear = "D" | "R";

interface InputStoreState {
  keys: KeyPressedState;
  /** 移动端挂档状态（桌面端保持 null，沿用 W/S 推导档位） */
  gear: TouchGear | null;
  setKey: (key: keyof KeyPressedState, isPressed: boolean) => void;
  setGear: (gear: TouchGear | null) => void;
  resetKeys: () => void;
}

/** 高频瞬态运动状态（每帧读写，不触发 React 重渲染） */
export const runtimeVehicleState = {
  wheelSpeed: 0,
  chetoufangxiang: new Vector3(1, 0, 0),
  /** 移动端方向盘模拟转向输入：null 表示未按住（自动回正），[-1, +1] 中 +1 为满左打、-1 为满右打 */
  steerInput: null as number | null,
  /** 实时方向盘视觉转角（角度，CSS 顺时针为正：-120° 满左打 ~ +120° 满右打），与车内 3D 方向盘 1:1 同步 */
  steerVisualDeg: 0,
};

/** 高频按键输入 store，避免放在 App 顶层引起整个 3D 场景树重渲染 */
export const useInputStore = create<InputStoreState>((set) => ({
  keys: { ...INITIAL_KEYS },
  gear: null,
  setKey: (key, isPressed) =>
    set((state) => {
      if (state.keys[key] === isPressed) return state;
      return { keys: { ...state.keys, [key]: isPressed } };
    }),
  setGear: (gear) =>
    set((state) => (state.gear === gear ? state : { gear })),
  resetKeys: () => {
    runtimeVehicleState.steerInput = null;
    runtimeVehicleState.steerVisualDeg = 0;
    set((state) => ({
      keys: { ...INITIAL_KEYS },
      gear: state.gear !== null ? "D" : null,
    }));
  },
}));

interface GameTimerStoreState {
  remainingTime: number;
  setRemainingTime: (time: number | ((prev: number) => number)) => void;
}

/** 关卡倒计时独立 store，防止每秒刷新导致 App 与 Canvas 重渲染 */
export const useGameTimerStore = create<GameTimerStoreState>((set) => ({
  remainingTime: GAME_LEVELS[0].timeLimitSec,
  setRemainingTime: (time) =>
    set((state) => ({
      remainingTime:
        typeof time === "function" ? time(state.remainingTime) : time,
    })),
}));

interface AppState {
  paintByVehicle: Record<string, string>;
  setVehiclePaint: (modelId: string, paintId: string) => void;
}

// useApp：车漆颜色全局状态
export const useApp = create<AppState>((set) => ({
  paintByVehicle: {},
  setVehiclePaint: (modelId, paintId) => {
    const vehicle = getVehicleConfig(modelId);
    if (!vehicle.paints.some((paint) => paint.id === paintId)) return;
    set((state) => ({
      paintByVehicle: { ...state.paintByVehicle, [vehicle.id]: paintId },
    }));
  },
}));
