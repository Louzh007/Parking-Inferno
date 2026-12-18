// src/config/levelProgress.ts
//
// 关卡 3 星成就与通关进度本地存档（支持分次达成、按位永久合并点亮）
// - passed:    是否已通关（选关面板显示小勾 ✓）
// - noHit:     第 1 颗星 —— 无碰撞进入车位
// - bonusStar: 第 2 颗星 —— 拾取场地漂浮星星并成功进入车位
// - cockpit:   第 3 颗星 —— 首次驶出出生点 2.5 游戏单位范围前切入车内并保持至入库

export interface LevelStarFlags {
  noHit: boolean;
  bonusStar: boolean;
  cockpit: boolean;
}

export interface LevelStarRecord extends LevelStarFlags {
  passed: boolean;
}

export interface WinStarSummary {
  /** 合并历史存档后的本关最新累计记录 */
  merged: LevelStarRecord;
  /** 本局当次实际达成的条件 */
  achievedThisRun: LevelStarFlags;
  /** 本局首次新点亮的星星（用于动效或提示） */
  newlyLit: LevelStarFlags;
}

export type LevelProgressMap = Record<number, LevelStarRecord>;

export const EMPTY_STAR_RECORD: LevelStarRecord = {
  passed: false,
  noHit: false,
  bonusStar: false,
  cockpit: false,
};

const LEGACY_KEY = "hell-parking:level-progress:v1";
// 每关至多四个只会写入 "1" 的键。不同标签页同时获星时，各自的写入互不覆盖。
const FLAG_PREFIX = "hell-parking:level-progress:v2:";
const FLAGS = ["passed", "noHit", "bonusStar", "cockpit"] as const;

export function countLevelStars(record?: LevelStarFlags | null): 0 | 1 | 2 | 3 {
  if (!record) return 0;
  return ((record.noHit ? 1 : 0) +
    (record.bonusStar ? 1 : 0) +
    (record.cockpit ? 1 : 0)) as 0 | 1 | 2 | 3;
}

function readLegacyProgress(raw: string | null): LevelProgressMap {
  try {
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: LevelProgressMap = {};
    for (const [key, val] of Object.entries(parsed)) {
      const id = Number(key);
      if (!Number.isSafeInteger(id) || id <= 0 || !val || typeof val !== "object") {
        continue;
      }
      const rec = val as Partial<LevelStarRecord>;
      result[id] = {
        passed: rec.passed === true,
        noHit: rec.noHit === true,
        bonusStar: rec.bonusStar === true,
        cockpit: rec.cockpit === true,
      };
    }
    return result;
  } catch {
    return {};
  }
}

export function loadLevelProgress(): LevelProgressMap {
  if (typeof window === "undefined") return {};
  let result: LevelProgressMap = {};
  try {
    const storage = window.localStorage;
    result = readLegacyProgress(storage.getItem(LEGACY_KEY));
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key?.startsWith(FLAG_PREFIX)) continue;
      const [level, name] = key.slice(FLAG_PREFIX.length).split(":");
      const id = Number(level);
      const flag = FLAGS.find(item => item === name);
      if (!Number.isSafeInteger(id) || id <= 0 || !flag) continue;
      if (key !== `${FLAG_PREFIX}${id}:${flag}` || storage.getItem(key) !== "1") continue;
      result[id] ??= { ...EMPTY_STAR_RECORD };
      result[id][flag] = true;
    }
  } catch {
    // 隐私模式可能禁止访问 localStorage。
  }
  return result;
}

export function saveLevelProgress(map: LevelProgressMap): void {
  if (typeof window === "undefined") return;
  try {
    const storage = window.localStorage;
    for (const [id, record] of Object.entries(map)) {
      if (!Number.isSafeInteger(Number(id)) || Number(id) <= 0) continue;
      for (const flag of FLAGS) {
        if (!record[flag]) continue;
        const key = `${FLAG_PREFIX}${id}:${flag}`;
        if (storage.getItem(key) !== "1") storage.setItem(key, "1");
      }
    }
  } catch {
    // 隐私模式或存储受限时静默降级为内存状态
  }
}

// 当前页面可能含有因存储受限而未写入的星星，同步时也要保留。
function syncFromStorage(current: LevelProgressMap): LevelProgressMap {
  let next = current;
  for (const [key, saved] of Object.entries(loadLevelProgress())) {
    const id = Number(key);
    const previous = current[id] ?? EMPTY_STAR_RECORD;
    if (!FLAGS.some(flag => saved[flag] && !previous[flag])) continue;
    if (next === current) next = { ...current };
    const merged = { ...previous };
    for (const flag of FLAGS) merged[flag] ||= saved[flag];
    next[id] = merged;
  }
  return next;
}

export function subscribeLevelProgress(
  getCurrent: () => LevelProgressMap,
  onChange: (map: LevelProgressMap) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  function sync(event?: StorageEvent) {
    if (event && event.key !== LEGACY_KEY && !event.key?.startsWith(FLAG_PREFIX)) return;
    const current = getCurrent();
    const next = syncFromStorage(current);
    if (next !== current) onChange(next);
  }
  window.addEventListener("storage", sync);
  sync(); // 补上首次读取到安装监听之间的进度变更。
  return () => window.removeEventListener("storage", sync);
}

export function recordLevelWin(
  current: LevelProgressMap,
  levelId: number,
  runFlags: LevelStarFlags,
) {
  const result = mergeLevelWinProgress(syncFromStorage(current), levelId, runFlags);
  saveLevelProgress(result.nextMap);
  return result;
}

export function mergeLevelWinProgress(
  prevMap: LevelProgressMap,
  levelId: number,
  runFlags: LevelStarFlags,
): { nextMap: LevelProgressMap; summary: WinStarSummary } {
  const prev = prevMap[levelId] ?? EMPTY_STAR_RECORD;
  const merged: LevelStarRecord = {
    passed: true,
    noHit: prev.noHit || runFlags.noHit,
    bonusStar: prev.bonusStar || runFlags.bonusStar,
    cockpit: prev.cockpit || runFlags.cockpit,
  };
  const newlyLit: LevelStarFlags = {
    noHit: !prev.noHit && runFlags.noHit,
    bonusStar: !prev.bonusStar && runFlags.bonusStar,
    cockpit: !prev.cockpit && runFlags.cockpit,
  };
  const nextMap: LevelProgressMap = {
    ...prevMap,
    [levelId]: merged,
  };
  return {
    nextMap,
    summary: {
      merged,
      achievedThisRun: runFlags,
      newlyLit,
    },
  };
}
