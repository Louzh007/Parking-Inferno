import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FaArrowLeft,
  FaBezierCurve,
  FaArrowsUpDown,
  FaCopy,
  FaExpand,
  FaFloppyDisk,
  FaGripLines,
  FaMagnifyingGlassMinus,
  FaMagnifyingGlassPlus,
  FaPlay,
  FaPlus,
  FaRotateLeft,
  FaRotateRight,
  FaSquareParking,
  FaTrashCan,
  FaTriangleExclamation,
} from "react-icons/fa6";
import {
  CUSTOM_MAP_BOUNDS,
  DEFAULT_CUSTOM_SPOT_DEPTH,
  DEFAULT_CUSTOM_SPOT_WIDTH,
  cloneCustomMap,
  createFacility,
  createRoad,
  createParkingRow,
  createCustomMap,
  facilityEditorBounds,
  roadEditorBounds,
  flattenCustomParkingSpots,
  loadCustomMaps,
  makeEntityId,
  resizeParkingRow,
  saveCustomMaps,
  validateCustomMap,
  type CustomMap,
  type CustomFacility,
  type FlattenedCustomParkingSpot,
  type CustomParkingRow,
  type CustomSelection,
  type ParkingSpotState,
} from "../config/customLevels";
import type { ParkingFacilityKind, PropObstacleKind } from "../config/gameLevels";
import { CONCRETE_BARRIER_DIMENSIONS, getConcreteBarrierDimensions } from "../config/gameLevels";
import { getParkingEntrancePlan } from "../config/parkingEntrance";
import {
  DEFAULT_ROAD_WIDTH,
  DEFAULT_CURB_WIDTH,
  DEFAULT_CURB_HEIGHT,
  ROAD_TWO_WAY_MIN_WIDTH,
  hasRoadCenterline,
  validateRoadShape,
} from "../config/roads";
import { RoadControls, RoadSprite } from "./roads/RoadEditorLayer";
import { useRoadEditor } from "./roads/useRoadEditor";
import "./LevelEditor.css";

type PaletteKind =
  | "spawn"
  | "spot"
  | "row"
  | "wall"
  | "road"
  | ParkingFacilityKind
  | "xuegaotong"
  | "dianpingche"
  | "lixiangbaimo";

interface LevelEditorProps {
  onBack: () => void;
  onPlay: (map: CustomMap) => void;
  backLabel?: string;
}

interface ViewBoxState {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DragState {
  selections: CustomSelection[];
  anchor: CustomSelection;
  offsetX: number;
  offsetZ: number;
  anchorInitialX: number;
  anchorInitialZ: number;
  initialMap: CustomMap;
  historyPushed: boolean;
}

interface SnapGuide {
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
}

const DEFAULT_VIEWBOX: ViewBoxState = {
  x: -CUSTOM_MAP_BOUNDS.width / 2 - 1,
  y: -CUSTOM_MAP_BOUNDS.depth / 2 - 1,
  width: CUSTOM_MAP_BOUNDS.width + 2,
  height: CUSTOM_MAP_BOUNDS.depth + 2,
};
const GRID_SIZE = 0.5;
const SMART_SNAP_THRESHOLD = 0.42;
const EDITOR_CAR_ASSET = "./image/editor/car-top.png";
const EDITOR_WHITE_CAR_ASSET = "./image/editor/white-car-top.png";
const EDITOR_PARKED_CAR_WIDTH = 1.09;
const EDITOR_PARKED_CAR_LENGTH = 2.45;
const OBSTACLE_EDITOR_ASSETS: Record<
  PropObstacleKind,
  { src?: string; width: number; depth: number }
> = {
  xuegaotong: {
    // 程序化路锥底座约 0.25，略留边缘；命中范围另外保留足够空间。
    width: 0.3,
    depth: 0.3,
  },
  dianpingche: {
    src: "./image/editor/scooter-top.png",
    width: 0.8,
    depth: 1.2,
  },
  lixiangbaimo: {
    src: "./image/editor/parked-sedan-top.png",
    width: EDITOR_PARKED_CAR_LENGTH,
    depth: EDITOR_PARKED_CAR_WIDTH,
  },
};

const PALETTE: Array<{
  kind: PaletteKind;
  label: string;
  icon: React.ReactNode;
}> = [
  {
    kind: "spawn",
    label: "起始车",
    icon: <img src={EDITOR_CAR_ASSET} alt="" />,
  },
  { kind: "spot", label: "单个车位", icon: <FaSquareParking /> },
  { kind: "row", label: "一排车位", icon: <FaSquareParking /> },
  { kind: "wall", label: "墙体", icon: <FaGripLines /> },
  { kind: "road", label: "曲线道路", icon: <FaBezierCurve /> },
  { kind: "entrance", label: "岗亭道闸", icon: <FacilityPaletteIcon kind="entrance" /> },
  { kind: "fence", label: "栅栏", icon: <FacilityPaletteIcon kind="fence" /> },
  { kind: "carport", label: "钢结构车棚", icon: <FacilityPaletteIcon kind="carport" /> },
  { kind: "barrier", label: "水泥墩", icon: <FacilityPaletteIcon kind="barrier" /> },
  {
    kind: "xuegaotong",
    label: "雪糕筒",
    icon: <TrafficConePaletteIcon />,
  },
  {
    kind: "dianpingche",
    label: "电瓶车",
    icon: <img src={OBSTACLE_EDITOR_ASSETS.dianpingche.src} alt="" />,
  },
  {
    kind: "lixiangbaimo",
    label: "停放车辆",
    icon: <img src={OBSTACLE_EDITOR_ASSETS.lixiangbaimo.src} alt="" />,
  },
];

const FACILITY_LABELS: Record<ParkingFacilityKind, string> = {
  entrance: "岗亭道闸",
  fence: "栅栏",
  carport: "钢结构车棚",
  barrier: "水泥墩",
};

function TrafficConePaletteIcon() {
  return (
    <svg width="22" height="26" viewBox="0 0 22 26" fill="none" aria-hidden="true">
      <path d="m2 20 2-2h14l2 2v4H2z" fill="#282e30" stroke="#667076" strokeWidth=".7" />
      <path d="M9.5 2h3L17 20c-3.8 1.2-8.2 1.2-12 0z" fill="#e87530" stroke="#b25229" strokeWidth=".6" />
      <path d="m8 8 6-.1 1 3.5-8 .1zm-1.7 6.2 9.4-.1 1 3.5-11.3.1z" fill="#e3ddc2" />
      <path d="m10.1 3-3 16m2.6-9 .2 1.2m4 3.4.3 1.2" stroke="#f6ab6a" strokeWidth=".5" opacity=".65" />
      <path d="m5.5 20 2-1m6 .5 2 .4" stroke="#9e592f" strokeWidth=".7" />
      <ellipse cx="11" cy="2.2" rx="1.4" ry=".6" fill="#7f482e" />
    </svg>
  );
}

function TrafficConeTopSprite({ width, depth }: { width: number; depth: number }) {
  return (
    <svg x={-width / 2} y={-depth / 2} width={width} height={depth}
      viewBox="-50 -50 100 100" filter="url(#editor-shadow)" pointerEvents="none" aria-hidden="true">
      <path d="M-36-46H36L46-36V36L36 46H-36L-46 36V-36Z" fill="#2b3030" stroke="#69716f" strokeWidth="2" />
      <circle r="36" fill="#e47b36" stroke="#b75f32" strokeWidth="2" />
      <circle r="26" fill="none" stroke="#ddd6bb" strokeWidth="7" />
      <circle r="14" fill="none" stroke="#e7dfc6" strokeWidth="6" />
      <path d="m-27 3 4 1m11-19 2 2m28 3 3 1" stroke="#c8874d" strokeWidth="2" />
      <circle r="6" fill="#f0944b" />
      <circle r="3.5" fill="#594634" />
    </svg>
  );
}

function FacilityPaletteIcon({ kind }: { kind: ParkingFacilityKind }) {
  return (
    <svg width="32" height="28" viewBox="0 0 32 28" fill="none" aria-hidden="true">
      {kind === "entrance" ? (
        <>
          <path d="M3 13h10v11H3z" fill="#657886" stroke="currentColor" />
          <path d="M2 11h12v3H2z" fill="#9db3bf" />
          <path d="M5 16h6v4H5z" fill="#bce8f0" />
          <path d="M16 18h13" stroke="#eee8df" strokeWidth="3" />
          <path d="M18 18h3m4 0h3" stroke="#e96858" strokeWidth="3" />
          <path d="M16 18v6m13-3v3" stroke="currentColor" strokeWidth="2" />
        </>
      ) : kind === "fence" ? (
        <>
          <path d="M4 8h24v13H4z" fill="#637785" fillOpacity=".25" stroke="currentColor" />
          <path d="m4 9 13 12M11 8l14 13M18 8l10 10M4 17l9-9m-3 13L23 8m-6 13 11-10" stroke="currentColor" strokeOpacity=".65" />
          <path d="M4 5v20M28 5v20" stroke="currentColor" strokeWidth="2.2" />
        </>
      ) : kind === "barrier" ? (
        <>
          <path d="m3 21 3-6 2-7h16l2 7 3 6v3H3z" fill="#b7b7ac" stroke="currentColor" strokeWidth="1.1" />
          <path d="M6 15h20M8 8h16M4 21h24" stroke="#e8e5d9" strokeWidth="1.2" />
          <path d="M10 8V6m12 2V6" stroke="#81877f" strokeWidth="1.3" />
          <path d="M8 18h3m7 1h4M12 12h2" stroke="#93978d" strokeWidth="1" />
        </>
      ) : (
        <>
          <path d="M5 14v11m22-11v11M10 14v8m12-8v8" stroke="currentColor" strokeWidth="2" />
          <path d="m2 13 14-8 14 8-14 4z" fill="#7b99aa" stroke="currentColor" />
          <path d="m16 5 0 12m-9-7 14 4m-9-7 14 4" stroke="#bbccd4" strokeWidth=".8" />
        </>
      )}
    </svg>
  );
}

function FacilitySprite({ facility }: { facility: CustomFacility }) {
  const { width } = facility;
  if (facility.kind === "barrier") {
    const dimensions = getConcreteBarrierDimensions(facility);
    const length = dimensions.width;
    const depth = dimensions.depth;
    const topDepth = depth * 0.29;
    return (
      <g pointerEvents="none">
        <rect x={-length / 2} y={-depth / 2} width={length} height={depth} rx=".015"
          fill="#b3b4aa" stroke="#777e76" strokeWidth=".022" />
        <rect x={-length / 2 + 0.015} y={-depth * 0.225} width={length - 0.03} height={depth * 0.45}
          fill="#cfcec3" stroke="#989c92" strokeWidth=".012" />
        <rect x={-length / 2 + 0.015} y={-topDepth / 2} width={length - 0.03} height={topDepth}
          fill="#e2e0d6" stroke="#faf8eb" strokeWidth=".012" />
        {[-1, 1].map((side) => <path key={side}
          d={`M ${side * length * 0.29} ${-topDepth * 0.3} v ${topDepth * 0.6}`}
          stroke="#747970" strokeWidth=".018" />)}
        <path d={`M ${-length * 0.34} ${depth * 0.34} h ${length * 0.11} M ${length * 0.13} ${-depth * 0.35} h ${length * 0.17}`}
          stroke="#92968a" strokeWidth=".018" strokeOpacity=".7" />
      </g>
    );
  }
  if (facility.kind === "fence") {
    const count = Math.max(1, Math.ceil(width / 2));
    return (
      <g pointerEvents="none">
        <rect x={-width / 2} y="-.08" width={width} height=".16" fill="#8197a2" fillOpacity=".45" stroke="#bfd0d8" strokeWidth=".035" />
        <path d={`M ${-width / 2} -.06 H ${width / 2} M ${-width / 2} .06 H ${width / 2}`} stroke="#d0dbe0" strokeWidth=".035" />
        {Array.from({ length: count + 1 }, (_, i) => (
          <rect key={i} x={-width / 2 + (width * i) / count - 0.09} y="-.09" width=".18" height=".18" rx=".025" fill="#c8d4da" stroke="#667b87" strokeWidth=".025" />
        ))}
      </g>
    );
  }
  if (facility.kind === "carport") {
    const depth = facility.depth ?? 3.4;
    const halfRoofWidth = width / 2 + 0.44;
    const halfRoofDepth = depth / 2 + 0.36;
    const postX = width / 2 + 0.22;
    const postZ = depth / 2 + 0.14;
    const purlins = Math.max(2, Math.ceil(width / 1.8));
    return (
      <g pointerEvents="none">
        <rect x={-halfRoofWidth} y={-halfRoofDepth} width={halfRoofWidth * 2} height={halfRoofDepth * 2} fill="#8aa6b8" fillOpacity=".2" stroke="#8db3c8" strokeWidth=".065" />
        {Array.from({ length: 5 }, (_, i) => {
          const z = -halfRoofDepth + (halfRoofDepth * 2 * i) / 4;
          return <path key={i} d={`M ${-halfRoofWidth} ${z} H ${halfRoofWidth}`} stroke="#a6becc" strokeOpacity=".6" strokeWidth={i === 2 ? ".07" : ".025"} />;
        })}
        {Array.from({ length: purlins + 1 }, (_, i) => {
          const x = -postX + (postX * 2 * i) / purlins;
          return <path key={i} d={`M ${x} ${-postZ} V ${postZ}`} stroke="#b7c8d0" strokeWidth=".06" strokeOpacity=".7" />;
        })}
        {[-postX, postX].flatMap((x) =>
          [-postZ, postZ].map((z) => (
            <rect key={`${x}-${z}`} x={x - 0.1} y={z - 0.1} width=".2" height=".2" fill="#dbe0df" stroke="#526974" strokeWidth=".035" />
          )),
        )}
        <path d={`M ${-halfRoofWidth} ${halfRoofDepth + 0.045} H ${halfRoofWidth}`} stroke="#a9bdc5" strokeWidth=".07" />
        <text x="0" y=".1" textAnchor="middle" fontSize=".28" fill="#c5dce8">钢结构车棚</text>
      </g>
    );
  }
  const { booth, hinge, bollards, zSign, width: openingWidth } =
    getParkingEntrancePlan(width, facility.flipZ);
  const boothRoofWidth = booth.width * 1.22;
  const boothRoofDepth = booth.depth * 1.25;
  return (
    <g pointerEvents="none">
      <path d={`M ${-openingWidth / 2} ${-1.1 * zSign} V ${0.3 * zSign} M ${openingWidth / 2} ${-1.1 * zSign} V ${0.3 * zSign}`} stroke="#c3c7bf" strokeOpacity=".55" strokeDasharray=".2 .14" strokeWidth=".04" />
      <rect x={booth.x - boothRoofWidth / 2} y={booth.z - boothRoofDepth / 2} width={boothRoofWidth} height={boothRoofDepth} rx=".035" fill="#819dab" stroke="#c9dce2" strokeWidth=".06" />
      <path d={`M ${booth.x - boothRoofWidth / 2 + 0.08} ${booth.z - 0.3 * zSign} H ${booth.x + boothRoofWidth / 2 - 0.08}`} stroke="#b6c9d2" strokeWidth=".04" />
      <text x={booth.x} y={booth.z + 0.12} textAnchor="middle" fontSize=".24" fill="#eff8fb">岗亭</text>
      <rect x={hinge.x - 0.09} y={hinge.z - 0.11} width=".18" height=".22" rx=".025" fill="#d6d7c9" stroke="#6e848c" strokeWidth=".025" />
      <path d={`M ${hinge.x} ${hinge.z} H ${openingWidth / 2}`} stroke="#f1ede1" strokeWidth=".09" />
      <path d={`M ${hinge.x} ${hinge.z} H ${openingWidth / 2}`} stroke="#d85e4e" strokeWidth=".09" strokeDasharray=".18 .18" />
      {bollards.map(({ x, z }) => (
        <circle key={`${x}-${z}`} cx={x} cy={z} r=".07" fill="#f5c85d" stroke="#626c70" strokeWidth=".025" />
      ))}
      <path d="M 0 .3 V -.05 M -.14 .09 L 0 -.05 L .14 .09" transform={`scale(1 ${zSign})`} stroke="#9fc1ca" strokeWidth=".055" />
    </g>
  );
}

function ParkingCarSprite({
  src = EDITOR_CAR_ASSET,
  rotateToLane = false,
}: {
  src?: string;
  rotateToLane?: boolean;
}) {
  return (
    <image
      href={src}
      x="-.66"
      y="-1.3"
      width="1.32"
      height="2.6"
      preserveAspectRatio="xMidYMid meet"
      transform={rotateToLane ? "rotate(90)" : undefined}
      filter="url(#editor-shadow)"
      pointerEvents="none"
    />
  );
}

function snap(value: number): number {
  return Math.round(value / GRID_SIZE) * GRID_SIZE;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function degrees(rad: number): number {
  return Math.round((rad * 180) / Math.PI);
}

function radians(deg: number): number {
  return (deg * Math.PI) / 180;
}

function sameSelection(a: CustomSelection | null, b: CustomSelection): boolean {
  if (!a || a.kind !== b.kind) return false;
  if (a.kind === "spawn" && b.kind === "spawn") return true;
  if (!("id" in a) || !("id" in b) || a.id !== b.id) return false;
  if (a.kind === "rowSpot" && b.kind === "rowSpot") {
    return a.rowId === b.rowId;
  }
  return true;
}

function selectionKey(selection: CustomSelection): string {
  if (selection.kind === "spawn") return "spawn";
  if (selection.kind === "rowSpot") {
    return `rowSpot:${selection.rowId}:${selection.id}`;
  }
  return `${selection.kind}:${selection.id}`;
}

function selectionContains(
  selections: CustomSelection[],
  candidate: CustomSelection,
): boolean {
  const key = selectionKey(candidate);
  return selections.some((selection) => selectionKey(selection) === key);
}

function selectionLayerCompatible(
  current: CustomSelection[],
  candidate: CustomSelection,
): CustomSelection[] {
  if (candidate.kind === "rowSpot") {
    return current.filter(
      (selection) =>
        selection.kind === "rowSpot" && selection.rowId === candidate.rowId,
    );
  }
  return current.filter((selection) => selection.kind !== "rowSpot");
}

function rowSpotWorldPosition(
  row: CustomParkingRow,
  spot: CustomParkingRow["spots"][number],
) {
  const cos = Math.cos(row.rotationY);
  const sin = Math.sin(row.rotationY);
  return {
    x: row.x + spot.offsetX * cos - spot.offsetZ * sin,
    z: row.z + spot.offsetX * sin + spot.offsetZ * cos,
    rotationY: row.rotationY + (spot.rotationOffset ?? 0),
  };
}

function worldToRowLocal(
  row: CustomParkingRow,
  x: number,
  z: number,
) {
  const dx = x - row.x;
  const dz = z - row.z;
  const cos = Math.cos(-row.rotationY);
  const sin = Math.sin(-row.rotationY);
  return {
    offsetX: dx * cos - dz * sin,
    offsetZ: dx * sin + dz * cos,
  };
}

function parallelRotation(a: number, b: number): boolean {
  const raw = Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  return Math.min(raw, Math.abs(Math.PI - raw)) <= radians(8);
}

function spotDimensions(spot: FlattenedCustomParkingSpot) {
  return {
    width: spot.spotWidth ?? DEFAULT_CUSTOM_SPOT_WIDTH,
    depth: spot.spotDepth ?? DEFAULT_CUSTOM_SPOT_DEPTH,
  };
}

function applySelectionDelta(
  source: CustomMap,
  selections: CustomSelection[],
  deltaX: number,
  deltaZ: number,
): CustomMap {
  const map = structuredClone(source);
  for (const selection of selections) {
    if (selection.kind === "spawn") {
      map.spawn.x = source.spawn.x + deltaX;
      map.spawn.z = source.spawn.z + deltaZ;
    } else if (selection.kind === "spot") {
      const original = source.parkingSpots.find((spot) => spot.id === selection.id);
      const spot = map.parkingSpots.find((item) => item.id === selection.id);
      if (original && spot) {
        spot.x = original.x + deltaX;
        spot.z = original.z + deltaZ;
      }
    } else if (selection.kind === "row") {
      const original = source.parkingRows.find((row) => row.id === selection.id);
      const row = map.parkingRows.find((item) => item.id === selection.id);
      if (original && row) {
        row.x = original.x + deltaX;
        row.z = original.z + deltaZ;
      }
    } else if (selection.kind === "rowSpot") {
      const originalRow = source.parkingRows.find(
        (row) => row.id === selection.rowId,
      );
      const originalSpot = originalRow?.spots.find(
        (spot) => spot.id === selection.id,
      );
      const row = map.parkingRows.find((item) => item.id === selection.rowId);
      const spot = row?.spots.find((item) => item.id === selection.id);
      if (originalRow && originalSpot && row && spot) {
        const originalWorld = rowSpotWorldPosition(originalRow, originalSpot);
        const local = worldToRowLocal(
          row,
          originalWorld.x + deltaX,
          originalWorld.z + deltaZ,
        );
        spot.offsetX = snap(local.offsetX);
        spot.offsetZ = snap(local.offsetZ);
      }
    } else if (selection.kind === "wall") {
      const original = source.walls.find((wall) => wall.id === selection.id);
      const wall = map.walls.find((item) => item.id === selection.id);
      if (original && wall) {
        wall.x = original.x + deltaX;
        wall.z = original.z + deltaZ;
      }
    } else if (selection.kind === "road") {
      const original = source.roads.find((item) => item.id === selection.id);
      const road = map.roads.find((item) => item.id === selection.id);
      if (original && road) {
        road.x = original.x + deltaX;
        road.z = original.z + deltaZ;
      }
    } else if (selection.kind === "facility") {
      const original = source.facilities.find((item) => item.id === selection.id);
      const facility = map.facilities.find((item) => item.id === selection.id);
      if (original && facility) {
        facility.x = original.x + deltaX;
        facility.z = original.z + deltaZ;
      }
    } else {
      const original = source.obstacles.find(
        (obstacle) => obstacle.id === selection.id,
      );
      const obstacle = map.obstacles.find((item) => item.id === selection.id);
      if (original && obstacle) {
        obstacle.x = original.x + deltaX;
        obstacle.z = original.z + deltaZ;
      }
    }
  }
  map.updatedAt = Date.now();
  return map;
}

function snapParkingSelections(
  map: CustomMap,
  selections: CustomSelection[],
  proposedDeltaX: number,
  proposedDeltaZ: number,
): { deltaX: number; deltaZ: number; guide: SnapGuide } | null {
  const selectedSpotIds = new Set<string>();
  for (const selection of selections) {
    if (selection.kind === "spot" || selection.kind === "rowSpot") {
      selectedSpotIds.add(selection.id);
    } else if (selection.kind === "row") {
      map.parkingRows
        .find((row) => row.id === selection.id)
        ?.spots.forEach((spot) => selectedSpotIds.add(spot.id));
    }
  }
  if (selectedSpotIds.size === 0) return null;

  const movedMap = applySelectionDelta(
    map,
    selections,
    proposedDeltaX,
    proposedDeltaZ,
  );
  const movingSpots = flattenCustomParkingSpots(movedMap).filter((spot) =>
    selectedSpotIds.has(spot.id),
  );
  const otherSpots = flattenCustomParkingSpots(map).filter(
    (spot) => !selectedSpotIds.has(spot.id),
  );

  let best:
    | { x: number; z: number; guide: SnapGuide; score: number }
    | undefined;

  for (const moving of movingSpots) {
    const movingSize = spotDimensions(moving);
    for (const target of otherSpots) {
      if (!parallelRotation(moving.rotationY, target.rotationY)) continue;
      const targetSize = spotDimensions(target);
      const local = worldToRowLocal(
        {
          id: "snap-target",
          x: target.x,
          z: target.z,
          rotationY: target.rotationY,
          spots: [],
        },
        moving.x,
        moving.z,
      );
      const candidatesX = [
        0,
        (targetSize.width + movingSize.width) / 2,
        -(targetSize.width + movingSize.width) / 2,
      ];
      const candidatesZ = [
        0,
        (targetSize.depth + movingSize.depth) / 2,
        -(targetSize.depth + movingSize.depth) / 2,
      ];
      const nearestX = candidatesX.reduce((nearest, value) =>
        Math.abs(value - local.offsetX) < Math.abs(nearest - local.offsetX)
          ? value
          : nearest,
      );
      const nearestZ = candidatesZ.reduce((nearest, value) =>
        Math.abs(value - local.offsetZ) < Math.abs(nearest - local.offsetZ)
          ? value
          : nearest,
      );
      const snapX =
        Math.abs(nearestX - local.offsetX) <= SMART_SNAP_THRESHOLD &&
        Math.abs(local.offsetZ) <=
          (targetSize.depth + movingSize.depth) / 2 + 1;
      const snapZ =
        Math.abs(nearestZ - local.offsetZ) <= SMART_SNAP_THRESHOLD &&
        Math.abs(local.offsetX) <=
          (targetSize.width + movingSize.width) / 2 + 1;
      if (!snapX && !snapZ) continue;

      const snappedLocalX = snapX ? nearestX : local.offsetX;
      const snappedLocalZ = snapZ ? nearestZ : local.offsetZ;
      const cos = Math.cos(target.rotationY);
      const sin = Math.sin(target.rotationY);
      const snappedMovingX =
        target.x + snappedLocalX * cos - snappedLocalZ * sin;
      const snappedMovingZ =
        target.z + snappedLocalX * sin + snappedLocalZ * cos;
      const correctionX = snappedMovingX - moving.x;
      const correctionZ = snappedMovingZ - moving.z;
      const score = Math.hypot(correctionX, correctionZ);
      if (!best || score < best.score) {
        best = {
          x: proposedDeltaX + correctionX,
          z: proposedDeltaZ + correctionZ,
          score,
          guide: {
            fromX: target.x,
            fromZ: target.z,
            toX: snappedMovingX,
            toZ: snappedMovingZ,
          },
        };
      }
    }
  }

  return best
    ? {
        deltaX: best.x,
        deltaZ: best.z,
        guide: best.guide,
      }
    : null;
}

function selectionPosition(map: CustomMap, selection: CustomSelection) {
  if (selection.kind === "spawn") return map.spawn;
  if (selection.kind === "spot") {
    return map.parkingSpots.find((spot) => spot.id === selection.id);
  }
  if (selection.kind === "row") {
    return map.parkingRows.find((row) => row.id === selection.id);
  }
  if (selection.kind === "rowSpot") {
    const row = map.parkingRows.find((item) => item.id === selection.rowId);
    const spot = row?.spots.find((item) => item.id === selection.id);
    return row && spot ? rowSpotWorldPosition(row, spot) : undefined;
  }
  if (selection.kind === "wall") {
    return map.walls.find((wall) => wall.id === selection.id);
  }
  if (selection.kind === "facility") {
    return map.facilities.find((facility) => facility.id === selection.id);
  }
  if (selection.kind === "road") {
    return map.roads.find((road) => road.id === selection.id);
  }
  return map.obstacles.find((obstacle) => obstacle.id === selection.id);
}

interface WorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function rotatedRectangleBounds(
  x: number,
  z: number,
  width: number,
  depth: number,
  rotationY: number,
): WorldBounds {
  const cos = Math.abs(Math.cos(rotationY));
  const sin = Math.abs(Math.sin(rotationY));
  const halfX = (cos * width + sin * depth) / 2;
  const halfZ = (sin * width + cos * depth) / 2;
  return {
    minX: x - halfX,
    maxX: x + halfX,
    minZ: z - halfZ,
    maxZ: z + halfZ,
  };
}

function mergeBounds(bounds: WorldBounds[]): WorldBounds | null {
  if (bounds.length === 0) return null;
  return bounds.reduce((merged, current) => ({
    minX: Math.min(merged.minX, current.minX),
    maxX: Math.max(merged.maxX, current.maxX),
    minZ: Math.min(merged.minZ, current.minZ),
    maxZ: Math.max(merged.maxZ, current.maxZ),
  }));
}

function selectionBounds(
  map: CustomMap,
  selection: CustomSelection,
): WorldBounds | null {
  if (selection.kind === "spawn") {
    return rotatedRectangleBounds(
      map.spawn.x,
      map.spawn.z,
      2.5,
      1.24,
      map.spawn.rotationY,
    );
  }
  if (selection.kind === "spot") {
    const spot = map.parkingSpots.find((item) => item.id === selection.id);
    return spot
      ? rotatedRectangleBounds(
          spot.x,
          spot.z,
          spot.spotWidth ?? DEFAULT_CUSTOM_SPOT_WIDTH,
          spot.spotDepth ?? DEFAULT_CUSTOM_SPOT_DEPTH,
          spot.rotationY,
        )
      : null;
  }
  if (selection.kind === "row" || selection.kind === "rowSpot") {
    const rowId = selection.kind === "row" ? selection.id : selection.rowId;
    const row = map.parkingRows.find((item) => item.id === rowId);
    if (!row) return null;
    const spots =
      selection.kind === "row"
        ? row.spots
        : row.spots.filter((spot) => spot.id === selection.id);
    return mergeBounds(
      spots.map((spot) => {
        const world = rowSpotWorldPosition(row, spot);
        return rotatedRectangleBounds(
          world.x,
          world.z,
          row.spotWidth ?? DEFAULT_CUSTOM_SPOT_WIDTH,
          row.spotDepth ?? DEFAULT_CUSTOM_SPOT_DEPTH,
          world.rotationY,
        );
      }),
    );
  }
  if (selection.kind === "wall") {
    const wall = map.walls.find((item) => item.id === selection.id);
    return wall
      ? rotatedRectangleBounds(
          wall.x,
          wall.z,
          wall.length,
          0.48,
          wall.rotationY,
        )
      : null;
  }
  if (selection.kind === "facility") {
    const facility = map.facilities.find((item) => item.id === selection.id);
    return facility ? facilityEditorBounds(facility) : null;
  }
  if (selection.kind === "road") {
    const road = map.roads.find((item) => item.id === selection.id);
    return road ? roadEditorBounds(road) : null;
  }
  const obstacle = map.obstacles.find((item) => item.id === selection.id);
  if (!obstacle) return null;
  const dimensions = OBSTACLE_EDITOR_ASSETS[obstacle.kind];
  return rotatedRectangleBounds(
    obstacle.x,
    obstacle.z,
    dimensions.width,
    dimensions.depth,
    obstacle.kind === "lixiangbaimo" ? -obstacle.rotationY : obstacle.rotationY,
  );
}

function selectionPivot(
  map: CustomMap,
  selections: CustomSelection[],
): { x: number; z: number } | null {
  const bounds = mergeBounds(
    selections
      .map((selection) => selectionBounds(map, selection))
      .filter((value): value is WorldBounds => value !== null),
  );
  return bounds
    ? {
        x: (bounds.minX + bounds.maxX) / 2,
        z: (bounds.minZ + bounds.maxZ) / 2,
      }
    : null;
}

function rotatePointAround(
  x: number,
  z: number,
  pivot: { x: number; z: number },
  angle: number,
) {
  const dx = x - pivot.x;
  const dz = z - pivot.z;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: pivot.x + dx * cos - dz * sin,
    z: pivot.z + dx * sin + dz * cos,
  };
}

function rotateSelectionGroup(
  source: CustomMap,
  selections: CustomSelection[],
  angle: number,
): CustomMap {
  const pivot = selectionPivot(source, selections);
  if (!pivot) return source;
  const map = structuredClone(source);
  const tidy = (value: number) => Math.round(value * 1000) / 1000;

  for (const selection of selections) {
    if (selection.kind === "spawn") {
      const point = rotatePointAround(
        source.spawn.x,
        source.spawn.z,
        pivot,
        angle,
      );
      map.spawn.x = tidy(point.x);
      map.spawn.z = tidy(point.z);
      map.spawn.rotationY += angle;
    } else if (selection.kind === "spot") {
      const original = source.parkingSpots.find((spot) => spot.id === selection.id);
      const spot = map.parkingSpots.find((item) => item.id === selection.id);
      if (original && spot) {
        const point = rotatePointAround(original.x, original.z, pivot, angle);
        spot.x = tidy(point.x);
        spot.z = tidy(point.z);
        spot.rotationY += angle;
      }
    } else if (selection.kind === "row") {
      const original = source.parkingRows.find((row) => row.id === selection.id);
      const row = map.parkingRows.find((item) => item.id === selection.id);
      if (original && row) {
        const point = rotatePointAround(original.x, original.z, pivot, angle);
        row.x = tidy(point.x);
        row.z = tidy(point.z);
        row.rotationY += angle;
      }
    } else if (selection.kind === "rowSpot") {
      const originalRow = source.parkingRows.find(
        (row) => row.id === selection.rowId,
      );
      const originalSpot = originalRow?.spots.find(
        (spot) => spot.id === selection.id,
      );
      const row = map.parkingRows.find((item) => item.id === selection.rowId);
      const spot = row?.spots.find((item) => item.id === selection.id);
      if (originalRow && originalSpot && row && spot) {
        const world = rowSpotWorldPosition(originalRow, originalSpot);
        const point = rotatePointAround(world.x, world.z, pivot, angle);
        const local = worldToRowLocal(row, point.x, point.z);
        spot.offsetX = tidy(local.offsetX);
        spot.offsetZ = tidy(local.offsetZ);
        spot.rotationOffset = (spot.rotationOffset ?? 0) + angle;
      }
    } else if (selection.kind === "wall") {
      const original = source.walls.find((wall) => wall.id === selection.id);
      const wall = map.walls.find((item) => item.id === selection.id);
      if (original && wall) {
        const point = rotatePointAround(original.x, original.z, pivot, angle);
        wall.x = tidy(point.x);
        wall.z = tidy(point.z);
        wall.rotationY += angle;
      }
    } else if (selection.kind === "road") {
      const original = source.roads.find((item) => item.id === selection.id);
      const road = map.roads.find((item) => item.id === selection.id);
      if (original && road) {
        const point = rotatePointAround(original.x, original.z, pivot, angle);
        road.x = tidy(point.x);
        road.z = tidy(point.z);
        road.rotationY += angle;
      }
    } else if (selection.kind === "facility") {
      const original = source.facilities.find((item) => item.id === selection.id);
      const facility = map.facilities.find((item) => item.id === selection.id);
      if (original && facility) {
        const point = rotatePointAround(original.x, original.z, pivot, angle);
        facility.x = tidy(point.x);
        facility.z = tidy(point.z);
        facility.rotationY += angle;
      }
    } else {
      const original = source.obstacles.find(
        (obstacle) => obstacle.id === selection.id,
      );
      const obstacle = map.obstacles.find((item) => item.id === selection.id);
      if (original && obstacle) {
        const point = rotatePointAround(original.x, original.z, pivot, angle);
        obstacle.x = tidy(point.x);
        obstacle.z = tidy(point.z);
        obstacle.rotationY += obstacle.kind === "lixiangbaimo" ? -angle : angle;
      }
    }
  }
  map.updatedAt = Date.now();
  return map;
}

function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="level-editor-number-field">
      <span>{label}</span>
      <div>
        <input
          type="number"
          value={Number.isInteger(value) ? value : Number(value.toFixed(2))}
          min={min}
          max={max}
          step={step}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next)) onChange(clamp(next, min, max));
          }}
        />
        {suffix && <small>{suffix}</small>}
      </div>
    </label>
  );
}

export default function LevelEditor({
  onBack,
  onPlay,
  backLabel = "返回游戏",
}: LevelEditorProps) {
  const [maps, setMaps] = useState<CustomMap[]>(() => loadCustomMaps());
  const [activeMapId, setActiveMapId] = useState(() => maps[0].id);
  const [selectedItems, setSelectedItems] = useState<CustomSelection[]>([]);
  const [viewBox, setViewBox] = useState<ViewBoxState>(DEFAULT_VIEWBOX);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [saveState, setSaveState] = useState("已自动保存");
  const [snapGuide, setSnapGuide] = useState<SnapGuide | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const historyRef = useRef<CustomMap[]>([]);
  const futureRef = useRef<CustomMap[]>([]);

  const selection = selectedItems.at(-1) ?? null;
  const setSelection = useCallback((next: CustomSelection | null) => {
    setSelectedItems(next ? [next] : []);
  }, []);
  const isSelected = useCallback(
    (candidate: CustomSelection) => selectionContains(selectedItems, candidate),
    [selectedItems],
  );

  const activeMap = useMemo(
    () => maps.find((map) => map.id === activeMapId) ?? maps[0],
    [activeMapId, maps],
  );
  const allParkingSpots = useMemo(
    () => flattenCustomParkingSpots(activeMap),
    [activeMap],
  );

  useEffect(() => {
    saveCustomMaps(maps);
    setSaveState("已自动保存");
  }, [maps]);

  const replaceActiveMap = useCallback(
    (next: CustomMap) => {
      setMaps((current) =>
        current.map((map) => (map.id === activeMap.id ? next : map)),
      );
      setValidationErrors([]);
    },
    [activeMap.id],
  );

  const pushHistory = useCallback(() => {
    historyRef.current = [...historyRef.current.slice(-39), structuredClone(activeMap)];
    futureRef.current = [];
  }, [activeMap]);

  const commitMap = useCallback(
    (updater: (map: CustomMap) => CustomMap) => {
      pushHistory();
      setSnapGuide(null);
      replaceActiveMap({
        ...updater(structuredClone(activeMap)),
        updatedAt: Date.now(),
      });
      setSaveState("保存中");
    },
    [activeMap, pushHistory, replaceActiveMap],
  );

  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, z: 0 };
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const matrix = svg.getScreenCTM();
    if (!matrix) return { x: 0, z: 0 };
    const result = point.matrixTransform(matrix.inverse());
    return { x: result.x, z: result.y };
  }, []);

  const roadEditor = useRoadEditor({ activeMap, commitMap, setSelection, screenToWorld });

  const cancelRoadInteraction = roadEditor.cancelInteraction;
  useEffect(() => {
    historyRef.current = [];
    futureRef.current = [];
    dragRef.current = null;
    setSelectedItems([]);
    setSnapGuide(null);
  }, [activeMap.id]);

  const undo = useCallback(() => {
    cancelRoadInteraction();
    const previous = historyRef.current.at(-1);
    if (!previous) return;
    historyRef.current = historyRef.current.slice(0, -1);
    futureRef.current = [...futureRef.current, structuredClone(activeMap)];
    replaceActiveMap(previous);
    setSelection(null);
  }, [activeMap, cancelRoadInteraction, replaceActiveMap, setSelection]);

  const redo = useCallback(() => {
    cancelRoadInteraction();
    const next = futureRef.current.at(-1);
    if (!next) return;
    futureRef.current = futureRef.current.slice(0, -1);
    historyRef.current = [...historyRef.current, structuredClone(activeMap)];
    replaceActiveMap(next);
    setSelection(null);
  }, [activeMap, cancelRoadInteraction, replaceActiveMap, setSelection]);

  const updateSelection = useCallback(
    (patch: Record<string, number | string | boolean>) => {
      if (!selection) return;
      commitMap((map) => {
        const requestedState = patch.state as ParkingSpotState | undefined;
        if (requestedState === "target") {
          map.parkingSpots = map.parkingSpots.map((spot) =>
            spot.state === "target" ? { ...spot, state: "empty" } : spot,
          );
          map.parkingRows = map.parkingRows.map((row) => ({
            ...row,
            spots: row.spots.map((spot) =>
              spot.state === "target" ? { ...spot, state: "empty" } : spot,
            ),
          }));
        }

        if (selection.kind === "spawn") {
          map.spawn = { ...map.spawn, ...patch };
        } else if (selection.kind === "spot") {
          map.parkingSpots = map.parkingSpots.map((spot) => {
            return spot.id === selection.id ? { ...spot, ...patch } : spot;
          });
        } else if (selection.kind === "row") {
          map.parkingRows = map.parkingRows.map((row) =>
            row.id === selection.id ? { ...row, ...patch } : row,
          );
        } else if (selection.kind === "rowSpot") {
          map.parkingRows = map.parkingRows.map((row) => {
            if (row.id !== selection.rowId) return row;
            const currentSpot = row.spots.find((spot) => spot.id === selection.id);
            if (!currentSpot) return row;
            const currentWorld = rowSpotWorldPosition(row, currentSpot);
            const nextX = typeof patch.x === "number" ? patch.x : currentWorld.x;
            const nextZ = typeof patch.z === "number" ? patch.z : currentWorld.z;
            const local = worldToRowLocal(row, nextX, nextZ);
            return {
              ...row,
              spots: row.spots.map((spot) =>
                spot.id === selection.id
                  ? {
                      ...spot,
                      ...(requestedState ? { state: requestedState } : {}),
                      ...(typeof patch.x === "number" || typeof patch.z === "number"
                        ? {
                            offsetX: snap(local.offsetX),
                            offsetZ: snap(local.offsetZ),
                          }
                        : {}),
                    }
                  : spot,
              ),
            };
          });
        } else if (selection.kind === "wall") {
          map.walls = map.walls.map((wall) =>
            wall.id === selection.id ? { ...wall, ...patch } : wall,
          );
        } else if (selection.kind === "road") {
          map.roads = map.roads.map((road) =>
            road.id === selection.id ? { ...road, ...patch } : road,
          );
        } else if (selection.kind === "facility") {
          map.facilities = map.facilities.map((facility) =>
            facility.id === selection.id ? { ...facility, ...patch } : facility,
          );
        } else {
          map.obstacles = map.obstacles.map((obstacle) =>
            obstacle.id === selection.id ? { ...obstacle, ...patch } : obstacle,
          );
        }
        return map;
      });
    },
    [commitMap, selection],
  );

  const removeSelection = useCallback(() => {
    const removable = selectedItems.filter((item) => item.kind !== "spawn");
    if (removable.length === 0) return;
    commitMap((map) => {
      for (const item of removable) {
        if (item.kind === "spot") {
          map.parkingSpots = map.parkingSpots.filter(
            (spot) => spot.id !== item.id,
          );
        } else if (item.kind === "row") {
          map.parkingRows = map.parkingRows.filter((row) => row.id !== item.id);
        } else if (item.kind === "rowSpot") {
          map.parkingRows = map.parkingRows
            .map((row) =>
              row.id === item.rowId
                ? {
                    ...row,
                    spots: row.spots.filter((spot) => spot.id !== item.id),
                  }
                : row,
            )
            .filter((row) => row.spots.length > 0);
        } else if (item.kind === "wall") {
          map.walls = map.walls.filter((wall) => wall.id !== item.id);
        } else if (item.kind === "road") {
          map.roads = map.roads.filter((road) => road.id !== item.id);
        } else if (item.kind === "facility") {
          map.facilities = map.facilities.filter(
            (facility) => facility.id !== item.id,
          );
        } else if (item.kind === "obstacle") {
          map.obstacles = map.obstacles.filter(
            (obstacle) => obstacle.id !== item.id,
          );
        }
      }
      return map;
    });
    setSelection(null);
  }, [commitMap, selectedItems, setSelection]);

  const duplicateSelection = useCallback(() => {
    const duplicatable = selectedItems.filter((item) => item.kind !== "spawn");
    if (duplicatable.length === 0) return;
    const nextSelections: CustomSelection[] = [];
    commitMap((map) => {
      for (const item of duplicatable) {
        if (item.kind === "spot") {
          const source = map.parkingSpots.find((spot) => spot.id === item.id);
          if (source) {
            const copy = {
              ...source,
              id: makeEntityId("spot"),
              x: source.x + GRID_SIZE,
              z: source.z + GRID_SIZE,
              state:
                source.state === "target" ? ("empty" as const) : source.state,
            };
            map.parkingSpots.push(copy);
            nextSelections.push({ kind: "spot", id: copy.id });
          }
        } else if (item.kind === "row") {
          const source = map.parkingRows.find((row) => row.id === item.id);
          if (source) {
            const copy = {
              ...structuredClone(source),
              id: makeEntityId("row"),
              x: source.x + GRID_SIZE,
              z: source.z + GRID_SIZE,
              spots: source.spots.map((spot) => ({
                ...spot,
                id: makeEntityId("row-spot"),
                state:
                  spot.state === "target" ? ("empty" as const) : spot.state,
              })),
            };
            map.parkingRows.push(copy);
            nextSelections.push({ kind: "row", id: copy.id });
          }
        } else if (item.kind === "rowSpot") {
          const row = map.parkingRows.find((entry) => entry.id === item.rowId);
          const source = row?.spots.find((spot) => spot.id === item.id);
          if (row && source) {
            const copy = {
              ...source,
              id: makeEntityId("row-spot"),
              offsetX: source.offsetX + GRID_SIZE,
              offsetZ: source.offsetZ + GRID_SIZE,
              state:
                source.state === "target" ? ("empty" as const) : source.state,
            };
            row.spots.push(copy);
            nextSelections.push({
              kind: "rowSpot",
              rowId: row.id,
              id: copy.id,
            });
          }
        } else if (item.kind === "wall") {
          const source = map.walls.find((wall) => wall.id === item.id);
          if (source) {
            const copy = {
              ...source,
              id: makeEntityId("wall"),
              x: source.x + GRID_SIZE,
              z: source.z + GRID_SIZE,
            };
            map.walls.push(copy);
            nextSelections.push({ kind: "wall", id: copy.id });
          }
        } else if (item.kind === "obstacle") {
          const source = map.obstacles.find(
            (obstacle) => obstacle.id === item.id,
          );
          if (source) {
            const copy = {
              ...source,
              id: makeEntityId("obstacle"),
              x: source.x + GRID_SIZE,
              z: source.z + GRID_SIZE,
            };
            map.obstacles.push(copy);
            nextSelections.push({ kind: "obstacle", id: copy.id });
          }
        } else if (item.kind === "road") {
          const source = map.roads.find((road) => road.id === item.id);
          if (source) {
            const copy = {
              ...structuredClone(source), id: makeEntityId("road"),
              x: source.x + GRID_SIZE, z: source.z + GRID_SIZE,
            };
            map.roads.push(copy);
            nextSelections.push({ kind: "road", id: copy.id });
          }
        } else if (item.kind === "facility") {
          const source = map.facilities.find((facility) => facility.id === item.id);
          if (source) {
            const copy = {
              ...source,
              id: makeEntityId("facility"),
              x: source.x + GRID_SIZE,
              z: source.z + GRID_SIZE,
            };
            map.facilities.push(copy);
            nextSelections.push({ kind: "facility", id: copy.id });
          }
        }
      }
      return map;
    });
    setSelectedItems(nextSelections);
  }, [commitMap, selectedItems]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea, select")) return;
      const modifier = event.metaKey || event.ctrlKey;
      if (modifier && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }
      } else if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        removeSelection();
      } else if (
        event.key.toLowerCase() === "r" &&
        selection &&
        selectedItems.length === 1
      ) {
        event.preventDefault();
        const current = selectionPosition(activeMap, selection);
        if (current && selection.kind !== "rowSpot") {
          const direction = "kind" in current && current.kind === "lixiangbaimo" ? -1 : 1;
          updateSelection({ rotationY: current.rotationY + direction * Math.PI / 2 });
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeMap,
    redo,
    removeSelection,
    selectedItems.length,
    selection,
    undo,
    updateSelection,
  ]);

  const startEntityDrag = useCallback(
    (event: React.PointerEvent<SVGElement>, nextSelection: CustomSelection) => {
      if (event.button !== 0) return;
      event.stopPropagation();
      const entity = selectionPosition(activeMap, nextSelection);
      if (!entity) return;

      let dragSelections: CustomSelection[];
      if (event.shiftKey) {
        const compatible = selectionLayerCompatible(selectedItems, nextSelection);
        if (selectionContains(compatible, nextSelection)) {
          setSelectedItems(
            compatible.filter(
              (item) => selectionKey(item) !== selectionKey(nextSelection),
            ),
          );
          dragRef.current = null;
          return;
        }
        dragSelections = [...compatible, nextSelection];
      } else if (selectionContains(selectedItems, nextSelection)) {
        dragSelections = selectedItems;
      } else {
        dragSelections = [nextSelection];
      }

      const point = screenToWorld(event.clientX, event.clientY);
      dragRef.current = {
        selections: dragSelections,
        anchor: nextSelection,
        offsetX: entity.x - point.x,
        offsetZ: entity.z - point.z,
        anchorInitialX: entity.x,
        anchorInitialZ: entity.z,
        initialMap: structuredClone(activeMap),
        historyPushed: false,
      };
      setSnapGuide(null);
      setSelectedItems(dragSelections);
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [activeMap, screenToWorld, selectedItems],
  );

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (roadEditor.pointerMove(event)) return;
    const drag = dragRef.current;
    if (!drag) return;
    const point = screenToWorld(event.clientX, event.clientY);
    const gridAnchorX = snap(point.x + drag.offsetX);
    const gridAnchorZ = snap(point.z + drag.offsetZ);
    const proposedDeltaX = gridAnchorX - drag.anchorInitialX;
    const proposedDeltaZ = gridAnchorZ - drag.anchorInitialZ;
    const smartSnap = snapParkingSelections(
      drag.initialMap,
      drag.selections,
      proposedDeltaX,
      proposedDeltaZ,
    );
    const deltaX = smartSnap?.deltaX ?? proposedDeltaX;
    const deltaZ = smartSnap?.deltaZ ?? proposedDeltaZ;
    setSnapGuide(smartSnap?.guide ?? null);

    if (!drag.historyPushed) {
      historyRef.current = [
        ...historyRef.current.slice(-39),
        structuredClone(drag.initialMap),
      ];
      futureRef.current = [];
      drag.historyPushed = true;
    }

    const movedMap = applySelectionDelta(
      drag.initialMap,
      drag.selections,
      deltaX,
      deltaZ,
    );
    setMaps((current) =>
      current.map((map) => (map.id === movedMap.id ? movedMap : map)),
    );
  };

  const addPaletteItem = useCallback(
    (kind: PaletteKind, x = 0, z = 0) => {
      const px = snap(x);
      const pz = snap(z);
      commitMap((map) => {
        if (kind === "spawn") {
          map.spawn = { x: px, z: pz, rotationY: 0 };
          setSelection({ kind: "spawn" });
        } else if (kind === "spot") {
          const spot = {
            id: makeEntityId("spot"),
            x: px,
            z: pz,
            rotationY: 0,
            state: "occupied" as const,
          };
          map.parkingSpots.push(spot);
          setSelection({ kind: "spot", id: spot.id });
        } else if (kind === "row") {
          const row = createParkingRow(3, px, pz);
          map.parkingRows.push(row);
          setSelection({ kind: "row", id: row.id });
        } else if (kind === "wall") {
          const wall = {
            id: makeEntityId("wall"),
            x: px,
            z: pz,
            length: 5,
            rotationY: 0,
          };
          map.walls.push(wall);
          setSelection({ kind: "wall", id: wall.id });
        } else if (kind === "road") {
          const road = createRoad(px, pz);
          map.roads.push(road);
          setSelection({ kind: "road", id: road.id });
        } else if (kind === "entrance" || kind === "fence" || kind === "carport" || kind === "barrier") {
          const facility = createFacility(kind, px, pz);
          map.facilities.push(facility);
          setSelection({ kind: "facility", id: facility.id });
        } else {
          const obstacle = {
            id: makeEntityId("obstacle"),
            kind: kind as PropObstacleKind,
            x: px,
            z: pz,
            rotationY: 0,
          };
          map.obstacles.push(obstacle);
          setSelection({ kind: "obstacle", id: obstacle.id });
        }
        return map;
      });
    },
    [commitMap, setSelection],
  );

  const zoom = (factor: number) => {
    setViewBox((current) => {
      const nextWidth = clamp(current.width * factor, 12, 40);
      const nextHeight = (nextWidth / DEFAULT_VIEWBOX.width) * DEFAULT_VIEWBOX.height;
      const centerX = current.x + current.width / 2;
      const centerY = current.y + current.height / 2;
      return {
        x: centerX - nextWidth / 2,
        y: centerY - nextHeight / 2,
        width: nextWidth,
        height: nextHeight,
      };
    });
  };

  const createMap = () => {
    const map = createCustomMap(`停车场 ${maps.length + 1}`);
    setMaps((current) => [...current, map]);
    setActiveMapId(map.id);
    setSelection(null);
    historyRef.current = [];
    futureRef.current = [];
  };

  const duplicateMap = () => {
    const map = cloneCustomMap(activeMap);
    setMaps((current) => [...current, map]);
    setActiveMapId(map.id);
    setSelection(null);
  };

  const deleteMap = () => {
    if (maps.length === 1) {
      const replacement = createCustomMap();
      setMaps([replacement]);
      setActiveMapId(replacement.id);
    } else {
      const next = maps.filter((map) => map.id !== activeMap.id);
      setMaps(next);
      setActiveMapId(next[0].id);
    }
    setSelection(null);
  };

  const selectedGroupPivot = useMemo(
    () =>
      selectedItems.length > 1
        ? selectionPivot(activeMap, selectedItems)
        : null,
    [activeMap, selectedItems],
  );

  const rotateSelectedGroup = useCallback(
    (angle: number) => {
      if (selectedItems.length < 2) return;
      commitMap((map) => rotateSelectionGroup(map, selectedItems, angle));
    },
    [commitMap, selectedItems],
  );

  const startPlay = () => {
    if (roadEditor.isDrawing) return;
    const errors = validateCustomMap(activeMap);
    setValidationErrors(errors);
    if (errors.length === 0) {
      saveCustomMaps(maps);
      onPlay(activeMap);
    }
  };

  const selectedEntity = selection ? selectionPosition(activeMap, selection) : null;
  const selectedRotationSign = selectedEntity && "kind" in selectedEntity && selectedEntity.kind === "lixiangbaimo" ? -1 : 1;
  const spotSelection =
    selection?.kind === "spot"
      ? activeMap.parkingSpots.find((spot) => spot.id === selection.id)
      : null;
  const rowSelection =
    selection?.kind === "row"
      ? activeMap.parkingRows.find((row) => row.id === selection.id)
      : null;
  const selectedRowForSpot =
    selection?.kind === "rowSpot"
      ? activeMap.parkingRows.find((row) => row.id === selection.rowId)
      : null;
  const rowSpotSelection =
    selection?.kind === "rowSpot"
      ? selectedRowForSpot?.spots.find((spot) => spot.id === selection.id)
      : null;
  const selectedParkingSpotState =
    spotSelection?.state ?? rowSpotSelection?.state ?? null;
  const wallSelection =
    selection?.kind === "wall"
      ? activeMap.walls.find((wall) => wall.id === selection.id)
      : null;
  const facilitySelection =
    selection?.kind === "facility"
      ? activeMap.facilities.find((facility) => facility.id === selection.id)
      : null;
  const roadSelection = selection?.kind === "road"
    ? activeMap.roads.find((road) => road.id === selection.id)
    : null;
  const roadErrors = useMemo(() => roadSelection ? validateRoadShape(roadSelection) : [], [roadSelection]);

  return (
    <main className="level-editor-shell">
      <header className="level-editor-header">
        <div className="level-editor-brand">
          <button
            className="level-editor-icon-button"
            onClick={onBack}
            title={backLabel}
            aria-label={backLabel}
          >
            <FaArrowLeft />
          </button>
          <img src="./image/diyutingchechanglogo.png" alt="" />
          <div>
            <strong>停车场编辑器</strong>
            <span>{saveState}</span>
          </div>
        </div>
        <div className="level-editor-header-actions">
          <div className="level-editor-mobile-map-controls">
            <select
              aria-label="选择地图"
              value={activeMap.id}
              onChange={(event) => {
                setActiveMapId(event.target.value);
                setSelection(null);
                historyRef.current = [];
                futureRef.current = [];
              }}
            >
              {maps.map((map) => (
                <option key={map.id} value={map.id}>
                  {map.name}
                </option>
              ))}
            </select>
            <button onClick={createMap} title="新建地图" aria-label="新建地图">
              <FaPlus />
            </button>
          </div>
          <button
            className="level-editor-icon-button"
            onClick={undo}
            disabled={historyRef.current.length === 0}
            title="撤销"
          >
            <FaRotateLeft />
          </button>
          <button
            className="level-editor-icon-button"
            onClick={redo}
            disabled={futureRef.current.length === 0}
            title="重做"
          >
            <FaRotateRight />
          </button>
          <button
            className="level-editor-secondary-button"
            onClick={() => {
              saveCustomMaps(maps);
              setSaveState("已保存");
            }}
          >
            <FaFloppyDisk /> 保存
          </button>
          <button className="level-editor-play-button" onClick={startPlay} disabled={roadEditor.isDrawing}>
            <FaPlay /> 开始试玩
          </button>
        </div>
      </header>

      <section className="level-editor-workspace">
        <aside className="level-editor-palette-panel">
          <div className="level-editor-panel-title">
            <span>组件</span>
            <small>{PALETTE.length}</small>
          </div>
          <div className="level-editor-palette-grid">
            {PALETTE.map((item) => (
              <button
                key={item.kind}
                className={`level-editor-palette-item${item.kind === "road" && roadEditor.isDrawing ? " active" : ""}`}
                aria-pressed={item.kind === "road" ? roadEditor.isDrawing : undefined}
                draggable
                onDragStart={(event) =>
                  event.dataTransfer.setData("application/x-parking-component", item.kind)
                }
                onClick={() => {
                  if (item.kind === "road") roadEditor.beginDrawing();
                  else {
                    roadEditor.cancelDrawing();
                    addPaletteItem(item.kind);
                  }
                }}
              >
                <span>{item.icon}</span>
                {item.label}
              </button>
            ))}
          </div>

          <p className="level-editor-road-help">
            曲线道路：在画布连续落点，完成后拖动控制柄调弯。将出口两侧路沿与墙体或栅栏接合，围住停车区，即可只从道路进入。
          </p>

          <div className="level-editor-map-heading">
            <span>我的地图</span>
            <button onClick={createMap} title="新建地图">
              <FaPlus />
            </button>
          </div>
          <div className="level-editor-map-list">
            {maps.map((map) => (
              <button
                key={map.id}
                className={map.id === activeMap.id ? "active" : ""}
                onClick={() => {
                  setActiveMapId(map.id);
                  setSelection(null);
                  historyRef.current = [];
                  futureRef.current = [];
                }}
              >
                <span>{map.name}</span>
                <small>{flattenCustomParkingSpots(map).length} 个车位</small>
              </button>
            ))}
          </div>
          <div className="level-editor-map-actions">
            <button onClick={duplicateMap} title="复制地图">
              <FaCopy /> 复制
            </button>
            <button onClick={deleteMap} title="删除地图">
              <FaTrashCan /> 删除
            </button>
          </div>
        </aside>

        <section className={`level-editor-canvas-panel${roadEditor.isDrawing ? " is-drawing-road" : ""}`}>
          <div className={`level-editor-canvas-toolbar${roadEditor.isDrawing ? " has-road-drawing" : ""}`}>
            {roadEditor.isDrawing ? (
              <div className="level-editor-road-drawing" role="status">
                <div><FaBezierCurve /><strong>绘制道路</strong><span>{roadEditor.points.length}/32 节点</span></div>
                <p>{roadEditor.points.length >= 32 ? "已达节点上限，请完成绘制。" : "在画布连续点击落点，双击或 Enter 完成；Esc 取消。"}</p>
                <div className="level-editor-road-drawing-actions">
                  <button onClick={roadEditor.removeDrawingPoint} disabled={roadEditor.points.length === 0}>撤回</button>
                  <button onClick={roadEditor.cancelDrawing}>取消</button>
                  <button className="primary" onClick={roadEditor.finishDrawing} disabled={roadEditor.points.length < 2}>完成绘制 <kbd>Enter</kbd></button>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <strong>{activeMap.name}</strong>
                  <span>
                    {CUSTOM_MAP_BOUNDS.width}m × {CUSTOM_MAP_BOUNDS.depth}m
                  </span>
                </div>
                <div className="level-editor-zoom-controls">
                  <button onClick={() => zoom(0.85)} title="放大">
                    <FaMagnifyingGlassPlus />
                  </button>
                  <button onClick={() => zoom(1.18)} title="缩小">
                    <FaMagnifyingGlassMinus />
                  </button>
                  <button onClick={() => setViewBox(DEFAULT_VIEWBOX)} title="适合画布">
                    <FaExpand />
                  </button>
                </div>
              </>
            )}
          </div>

          <div
            className="level-editor-canvas-wrap"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const kind = event.dataTransfer.getData(
                "application/x-parking-component",
              ) as PaletteKind;
              if (!kind) return;
              roadEditor.cancelInteraction();
              const point = screenToWorld(event.clientX, event.clientY);
              addPaletteItem(kind, point.x, point.z);
            }}
          >
            <svg
              ref={svgRef}
              className={`level-editor-canvas${roadEditor.isDrawing ? " is-drawing-road" : ""}`}
              viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
              preserveAspectRatio="xMidYMid meet"
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                if (roadEditor.isDrawing) {
                  roadEditor.addPoint(screenToWorld(event.clientX, event.clientY));
                  return;
                }
                if (!event.shiftKey) setSelection(null);
              }}
              onDoubleClick={() => {
                if (roadEditor.isDrawing) roadEditor.finishDrawing();
              }}
              onPointerMove={handlePointerMove}
              onPointerUp={() => {
                roadEditor.endDrag();
                dragRef.current = null;
                setSnapGuide(null);
              }}
              onPointerCancel={() => {
                roadEditor.endDrag(true);
                dragRef.current = null;
                setSnapGuide(null);
              }}
              onWheel={(event) => {
                event.preventDefault();
                zoom(event.deltaY > 0 ? 1.08 : 0.92);
              }}
            >
              <defs>
                <pattern id="editor-minor-grid" width="0.5" height="0.5" patternUnits="userSpaceOnUse">
                  <path d="M .5 0 L 0 0 0 .5" fill="none" stroke="#30353c" strokeWidth="0.025" />
                </pattern>
                <pattern id="editor-major-grid" width="2" height="2" patternUnits="userSpaceOnUse">
                  <rect width="2" height="2" fill="url(#editor-minor-grid)" />
                  <path d="M 2 0 L 0 0 0 2" fill="none" stroke="#464d55" strokeWidth="0.04" />
                </pattern>
                <filter id="editor-shadow" x="-40%" y="-40%" width="180%" height="180%">
                  <feDropShadow dx="0" dy=".18" stdDeviation=".12" floodColor="#000" floodOpacity=".45" />
                </filter>
              </defs>
              <rect
                x={-CUSTOM_MAP_BOUNDS.width / 2}
                y={-CUSTOM_MAP_BOUNDS.depth / 2}
                width={CUSTOM_MAP_BOUNDS.width}
                height={CUSTOM_MAP_BOUNDS.depth}
                fill="#202429"
                stroke="#68717b"
                strokeWidth="0.08"
              />
              <rect
                x={-CUSTOM_MAP_BOUNDS.width / 2}
                y={-CUSTOM_MAP_BOUNDS.depth / 2}
                width={CUSTOM_MAP_BOUNDS.width}
                height={CUSTOM_MAP_BOUNDS.depth}
                fill="url(#editor-major-grid)"
              />

              {activeMap.roads.map((storedRoad) => {
                const road = roadEditor.preview?.id === storedRoad.id ? roadEditor.preview : storedRoad;
                const item: CustomSelection = { kind: "road", id: road.id };
                return (
                  <g key={road.id} className="level-editor-svg-entity" role="button" aria-label="曲线道路"
                    transform={`translate(${road.x} ${road.z}) rotate(${degrees(road.rotationY)})`}
                    onPointerDown={(event) => startEntityDrag(event, item)}>
                    <title>曲线道路：拖动整体移动，选中后拖动节点或控制柄</title>
                    <RoadSprite road={road} selected={isSelected(item)} />
                  </g>
                );
              })}

              {snapGuide && (
                <g pointerEvents="none">
                  <line
                    x1={snapGuide.fromX}
                    y1={snapGuide.fromZ}
                    x2={snapGuide.toX}
                    y2={snapGuide.toZ}
                    stroke="#5ee7ff"
                    strokeWidth=".08"
                    strokeDasharray=".22 .14"
                  />
                  <circle cx={snapGuide.fromX} cy={snapGuide.fromZ} r=".13" fill="#5ee7ff" />
                  <circle cx={snapGuide.toX} cy={snapGuide.toZ} r=".13" fill="#5ee7ff" />
                  <g
                    transform={`translate(${(snapGuide.fromX + snapGuide.toX) / 2} ${(snapGuide.fromZ + snapGuide.toZ) / 2})`}
                  >
                    <rect x="-.55" y="-.25" width="1.1" height=".5" rx=".1" fill="#10333a" stroke="#5ee7ff" strokeWidth=".05" />
                    <text x="0" y=".12" textAnchor="middle" fontSize=".28" fontWeight="700" fill="#dffbff">对齐</text>
                  </g>
                </g>
              )}

              {selectedGroupPivot && (
                <g
                  pointerEvents="none"
                  transform={`translate(${selectedGroupPivot.x} ${selectedGroupPivot.z})`}
                >
                  <circle r=".32" fill="#111315" stroke="#ff9f43" strokeWidth=".08" />
                  <line x1="-.5" y1="0" x2=".5" y2="0" stroke="#ff9f43" strokeWidth=".07" />
                  <line x1="0" y1="-.5" x2="0" y2=".5" stroke="#ff9f43" strokeWidth=".07" />
                  <circle r=".08" fill="#ff9f43" />
                </g>
              )}

              {/* 设施先绘制，棚下车位仍能优先点选；车棚可从外伸屋檐选择。 */}
              {activeMap.facilities.map((facility) => {
                const itemSelection: CustomSelection = {
                  kind: "facility",
                  id: facility.id,
                };
                const selected = isSelected(itemSelection);
                const primary = sameSelection(selection, itemSelection);
                const bounds = facilityEditorBounds({ ...facility, x: 0, z: 0, rotationY: 0 });
                return (
                  <g
                    key={facility.id}
                    className="level-editor-svg-entity"
                    transform={`translate(${facility.x} ${facility.z}) rotate(${degrees(facility.rotationY)})`}
                    onPointerDown={(event) => startEntityDrag(event, itemSelection)}
                  >
                    <title>{FACILITY_LABELS[facility.kind]}</title>
                    <rect
                      x={bounds.minX - 0.1}
                      y={bounds.minZ - 0.1}
                      width={bounds.maxX - bounds.minX + 0.2}
                      height={bounds.maxZ - bounds.minZ + 0.2}
                      rx=".08"
                      pointerEvents="all"
                      fill={selected ? "rgba(94,231,255,.045)" : "transparent"}
                      stroke={selected ? (primary ? "#ff9f43" : "#5ee7ff") : "none"}
                      strokeWidth=".09"
                    />
                    <FacilitySprite facility={facility} />
                  </g>
                );
              })}

              {activeMap.parkingSpots.map((spot, index) => {
                const itemSelection: CustomSelection = {
                  kind: "spot",
                  id: spot.id,
                };
                const selected = isSelected(itemSelection);
                const primary = sameSelection(selection, itemSelection);
                const spotWidth = spot.spotWidth ?? DEFAULT_CUSTOM_SPOT_WIDTH;
                const spotDepth = spot.spotDepth ?? DEFAULT_CUSTOM_SPOT_DEPTH;
                return (
                  <g
                    key={spot.id}
                    className="level-editor-svg-entity"
                    transform={`translate(${spot.x} ${spot.z}) rotate(${degrees(spot.rotationY)})`}
                    onPointerDown={(event) =>
                      startEntityDrag(event, itemSelection)
                    }
                  >
                    <rect
                      x={-spotWidth / 2}
                      y={-spotDepth / 2}
                      width={spotWidth}
                      height={spotDepth}
                      fill={spot.state === "target" ? "rgba(48, 170, 101, .24)" : "rgba(255,255,255,.025)"}
                      stroke={primary ? "#ff9f43" : selected ? "#5ee7ff" : spot.state === "target" ? "#4bd486" : "#d7dce0"}
                      strokeWidth={selected ? ".12" : ".07"}
                    />
                    {spot.state === "occupied" && (
                      <ParkingCarSprite src={EDITOR_WHITE_CAR_ASSET} />
                    )}
                    {spot.state === "target" && (
                      <>
                        <rect x="-.54" y="-.58" width="1.08" height="1.16" rx=".08" fill="#3b9f68" />
                        <text x="0" y=".26" textAnchor="middle" fontSize=".78" fontWeight="800" fill="#fff">P</text>
                      </>
                    )}
                    {spot.state === "empty" && (
                      <text x="0" y=".18" textAnchor="middle" fontSize=".5" fill="#89929b">空</text>
                    )}
                    <text x="0" y={spotDepth / 2 - 0.22} textAnchor="middle" fontSize=".32" fill="#d9dde0">{index + 1}</text>
                  </g>
                );
              })}

              {activeMap.parkingRows.map((row) => {
                const rowItemSelection: CustomSelection = {
                  kind: "row",
                  id: row.id,
                };
                const rowSelected = isSelected(rowItemSelection);
                const rowPrimary = sameSelection(selection, rowItemSelection);
                const rowSpotEditActive = selectedItems.some(
                  (item) => item.kind === "rowSpot" && item.rowId === row.id,
                );
                const rowSpotWidth = row.spotWidth ?? DEFAULT_CUSTOM_SPOT_WIDTH;
                const rowSpotDepth = row.spotDepth ?? DEFAULT_CUSTOM_SPOT_DEPTH;
                const minX = Math.min(...row.spots.map((spot) => spot.offsetX)) - rowSpotWidth / 2 - 0.15;
                const maxX = Math.max(...row.spots.map((spot) => spot.offsetX)) + rowSpotWidth / 2 + 0.15;
                const minZ = Math.min(...row.spots.map((spot) => spot.offsetZ)) - rowSpotDepth / 2 - 0.15;
                const maxZ = Math.max(...row.spots.map((spot) => spot.offsetZ)) + rowSpotDepth / 2 + 0.15;
                return (
                  <g
                    key={row.id}
                    transform={`translate(${row.x} ${row.z}) rotate(${degrees(row.rotationY)})`}
                  >
                    <rect
                      className="level-editor-svg-entity"
                      x={minX}
                      y={minZ}
                      width={maxX - minX}
                      height={maxZ - minZ}
                      rx=".12"
                      fill="transparent"
                      stroke={rowPrimary ? "#ff9f43" : rowSelected ? "#5ee7ff" : "transparent"}
                      strokeWidth=".12"
                      strokeDasharray=".28 .18"
                      onPointerDown={(event) =>
                        startEntityDrag(event, rowItemSelection)
                      }
                    />
                    {row.spots.map((spot) => {
                      const childSelection: CustomSelection = {
                        kind: "rowSpot",
                        rowId: row.id,
                        id: spot.id,
                      };
                      const childSelected = isSelected(childSelection);
                      const childPrimary = sameSelection(selection, childSelection);
                      const spotNumber =
                        allParkingSpots.findIndex((item) => item.id === spot.id) + 1;
                      return (
                        <g
                          key={spot.id}
                          className="level-editor-svg-entity"
                          transform={`translate(${spot.offsetX} ${spot.offsetZ}) rotate(${degrees(spot.rotationOffset ?? 0)})`}
                          onPointerDown={(event) =>
                            startEntityDrag(
                              event,
                              rowSpotEditActive
                                ? childSelection
                                : rowItemSelection,
                            )
                          }
                          onDoubleClick={(event) => {
                            event.stopPropagation();
                            dragRef.current = null;
                            setSelection(childSelection);
                          }}
                        >
                          <rect
                            x={-rowSpotWidth / 2}
                            y={-rowSpotDepth / 2}
                            width={rowSpotWidth}
                            height={rowSpotDepth}
                            fill={
                              spot.state === "target"
                                ? "rgba(48, 170, 101, .24)"
                                : "rgba(255,255,255,.025)"
                            }
                            stroke={
                              childPrimary || rowPrimary
                                ? "#ff9f43"
                                : childSelected || rowSelected
                                  ? "#5ee7ff"
                                : spot.state === "target"
                                  ? "#4bd486"
                                  : "#d7dce0"
                            }
                            strokeWidth={childSelected ? ".14" : ".07"}
                          />
                          {spot.state === "occupied" && (
                            <ParkingCarSprite src={EDITOR_WHITE_CAR_ASSET} />
                          )}
                          {spot.state === "target" && (
                            <>
                              <rect x="-.54" y="-.58" width="1.08" height="1.16" rx=".08" fill="#3b9f68" />
                              <text x="0" y=".26" textAnchor="middle" fontSize=".78" fontWeight="800" fill="#fff">P</text>
                            </>
                          )}
                          {spot.state === "empty" && (
                            <text x="0" y=".18" textAnchor="middle" fontSize=".5" fill="#89929b">空</text>
                          )}
                          <text x="0" y={rowSpotDepth / 2 - 0.22} textAnchor="middle" fontSize=".32" fill="#d9dde0">{spotNumber}</text>
                        </g>
                      );
                    })}
                  </g>
                );
              })}

              {activeMap.walls.map((wall) => {
                const itemSelection: CustomSelection = {
                  kind: "wall",
                  id: wall.id,
                };
                const selected = isSelected(itemSelection);
                const primary = sameSelection(selection, itemSelection);
                return (
                  <g
                    key={wall.id}
                    className="level-editor-svg-entity"
                    transform={`translate(${wall.x} ${wall.z}) rotate(${degrees(wall.rotationY)})`}
                    onPointerDown={(event) =>
                      startEntityDrag(event, itemSelection)
                    }
                  >
                    <rect
                      x={-wall.length / 2}
                      y="-.24"
                      width={wall.length}
                      height=".48"
                      fill={primary ? "#ff9f43" : selected ? "#5ee7ff" : "#d8dadd"}
                      stroke="#ffffff"
                      strokeWidth=".05"
                    />
                    {selected && (
                      <>
                        <circle cx={-wall.length / 2} cy="0" r=".18" fill="#fff" />
                        <circle cx={wall.length / 2} cy="0" r=".18" fill="#fff" />
                      </>
                    )}
                  </g>
                );
              })}

              {activeMap.obstacles.map((obstacle) => {
                const itemSelection: CustomSelection = {
                  kind: "obstacle",
                  id: obstacle.id,
                };
                const selected = isSelected(itemSelection);
                const primary = sameSelection(selection, itemSelection);
                const asset = OBSTACLE_EDITOR_ASSETS[obstacle.kind];
                const hitWidth = Math.max(0.7, asset.width);
                const hitDepth = Math.max(0.7, asset.depth);
                const isParkedCar = obstacle.kind === "lixiangbaimo";
                const angle = degrees(isParkedCar ? -obstacle.rotationY : obstacle.rotationY);
                return (
                  <g
                    key={obstacle.id}
                    className="level-editor-svg-entity"
                    role="button"
                    aria-label={`${PALETTE.find((item) => item.kind === obstacle.kind)?.label ?? "障碍物"}（地图组件）`}
                    tabIndex={0}
                    transform={`translate(${obstacle.x} ${obstacle.z}) rotate(${angle})`}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelection(itemSelection);
                      }
                    }}
                    onPointerDown={(event) =>
                      startEntityDrag(event, itemSelection)
                    }
                  >
                    {/* 小图例仍保留足够的点击范围；透明底板接收点选和拖动。 */}
                    <rect x={-hitWidth / 2} y={-hitDepth / 2}
                      width={hitWidth} height={hitDepth}
                      fill="transparent" pointerEvents="all" />
                    {selected && (
                      <rect
                        x={-asset.width / 2 - 0.12}
                        y={-asset.depth / 2 - 0.12}
                        width={asset.width + 0.24}
                        height={asset.depth + 0.24}
                        rx=".16"
                        fill="none"
                        stroke={primary ? "#ff9f43" : "#5ee7ff"}
                        strokeWidth=".1"
                      />
                    )}
                    {obstacle.kind === "xuegaotong" ? (
                      <TrafficConeTopSprite width={asset.width} depth={asset.depth} />
                    ) : isParkedCar ? (
                      <image href={asset.src} x={-asset.depth / 2} y={-asset.width / 2}
                        width={asset.depth} height={asset.width} transform="rotate(90)"
                        filter="url(#editor-shadow)" pointerEvents="none" />
                    ) : (
                      <image
                        href={asset.src}
                        x={-asset.width / 2}
                        y={-asset.depth / 2}
                        width={asset.width}
                        height={asset.depth}
                        preserveAspectRatio="xMidYMid meet"
                        filter="url(#editor-shadow)"
                        pointerEvents="none"
                      />
                    )}
                  </g>
                );
              })}

              <g
                className="level-editor-svg-entity"
                transform={`translate(${activeMap.spawn.x} ${activeMap.spawn.z}) rotate(${degrees(activeMap.spawn.rotationY)})`}
                onPointerDown={(event) =>
                  startEntityDrag(event, { kind: "spawn" })
                }
              >
                <rect x="-1.3" y="-.66" width="2.6" height="1.32"
                  fill="transparent" pointerEvents="all" />
                {isSelected({ kind: "spawn" }) && (
                  <rect x="-1.55" y="-.82" width="3.1" height="1.64" rx=".38" fill="none" stroke={selection?.kind === "spawn" ? "#ff9f43" : "#5ee7ff"} strokeWidth=".11" />
                )}
                <ParkingCarSprite rotateToLane />
                <path d="M 1.65 0 L 1.25 -.34 L 1.25 .34 Z" fill="#ff9f43" />
                <text x="0" y=".13" textAnchor="middle" fontSize=".36" fontWeight="700" fill="#fff">起点</text>
              </g>

              {roadSelection && selectedItems.length === 1 && !roadEditor.isDrawing && (
                <RoadControls
                  road={roadEditor.preview?.id === roadSelection.id ? roadEditor.preview : roadSelection}
                  activeIndex={roadEditor.activeNode?.roadId === roadSelection.id ? roadEditor.activeNode.index : undefined}
                  onDrag={roadEditor.startNodeDrag}
                />
              )}

              {roadEditor.isDrawing && (
                <g>
                  <g pointerEvents="none" opacity=".8">
                    <RoadSprite road={{
                      nodes: roadEditor.draftNodes,
                      width: DEFAULT_ROAD_WIDTH,
                      curbWidth: DEFAULT_CURB_WIDTH,
                      curbHeight: DEFAULT_CURB_HEIGHT,
                    }} />
                    {roadEditor.points.map((point, index) => (
                      <circle key={index} cx={point.x} cy={point.z} r=".12" fill="#ff9f43" stroke="#fff" strokeWidth=".035" />
                    ))}
                  </g>
                  <rect x={viewBox.x} y={viewBox.y} width={viewBox.width} height={viewBox.height} fill="transparent" pointerEvents="all" />
                </g>
              )}
            </svg>
          </div>

          <footer className="level-editor-canvas-status">
            <span><i className="target" /> 目标车位 {allParkingSpots.filter((spot) => spot.state === "target").length}</span>
            <span><i className="occupied" /> 占用 {allParkingSpots.filter((spot) => spot.state === "occupied").length}</span>
            <span><i className="empty" /> 空位 {allParkingSpots.filter((spot) => spot.state === "empty").length}</span>
            <span>道路 {activeMap.roads.length}</span>
            <span className="level-editor-grid-state">网格 {GRID_SIZE}m</span>
          </footer>
        </section>

        <aside className="level-editor-properties-panel">
          <div className="level-editor-panel-title">
            <span>属性</span>
          </div>
          <label className="level-editor-text-field">
            <span>地图名称</span>
            <input
              value={activeMap.name}
              maxLength={24}
              onChange={(event) =>
                commitMap((map) => ({ ...map, name: event.target.value || "未命名地图" }))
              }
            />
          </label>

          <div className="level-editor-property-section">
            <h3>关卡设置</h3>
            <NumberField
              label="倒计时"
              value={activeMap.settings.timeLimitSec}
              min={30}
              max={300}
              step={10}
              suffix="秒"
              onChange={(value) =>
                commitMap((map) => ({
                  ...map,
                  settings: { ...map.settings, timeLimitSec: value },
                }))
              }
            />
            <NumberField
              label="每次碰撞罚款"
              value={activeMap.settings.penaltyPerHit}
              min={100}
              max={3000}
              step={100}
              suffix="元"
              onChange={(value) =>
                commitMap((map) => ({
                  ...map,
                  settings: { ...map.settings, penaltyPerHit: value },
                }))
              }
            />
          </div>

          <div className="level-editor-property-section level-editor-selection-properties">
            <h3>
              {selectedItems.length > 1
                ? `已选择 ${selectedItems.length} 个组件`
                : selection?.kind === "row"
                ? "车位排"
                : selection?.kind === "rowSpot"
                  ? "组内车位"
                  : facilitySelection
                    ? FACILITY_LABELS[facilitySelection.kind]
                  : roadSelection
                    ? "曲线道路"
                  : selection
                    ? "选中组件"
                    : "未选择组件"}
            </h3>
            {selectedItems.length > 1 ? (
              <div className="level-editor-multi-selection">
                {selectedItems.every((item) => item.kind === "rowSpot") &&
                  selection?.kind === "rowSpot" && (
                    <button
                      className="level-editor-select-row-button"
                      onClick={() =>
                        setSelection({ kind: "row", id: selection.rowId })
                      }
                    >
                      选择整排
                    </button>
                  )}
                <div className="level-editor-selection-actions">
                  <button
                    onClick={() => rotateSelectedGroup(-Math.PI / 2)}
                    title="所选组件向左旋转"
                  >
                    <FaRotateLeft />
                  </button>
                  <button
                    onClick={() => rotateSelectedGroup(Math.PI / 2)}
                    title="所选组件向右旋转"
                  >
                    <FaRotateRight />
                  </button>
                  <button onClick={duplicateSelection} title="复制所选组件">
                    <FaCopy />
                  </button>
                  <button
                    className="danger"
                    onClick={removeSelection}
                    title="删除所选组件"
                  >
                    <FaTrashCan />
                  </button>
                </div>
              </div>
            ) : selection && selectedEntity ? (
              <>
                {selection.kind === "rowSpot" && selectedRowForSpot && (
                  <button
                    className="level-editor-select-row-button"
                    onClick={() =>
                      setSelection({ kind: "row", id: selectedRowForSpot.id })
                    }
                  >
                    选择整排
                  </button>
                )}
                <div className="level-editor-coordinate-grid">
                  <NumberField label="X" value={selectedEntity.x} min={-12} max={12} step={0.5} onChange={(value) => updateSelection({ x: value })} />
                  <NumberField label="Z" value={selectedEntity.z} min={-8} max={8} step={0.5} onChange={(value) => updateSelection({ z: value })} />
                </div>
                {selection.kind !== "rowSpot" && (
                  <NumberField label="旋转" value={degrees(selectedEntity.rotationY * selectedRotationSign)} min={-180} max={180} step={15} suffix="°" onChange={(value) => updateSelection({ rotationY: radians(value) * selectedRotationSign })} />
                )}

                {spotSelection && (
                  <div className="level-editor-coordinate-grid">
                    <NumberField
                      label="车位宽度"
                      value={spotSelection.spotWidth ?? DEFAULT_CUSTOM_SPOT_WIDTH}
                      min={1.2}
                      max={4}
                      step={0.1}
                      suffix="m"
                      onChange={(value) => updateSelection({ spotWidth: value })}
                    />
                    <NumberField
                      label="车位进深"
                      value={spotSelection.spotDepth ?? DEFAULT_CUSTOM_SPOT_DEPTH}
                      min={2.5}
                      max={6}
                      step={0.1}
                      suffix="m"
                      onChange={(value) => updateSelection({ spotDepth: value })}
                    />
                  </div>
                )}

                {rowSelection && (
                  <>
                    <NumberField
                      label="车位数量"
                      value={rowSelection.spots.length}
                      min={1}
                      max={12}
                      step={1}
                      suffix="个"
                      onChange={(value) =>
                        commitMap((map) => ({
                          ...map,
                          parkingRows: map.parkingRows.map((row) =>
                            row.id === rowSelection.id
                              ? resizeParkingRow(row, value)
                              : row,
                          ),
                        }))
                      }
                    />
                    <div className="level-editor-coordinate-grid">
                      <NumberField
                        label="车位宽度"
                        value={rowSelection.spotWidth ?? DEFAULT_CUSTOM_SPOT_WIDTH}
                        min={1.2}
                        max={4}
                        step={0.1}
                        suffix="m"
                        onChange={(value) =>
                          commitMap((map) => ({
                            ...map,
                            parkingRows: map.parkingRows.map((row) =>
                              row.id === rowSelection.id
                                ? resizeParkingRow(
                                    { ...row, spotWidth: value },
                                    row.spots.length,
                                  )
                                : row,
                            ),
                          }))
                        }
                      />
                      <NumberField
                        label="车位进深"
                        value={rowSelection.spotDepth ?? DEFAULT_CUSTOM_SPOT_DEPTH}
                        min={2.5}
                        max={6}
                        step={0.1}
                        suffix="m"
                        onChange={(value) =>
                          commitMap((map) => ({
                            ...map,
                            parkingRows: map.parkingRows.map((row) =>
                              row.id === rowSelection.id
                                ? { ...row, spotDepth: value }
                                : row,
                            ),
                          }))
                        }
                      />
                    </div>
                  </>
                )}

                {selectedParkingSpotState && (
                  <div className="level-editor-segmented-field">
                    <span>车位状态</span>
                    <div>
                      {([
                        ["occupied", "占用"],
                        ["empty", "空位"],
                        ["target", "目标"],
                      ] as Array<[ParkingSpotState, string]>).map(([state, label]) => (
                        <button
                          key={state}
                          className={selectedParkingSpotState === state ? "active" : ""}
                          onClick={() => updateSelection({ state })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {wallSelection && (
                  <NumberField label="墙体长度" value={wallSelection.length} min={1} max={20} step={0.5} suffix="m" onChange={(value) => updateSelection({ length: value })} />
                )}

                {roadSelection && (
                  <>
                    <NumberField label="道路净宽" value={roadSelection.width} min={1.6} max={8} step={.1} suffix="m" onChange={(value) => updateSelection({ width: value })} />
                    <p className="level-editor-road-marking-hint">
                      {hasRoadCenterline(roadSelection.width) ? "已自动添加中央白色虚线。" : "当前道路不显示中央虚线。"}
                      净宽达到 {ROAD_TWO_WAY_MIN_WIDTH}m 时自动显示，包含两车会车及路沿间隙。
                    </p>
                    <div className="level-editor-coordinate-grid">
                      <NumberField label="路沿高度" value={roadSelection.curbHeight} min={.25} max={1.2} step={.01} suffix="m" onChange={(value) => updateSelection({ curbHeight: value })} />
                      <NumberField label="路沿宽度" value={roadSelection.curbWidth} min={.1} max={.6} step={.01} suffix="m" onChange={(value) => updateSelection({ curbWidth: value })} />
                    </div>
                    <div className="level-editor-road-node-actions">
                      <button onClick={() => roadEditor.smoothRoad(roadSelection)}>平滑曲线</button>
                      <button disabled={roadSelection.nodes.length <= 2 || roadEditor.activeNode?.roadId !== roadSelection.id || roadEditor.activeNode.index >= roadSelection.nodes.length}
                        onClick={() => roadEditor.removeNode(roadSelection)}>删除选中节点</button>
                    </div>
                    <p className="level-editor-road-help">拖动方形节点改变路线，拖动蓝色控制柄调弯；按住 Alt 可单独调整一侧。道路首尾开放，两侧路沿阻挡车辆。</p>
                    {roadErrors.length > 0 && <div className="level-editor-validation" role="alert">{roadErrors.map((error) => <span key={error}>{error}</span>)}</div>}
                  </>
                )}

                {facilitySelection && (
                  <>
                    <NumberField
                      label={facilitySelection.kind === "entrance" ? "通道净宽" : facilitySelection.kind === "fence" ? "栅栏长度" : facilitySelection.kind === "barrier" ? "水泥墩长度" : "车棚宽度"}
                      value={facilitySelection.width * 2}
                      min={facilitySelection.kind === "entrance" ? 3.2 : facilitySelection.kind === "fence" ? 1 : facilitySelection.kind === "barrier" ? CONCRETE_BARRIER_DIMENSIONS.minWidth * 2 : 1.6}
                      max={facilitySelection.kind === "entrance" ? 8 : facilitySelection.kind === "barrier" ? 12 : 40}
                      step={facilitySelection.kind === "barrier" ? 0.1 : 0.2}
                      suffix="m"
                      onChange={(value) => updateSelection({ width: value / 2 })}
                    />
                    {(facilitySelection.kind === "carport" || facilitySelection.kind === "barrier") && (
                      <NumberField
                        label={facilitySelection.kind === "barrier" ? "水泥墩底宽" : "车棚进深"}
                        value={(facilitySelection.depth ?? (facilitySelection.kind === "barrier" ? CONCRETE_BARRIER_DIMENSIONS.depth : 3.4)) * 2}
                        min={facilitySelection.kind === "barrier" ? CONCRETE_BARRIER_DIMENSIONS.minDepth * 2 : 2}
                        max={facilitySelection.kind === "barrier" ? 3 : 24}
                        step={facilitySelection.kind === "barrier" ? 0.05 : 0.2}
                        suffix="m"
                        onChange={(value) => updateSelection({ depth: value / 2 })}
                      />
                    )}
                    {facilitySelection.kind !== "entrance" && (
                      <NumberField
                        label={facilitySelection.kind === "fence" ? "栅栏高度" : facilitySelection.kind === "barrier" ? "水泥墩高度" : "车棚檐高"}
                        value={(facilitySelection.height ?? (facilitySelection.kind === "fence" ? 1.65 : facilitySelection.kind === "barrier" ? CONCRETE_BARRIER_DIMENSIONS.height : 1.5)) * 2}
                        min={facilitySelection.kind === "fence" ? 1 : facilitySelection.kind === "barrier" ? CONCRETE_BARRIER_DIMENSIONS.minHeight * 2 : 2.5}
                        max={facilitySelection.kind === "fence" ? 6 : facilitySelection.kind === "barrier" ? 2.4 : 8}
                        step={facilitySelection.kind === "barrier" ? 0.05 : 0.1}
                        suffix="m"
                        onChange={(value) => updateSelection({ height: value / 2 })}
                      />
                    )}
                  </>
                )}

                <div className="level-editor-selection-actions">
                  {selection.kind !== "rowSpot" && (
                    <>
                      <button onClick={() => updateSelection({ rotationY: selectedEntity.rotationY - selectedRotationSign * Math.PI / 2 })} title="向左旋转">
                        <FaRotateLeft />
                      </button>
                      <button onClick={() => updateSelection({ rotationY: selectedEntity.rotationY + selectedRotationSign * Math.PI / 2 })} title="向右旋转">
                        <FaRotateRight />
                      </button>
                    </>
                  )}
                  {facilitySelection?.kind === "entrance" && (
                    <button
                      title="上下翻转"
                      aria-label="上下翻转"
                      aria-pressed={Boolean(facilitySelection.flipZ)}
                      onClick={() => updateSelection({ flipZ: !facilitySelection.flipZ })}
                    >
                      <FaArrowsUpDown />
                    </button>
                  )}
                  {selection.kind !== "spawn" && (
                    <>
                      <button onClick={duplicateSelection} title="复制组件"><FaCopy /></button>
                      <button className="danger" onClick={removeSelection} title="删除组件"><FaTrashCan /></button>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="level-editor-empty-properties">
                <FaSquareParking />
              </div>
            )}
          </div>

          {validationErrors.length > 0 && (
            <div className="level-editor-validation" role="alert">
              <strong><FaTriangleExclamation /> 地图暂时无法试玩</strong>
              {validationErrors.map((error) => <span key={error}>{error}</span>)}
            </div>
          )}
        </aside>
      </section>
    </main>
  );
}
