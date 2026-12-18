import type {
  GameLevel,
  ParkingFacilityKind,
  PropObstacleKind,
} from "./gameLevels";
import { CONCRETE_BARRIER_DIMENSIONS, getConcreteBarrierDimensions } from "./gameLevels";
import { getParkingEntrancePlan } from "./parkingEntrance";
import {
  DEFAULT_ROAD_WIDTH,
  DEFAULT_CURB_WIDTH,
  DEFAULT_CURB_HEIGHT,
  buildRoadCurbColliders,
  createRoadNodes,
  roadFootprint,
  validateRoadShape,
} from "./roads";
import type { RoadShape } from "./roads";

export const CUSTOM_MAP_STORAGE_KEY = "parking-game.custom-maps.v1";
export const CUSTOM_MAP_VERSION = 1 as const;
export const CUSTOM_MAP_WALLET = 5000;
export const CUSTOM_MAP_BOUNDS = { width: 24, depth: 16 } as const;
export const DEFAULT_CUSTOM_SPOT_WIDTH = 1.8;
export const DEFAULT_CUSTOM_SPOT_DEPTH = 3.4;

export type ParkingSpotState = "occupied" | "empty" | "target";

export interface CustomParkingSpot {
  id: string;
  x: number;
  z: number;
  rotationY: number;
  state: ParkingSpotState;
  spotWidth?: number;
  spotDepth?: number;
}

export interface CustomParkingRowSpot {
  id: string;
  /** 相对车位排中心的局部坐标，整排旋转时会一起变换 */
  offsetX: number;
  offsetZ: number;
  /** 相对车位排方向的独立旋转，用于组内多选旋转 */
  rotationOffset?: number;
  state: ParkingSpotState;
}

export interface CustomParkingRow {
  id: string;
  x: number;
  z: number;
  rotationY: number;
  spotWidth?: number;
  spotDepth?: number;
  spots: CustomParkingRowSpot[];
}

export interface FlattenedCustomParkingSpot extends CustomParkingSpot {
  rowId?: string;
}

export interface CustomWall {
  id: string;
  x: number;
  z: number;
  length: number;
  rotationY: number;
}

export interface CustomObstacle {
  id: string;
  kind: PropObstacleKind;
  x: number;
  z: number;
  rotationY: number;
}

export interface CustomFacility {
  id: string;
  kind: ParkingFacilityKind;
  x: number;
  z: number;
  /** 编辑器平面角度；转换为 Three 场景时取负，保证拖动/旋转预览一致。 */
  rotationY: number;
  /** 入口只翻转局部 Z 方向，不改变岗亭所在的左右侧。 */
  flipZ?: boolean;
  width: number;
  depth?: number;
  height?: number;
}

/** 控制点使用道路局部坐标；旋转角与编辑器 SVG 一致，进入 Three 场景时取负。 */
export interface CustomRoad extends RoadShape {
  id: string;
  x: number;
  z: number;
  rotationY: number;
}

export interface CustomMap {
  version: typeof CUSTOM_MAP_VERSION;
  id: string;
  name: string;
  updatedAt: number;
  settings: {
    timeLimitSec: number;
    penaltyPerHit: number;
  };
  spawn: {
    x: number;
    z: number;
    rotationY: number;
  };
  parkingSpots: CustomParkingSpot[];
  parkingRows: CustomParkingRow[];
  walls: CustomWall[];
  obstacles: CustomObstacle[];
  facilities: CustomFacility[];
  roads: CustomRoad[];
}

export type CustomSelection =
  | { kind: "spawn" }
  | { kind: "spot"; id: string }
  | { kind: "row"; id: string }
  | { kind: "rowSpot"; rowId: string; id: string }
  | { kind: "wall"; id: string }
  | { kind: "obstacle"; id: string }
  | { kind: "road"; id: string }
  | { kind: "facility"; id: string };

function createId(prefix: string): string {
  const suffix =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${suffix}`;
}

export function makeEntityId(prefix: string): string {
  return createId(prefix);
}

export function createRoad(x = 0, z = 0): CustomRoad {
  return {
    id: createId("road"),
    x,
    z,
    rotationY: 0,
    width: DEFAULT_ROAD_WIDTH,
    curbWidth: DEFAULT_CURB_WIDTH,
    curbHeight: DEFAULT_CURB_HEIGHT,
    nodes: createRoadNodes([{ x: -3, z: 0 }, { x: 0, z: -1 }, { x: 3, z: 0 }]),
  };
}

export function createFacility(
  kind: ParkingFacilityKind,
  x = 0,
  z = 0,
): CustomFacility {
  const dimensions = {
    entrance: { width: 1.8 },
    fence: { width: 4, height: 1.65 },
    carport: { width: 5.4, depth: 3.4, height: 1.5 },
    barrier: {
      width: CONCRETE_BARRIER_DIMENSIONS.width,
      depth: CONCRETE_BARRIER_DIMENSIONS.depth,
      height: CONCRETE_BARRIER_DIMENSIONS.height,
    },
  }[kind];
  return { id: createId("facility"), kind, x, z, rotationY: 0, ...dimensions };
}

function rowOffsets(count: number, spotWidth: number): number[] {
  return Array.from(
    { length: count },
    (_, index) => (index - (count - 1) / 2) * spotWidth,
  );
}

export function createParkingRow(
  count = 3,
  x = 0,
  z = 0,
): CustomParkingRow {
  return {
    id: createId("row"),
    x,
    z,
    rotationY: 0,
    spotWidth: DEFAULT_CUSTOM_SPOT_WIDTH,
    spotDepth: DEFAULT_CUSTOM_SPOT_DEPTH,
    spots: rowOffsets(count, DEFAULT_CUSTOM_SPOT_WIDTH).map((offsetX) => ({
      id: createId("row-spot"),
      offsetX,
      offsetZ: 0,
      state: "occupied",
    })),
  };
}

export function resizeParkingRow(
  row: CustomParkingRow,
  requestedCount: number,
): CustomParkingRow {
  const count = Math.max(1, Math.min(12, Math.round(requestedCount)));
  const existing = row.spots.slice(0, count);
  while (existing.length < count) {
    existing.push({
      id: createId("row-spot"),
      offsetX: 0,
      offsetZ: 0,
      state: "occupied",
    });
  }
  const offsets = rowOffsets(
    count,
    row.spotWidth ?? DEFAULT_CUSTOM_SPOT_WIDTH,
  );
  return {
    ...row,
    spots: existing.map((spot, index) => ({
      ...spot,
      offsetX: offsets[index],
      offsetZ: 0,
    })),
  };
}

export function flattenCustomParkingSpots(
  map: CustomMap,
): FlattenedCustomParkingSpot[] {
  const standalone: FlattenedCustomParkingSpot[] = map.parkingSpots.map(
    (spot) => ({ ...spot }),
  );
  const grouped = map.parkingRows.flatMap((row) => {
    const cos = Math.cos(row.rotationY);
    const sin = Math.sin(row.rotationY);
    return row.spots.map((spot) => ({
      id: spot.id,
      rowId: row.id,
      x: row.x + spot.offsetX * cos - spot.offsetZ * sin,
      z: row.z + spot.offsetX * sin + spot.offsetZ * cos,
      rotationY: row.rotationY + (spot.rotationOffset ?? 0),
      state: spot.state,
      spotWidth: row.spotWidth ?? DEFAULT_CUSTOM_SPOT_WIDTH,
      spotDepth: row.spotDepth ?? DEFAULT_CUSTOM_SPOT_DEPTH,
    }));
  });
  return [...standalone, ...grouped];
}

export function createCustomMap(name = "我的停车场"): CustomMap {
  const now = Date.now();
  return {
    version: CUSTOM_MAP_VERSION,
    id: createId("map"),
    name,
    updatedAt: now,
    settings: {
      timeLimitSec: 90,
      penaltyPerHit: 1000,
    },
    spawn: {
      x: -8,
      z: 0,
      rotationY: 0,
    },
    parkingSpots: [
      { id: createId("spot"), x: 2.2, z: -3, rotationY: 0, state: "occupied" },
      { id: createId("spot"), x: 4, z: -3, rotationY: 0, state: "target" },
      { id: createId("spot"), x: 5.8, z: -3, rotationY: 0, state: "occupied" },
      { id: createId("spot"), x: 2.2, z: 3, rotationY: Math.PI, state: "occupied" },
      { id: createId("spot"), x: 4, z: 3, rotationY: Math.PI, state: "occupied" },
      { id: createId("spot"), x: 5.8, z: 3, rotationY: Math.PI, state: "occupied" },
    ],
    parkingRows: [],
    walls: [
      { id: createId("wall"), x: 4, z: -5.2, length: 8, rotationY: 0 },
      { id: createId("wall"), x: 8.2, z: 0, length: 10.8, rotationY: Math.PI / 2 },
      { id: createId("wall"), x: 4, z: 5.2, length: 8, rotationY: 0 },
    ],
    obstacles: [],
    facilities: [],
    roads: [],
  };
}

export function cloneCustomMap(source: CustomMap, name?: string): CustomMap {
  return {
    ...structuredClone(source),
    id: createId("map"),
    name: name ?? `${source.name} 副本`,
    updatedAt: Date.now(),
    parkingSpots: source.parkingSpots.map((spot) => ({
      ...spot,
      id: createId("spot"),
    })),
    parkingRows: source.parkingRows.map((row) => ({
      ...row,
      id: createId("row"),
      spots: row.spots.map((spot) => ({
        ...spot,
        id: createId("row-spot"),
      })),
    })),
    walls: source.walls.map((wall) => ({ ...wall, id: createId("wall") })),
    obstacles: source.obstacles.map((obstacle) => ({
      ...obstacle,
      id: createId("obstacle"),
    })),
    facilities: source.facilities.map((facility) => ({
      ...facility,
      id: createId("facility"),
    })),
    roads: source.roads.map((road) => ({
      ...structuredClone(road),
      id: createId("road"),
    })),
  };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

type StoredCustomMap = Omit<CustomMap, "parkingRows" | "facilities" | "roads"> & {
  parkingRows?: CustomParkingRow[];
  facilities?: CustomFacility[];
  roads?: CustomRoad[];
};

/** 只校验可安全编辑的数据结构；弯曲半径、越界等问题在地图校验中提示，避免丢弃用户草稿。 */
function isValidRoad(value: unknown): value is CustomRoad {
  if (!value || typeof value !== "object") return false;
  const road = value as Partial<CustomRoad>;
  const isPoint = (point: unknown) => {
    if (!point || typeof point !== "object") return false;
    const candidate = point as { x?: unknown; z?: unknown };
    return isFiniteNumber(candidate.x) && Math.abs(candidate.x) <= 1000 &&
      isFiniteNumber(candidate.z) && Math.abs(candidate.z) <= 1000;
  };
  return typeof road.id === "string" &&
    isFiniteNumber(road.x) && Math.abs(road.x) <= 1000 &&
    isFiniteNumber(road.z) && Math.abs(road.z) <= 1000 &&
    isFiniteNumber(road.rotationY) &&
    isFiniteNumber(road.width) && road.width >= 1.6 && road.width <= 8 &&
    isFiniteNumber(road.curbWidth) && road.curbWidth >= 0.1 && road.curbWidth <= 0.6 &&
    isFiniteNumber(road.curbHeight) && road.curbHeight >= 0.25 && road.curbHeight <= 1.2 &&
    Array.isArray(road.nodes) && road.nodes.length >= 2 && road.nodes.length <= 32 &&
    road.nodes.every((node) => isPoint(node) && isPoint(node.in) && isPoint(node.out));
}

function isValidFacility(value: unknown): value is CustomFacility {
  if (!value || typeof value !== "object") return false;
  const facility = value as Partial<CustomFacility>;
  return (
    typeof facility.id === "string" &&
    ["entrance", "fence", "carport", "barrier"].includes(facility.kind ?? "") &&
    isFiniteNumber(facility.x) &&
    isFiniteNumber(facility.z) &&
    isFiniteNumber(facility.rotationY) &&
    (facility.flipZ === undefined || typeof facility.flipZ === "boolean") &&
    isFiniteNumber(facility.width) && facility.width > 0 &&
    (facility.depth === undefined || (isFiniteNumber(facility.depth) && facility.depth > 0)) &&
    (facility.height === undefined || (isFiniteNumber(facility.height) && facility.height > 0))
  );
}

function isValidMap(value: unknown): value is StoredCustomMap {
  if (!value || typeof value !== "object") return false;
  const map = value as Partial<StoredCustomMap>;
  return (
    map.version === CUSTOM_MAP_VERSION &&
    typeof map.id === "string" &&
    typeof map.name === "string" &&
    Boolean(map.settings) &&
    isFiniteNumber(map.settings?.timeLimitSec) &&
    isFiniteNumber(map.settings?.penaltyPerHit) &&
    Boolean(map.spawn) &&
    isFiniteNumber(map.spawn?.x) &&
    isFiniteNumber(map.spawn?.z) &&
    isFiniteNumber(map.spawn?.rotationY) &&
    Array.isArray(map.parkingSpots) &&
    Array.isArray(map.walls) &&
    Array.isArray(map.obstacles) &&
    (map.facilities === undefined ||
      (Array.isArray(map.facilities) && map.facilities.every(isValidFacility))) &&
    (map.roads === undefined ||
      (Array.isArray(map.roads) && map.roads.every(isValidRoad)))
  );
}

export function loadCustomMaps(): CustomMap[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_MAP_STORAGE_KEY);
    if (!raw) return [createCustomMap()];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [createCustomMap()];
    const maps = parsed.filter(isValidMap).map((map) => ({
      ...map,
      parkingRows: Array.isArray(map.parkingRows) ? map.parkingRows : [],
      // v1 旧地图没有设施字段，加载时补空数组，原有地图可继续编辑。
      facilities: Array.isArray(map.facilities) ? map.facilities : [],
      roads: Array.isArray(map.roads) ? map.roads : [],
    }));
    return maps.length > 0 ? maps : [createCustomMap()];
  } catch {
    return [createCustomMap()];
  }
}

export function saveCustomMaps(maps: CustomMap[]): void {
  window.localStorage.setItem(CUSTOM_MAP_STORAGE_KEY, JSON.stringify(maps));
}

export function customMapToGameLevel(map: CustomMap): GameLevel {
  const allSpots = flattenCustomParkingSpots(map);
  const target = allSpots.find((spot) => spot.state === "target");
  const gameSpotIds = new Map(
    allSpots.map((spot, index) => [spot.id, `P-${index + 1}`]),
  );
  const silentEmptySpots = allSpots
    .filter((spot) => spot.state === "empty")
    .map((spot) => gameSpotIds.get(spot.id)!)
    .filter(Boolean);

  return {
    id: -1,
    label: map.name,
    difficultyStars: 2,
    winText: "停车完成",
    loseText: "本次挑战失败",
    winSubText: "这张停车场是你亲手设计的",
    loseSubText: "调整地图或再试一次",
    timeLimitSec: map.settings.timeLimitSec,
    wallet: CUSTOM_MAP_WALLET,
    penaltyPerHit: map.settings.penaltyPerHit,
    initialPos: [map.spawn.x, 0, map.spawn.z],
    initialRotY: map.spawn.rotationY,
    spotWidth: 1.8,
    spotDepth: 3.4,
    targetSpots: target ? [gameSpotIds.get(target.id)!] : [],
    emptySpotsCount: target ? 1 : 0,
    silentEmptySpots,
    boundary: { size: 40 },
    roads: map.roads.map((road) => ({
      position: [road.x, 0, road.z],
      rotationY: -road.rotationY,
      width: road.width,
      curbWidth: road.curbWidth,
      curbHeight: road.curbHeight,
      nodes: structuredClone(road.nodes),
    })),
    facilities: map.facilities.map((facility) => ({
      kind: facility.kind,
      position: [facility.x, 0, facility.z],
      // SVG 的正角度沿屏幕顺时针；Three 正 yaw 在 X/Z 平面反向。
      rotationY: -facility.rotationY,
      flipZ: facility.flipZ,
      width: facility.width,
      depth: facility.depth,
      height: facility.height,
    })),
    walls: map.walls.map((wall) => ({
      position: [wall.x, 0.5, wall.z],
      args: [wall.length, 1, 0.35],
      rotation: [0, wall.rotationY, 0],
    })),
    parkingLayout: allSpots.map((spot) => ({
      kind: "yige" as const,
      id: gameSpotIds.get(spot.id)!,
      position: [spot.x, 0, spot.z],
      rotation: [0, spot.rotationY, 0],
      spotWidth: spot.spotWidth ?? DEFAULT_CUSTOM_SPOT_WIDTH,
      spotDepth: spot.spotDepth ?? DEFAULT_CUSTOM_SPOT_DEPTH,
    })),
    propObstacles: map.obstacles.map((obstacle) => ({
      kind: obstacle.kind,
      position: [obstacle.x, 0, obstacle.z],
      rotation: [0, obstacle.rotationY, 0],
    })),
  };
}

function localPoint(
  x: number,
  z: number,
  centerX: number,
  centerZ: number,
  rotationY: number,
): { x: number; z: number } {
  const dx = x - centerX;
  const dz = z - centerZ;
  const cos = Math.cos(-rotationY);
  const sin = Math.sin(-rotationY);
  return {
    x: dx * cos - dz * sin,
    z: dx * sin + dz * cos,
  };
}

interface PlanarBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function roadEditorBounds(road: CustomRoad): PlanarBounds {
  const cos = Math.cos(road.rotationY);
  const sin = Math.sin(road.rotationY);
  const points = roadFootprint(road).map((point) => ({
    x: road.x + point.x * cos - point.z * sin,
    z: road.z + point.x * sin + point.z * cos,
  }));
  if (points.length === 0) {
    return { minX: road.x, maxX: road.x, minZ: road.z, maxZ: road.z };
  }
  return {
    minX: Math.min(...points.map((point) => point.x)),
    maxX: Math.max(...points.map((point) => point.x)),
    minZ: Math.min(...points.map((point) => point.z)),
    maxZ: Math.max(...points.map((point) => point.z)),
  };
}

/** 与设施模型的屋檐、底座外沿一致；width/depth 并不包含这些外伸部分。 */
function facilityLocalBounds(facility: CustomFacility): PlanarBounds {
  if (facility.kind === "entrance") {
    return getParkingEntrancePlan(facility.width, facility.flipZ).bounds;
  }
  if (facility.kind === "fence") {
    const halfLength = Math.max(0.5, facility.width) / 2;
    return { minX: -halfLength - 0.11, maxX: halfLength + 0.11, minZ: -0.11, maxZ: 0.11 };
  }
  if (facility.kind === "barrier") {
    const { width, depth } = getConcreteBarrierDimensions(facility);
    return { minX: -width / 2, maxX: width / 2, minZ: -depth / 2, maxZ: depth / 2 };
  }
  const halfWidth = Math.max(0.8, facility.width) / 2;
  const halfDepth = Math.max(1, facility.depth ?? 3.4) / 2;
  return {
    minX: -halfWidth - 0.46, maxX: halfWidth + 0.46,
    minZ: -halfDepth - 0.38, maxZ: halfDepth + 0.49,
  };
}

/** 包含旋转和平移后的世界坐标占地，供编辑器选择框与完整越界校验共用。 */
export function facilityEditorBounds(facility: CustomFacility): PlanarBounds {
  const local = facilityLocalBounds(facility);
  const cos = Math.cos(facility.rotationY);
  const sin = Math.sin(facility.rotationY);
  const corners = [local.minX, local.maxX].flatMap((x) =>
    [local.minZ, local.maxZ].map((z) => ({
      x: facility.x + x * cos - z * sin,
      z: facility.z + x * sin + z * cos,
    })),
  );
  return {
    minX: Math.min(...corners.map((point) => point.x)),
    maxX: Math.max(...corners.map((point) => point.x)),
    minZ: Math.min(...corners.map((point) => point.z)),
    maxZ: Math.max(...corners.map((point) => point.z)),
  };
}

interface PlanarRectangle {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
  rotationY: number;
}

/** 分离轴检测使斜向车、围栏仍按实际占地判断，避免误拦车道或车棚内部。 */
function rectanglesIntersect(a: PlanarRectangle, b: PlanarRectangle): boolean {
  const axesA = [
    { x: Math.cos(a.rotationY), z: Math.sin(a.rotationY) },
    { x: -Math.sin(a.rotationY), z: Math.cos(a.rotationY) },
  ];
  const axesB = [
    { x: Math.cos(b.rotationY), z: Math.sin(b.rotationY) },
    { x: -Math.sin(b.rotationY), z: Math.cos(b.rotationY) },
  ];
  const dot = (u: { x: number; z: number }, v: { x: number; z: number }) =>
    u.x * v.x + u.z * v.z;
  const delta = { x: b.x - a.x, z: b.z - a.z };
  return [...axesA, ...axesB].every((axis) => {
    const radiusA = a.halfX * Math.abs(dot(axesA[0], axis)) +
      a.halfZ * Math.abs(dot(axesA[1], axis));
    const radiusB = b.halfX * Math.abs(dot(axesB[0], axis)) +
      b.halfZ * Math.abs(dot(axesB[1], axis));
    return Math.abs(dot(delta, axis)) < radiusA + radiusB - 1e-8;
  });
}

function facilitySolidRectangles(facility: CustomFacility): PlanarRectangle[] {
  const solids: { x: number; z: number; halfX: number; halfZ: number }[] = [];
  if (facility.kind === "fence") {
    solids.push({ x: 0, z: 0, halfX: Math.max(0.5, facility.width) / 2 + 0.11, halfZ: 0.11 });
  } else if (facility.kind === "barrier") {
    const { width, depth } = getConcreteBarrierDimensions(facility);
    solids.push({ x: 0, z: 0, halfX: width / 2, halfZ: depth / 2 });
  } else if (facility.kind === "entrance") {
    const { booth, hinge, bollards } = getParkingEntrancePlan(facility.width, facility.flipZ);
    solids.push(
      { x: booth.x, z: booth.z, halfX: booth.width / 2, halfZ: booth.depth / 2 },
      { x: hinge.x, z: hinge.z, halfX: 0.095, halfZ: 0.105 },
    );
    for (const { x, z } of bollards) {
      solids.push({ x, z, halfX: 0.075, halfZ: 0.075 });
    }
  } else {
    const postX = Math.max(0.8, facility.width) / 2 + 0.22;
    const postZ = Math.max(1, facility.depth ?? 3.4) / 2 + 0.14;
    for (const x of [-postX, postX]) {
      for (const z of [-postZ, postZ]) {
        solids.push({ x, z, halfX: 0.16, halfZ: 0.16 });
      }
    }
  }
  const cos = Math.cos(facility.rotationY);
  const sin = Math.sin(facility.rotationY);
  return solids.map((solid) => ({
    ...solid,
    x: facility.x + solid.x * cos - solid.z * sin,
    z: facility.z + solid.x * sin + solid.z * cos,
    rotationY: facility.rotationY,
  }));
}

export function validateCustomMap(map: CustomMap): string[] {
  const errors: string[] = [];
  const allSpots = flattenCustomParkingSpots(map);
  const targets = allSpots.filter((spot) => spot.state === "target");
  if (allSpots.length === 0) errors.push("至少放置一个停车位");
  if (targets.length !== 1) errors.push("必须设置且只能设置一个目标车位");

  const halfWidth = CUSTOM_MAP_BOUNDS.width / 2;
  const halfDepth = CUSTOM_MAP_BOUNDS.depth / 2;
  const outside = (x: number, z: number, margin = 0) =>
    Math.abs(x) + margin > halfWidth || Math.abs(z) + margin > halfDepth;

  if (outside(map.spawn.x, map.spawn.z, 0.8)) {
    errors.push("起始车超出了可编辑区域");
  }
  if (
    allSpots.some((spot) =>
      outside(
        spot.x,
        spot.z,
        Math.max(
          spot.spotWidth ?? DEFAULT_CUSTOM_SPOT_WIDTH,
          spot.spotDepth ?? DEFAULT_CUSTOM_SPOT_DEPTH,
        ) / 2,
      ),
    )
  ) {
    errors.push("有停车位超出了可编辑区域");
  }
  if (map.walls.some((wall) => outside(wall.x, wall.z, 0.25))) {
    errors.push("有墙体中心超出了可编辑区域");
  }
  if (map.obstacles.some((item) => outside(item.x, item.z, 0.4))) {
    errors.push("有障碍物超出了可编辑区域");
  }
  const validFacilities = map.facilities.filter(isValidFacility);
  if (validFacilities.length !== map.facilities.length) {
    errors.push("停车场设施的位置或尺寸无效");
  }
  if (validFacilities.some((facility) => {
    const bounds = facilityEditorBounds(facility);
    return bounds.minX < -halfWidth || bounds.maxX > halfWidth ||
      bounds.minZ < -halfDepth || bounds.maxZ > halfDepth;
  })) {
    errors.push("有停车场设施超出了可编辑区域");
  }
  const validRoads = map.roads.filter(isValidRoad);
  if (validRoads.length !== map.roads.length) {
    errors.push("道路的位置、控制点或尺寸无效");
  }
  for (const [index, road] of validRoads.entries()) {
    const roadErrors = validateRoadShape(road);
    errors.push(...roadErrors.map((error) => `道路 ${index + 1}：${error}`));
    if (roadErrors.length > 0) continue;
    const bounds = roadEditorBounds(road);
    if (bounds.minX < -halfWidth || bounds.maxX > halfWidth ||
      bounds.minZ < -halfDepth || bounds.maxZ > halfDepth) {
      errors.push(`道路 ${index + 1}：路面或路沿超出了可编辑区域`);
    }
  }

  const spawnTouchesWall = map.walls.some((wall) => {
    const local = localPoint(
      map.spawn.x,
      map.spawn.z,
      wall.x,
      wall.z,
      wall.rotationY,
    );
    return Math.abs(local.x) < wall.length / 2 + 1.2 && Math.abs(local.z) < 1;
  });
  if (spawnTouchesWall) errors.push("起始车与墙体距离过近");

  const spawnRectangle: PlanarRectangle = {
    x: map.spawn.x, z: map.spawn.z, halfX: 1.2, halfZ: 0.55,
    // 出生车沿用现有 Three yaw；把它换到编辑器 X/Z 平面来比较。
    rotationY: -map.spawn.rotationY,
  };
  if (validFacilities.some((facility) =>
    facilitySolidRectangles(facility).some((solid) => rectanglesIntersect(spawnRectangle, solid)),
  )) {
    errors.push("起始车与停车场设施重叠，请避开岗亭、围栏、立柱和水泥墩");
  }
  if (validRoads.some((road) => {
    if (validateRoadShape(road).length > 0) return false;
    const cos = Math.cos(road.rotationY);
    const sin = Math.sin(road.rotationY);
    return buildRoadCurbColliders(road).some((collider) => {
      const [x, , z] = collider.position;
      return rectanglesIntersect(spawnRectangle, {
        x: road.x + x * cos - z * sin,
        z: road.z + x * sin + z * cos,
        halfX: collider.halfExtents[0],
        halfZ: collider.halfExtents[2],
        rotationY: road.rotationY - collider.rotationY,
      });
    });
  })) {
    errors.push("起始车与道路路沿重叠，请将车放在车道内或道路端口外");
  }

  return errors;
}
