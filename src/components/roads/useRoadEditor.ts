import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { createRoad, type CustomMap, type CustomRoad, type CustomSelection } from "../../config/customLevels";
import { createRoadNodes, type RoadPoint } from "../../config/roads";

type RoadPart = "anchor" | "in" | "out";
interface NodeDrag {
  road: CustomRoad;
  index: number;
  part: RoadPart;
  start: RoadPoint;
  preview: CustomRoad;
  moved: boolean;
}

const grid = (value: number) => Math.round(value * 2) / 2;
const tidy = (value: number) => Math.round(value * 1000) / 1000;

function toLocal(road: CustomRoad, point: RoadPoint): RoadPoint {
  const dx = point.x - road.x;
  const dz = point.z - road.z;
  const cos = Math.cos(road.rotationY);
  const sin = Math.sin(road.rotationY);
  return { x: dx * cos + dz * sin, z: -dx * sin + dz * cos };
}

export function useRoadEditor({
  activeMap,
  commitMap,
  setSelection,
  screenToWorld,
}: {
  activeMap: CustomMap;
  commitMap: (updater: (map: CustomMap) => CustomMap) => void;
  setSelection: (selection: CustomSelection | null) => void;
  screenToWorld: (x: number, y: number) => RoadPoint;
}) {
  const [drawing, setDrawing] = useState<{ mapId: string; points: RoadPoint[] } | null>(null);
  const [cursor, setCursor] = useState<RoadPoint | null>(null);
  const [preview, setPreview] = useState<CustomRoad | null>(null);
  const [activeNode, setActiveNode] = useState<{ roadId: string; index: number } | null>(null);
  const drag = useRef<NodeDrag | null>(null);
  const isDrawing = drawing?.mapId === activeMap.id;
  const points = useMemo(() => isDrawing ? drawing.points : [], [drawing, isDrawing]);

  const cancelDrawing = useCallback(() => {
    setDrawing(null);
    setCursor(null);
  }, []);

  const cancelInteraction = useCallback(() => {
    cancelDrawing();
    drag.current = null;
    setPreview(null);
    setActiveNode(null);
  }, [cancelDrawing]);

  useEffect(() => {
    cancelInteraction();
  }, [activeMap.id, cancelInteraction]);

  const beginDrawing = useCallback(() => {
    drag.current = null;
    setPreview(null);
    setActiveNode(null);
    setSelection(null);
    setDrawing({ mapId: activeMap.id, points: [] });
    setCursor(null);
  }, [activeMap.id, setSelection]);

  const finishDrawing = useCallback(() => {
    if (!isDrawing || points.length < 2) return;
    const origin = points[0];
    const road = {
      ...createRoad(origin.x, origin.z),
      nodes: createRoadNodes(points.map((point) => ({ x: point.x - origin.x, z: point.z - origin.z }))),
    };
    commitMap((map) => ({ ...map, roads: [...map.roads, road] }));
    setSelection({ kind: "road", id: road.id });
    setActiveNode({ roadId: road.id, index: road.nodes.length - 1 });
    cancelDrawing();
  }, [cancelDrawing, commitMap, isDrawing, points, setSelection]);

  const removeDrawingPoint = useCallback(() => {
    setDrawing((current) => current ? { ...current, points: current.points.slice(0, -1) } : null);
  }, []);

  useEffect(() => {
    if (!isDrawing) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement)?.matches("input, textarea, select")) return;
      if (event.key === "Enter" && (event.target as HTMLElement)?.closest("button")) return;
      if (event.key === "Escape") cancelDrawing();
      else if (event.key === "Enter") finishDrawing();
      else if (event.key === "Backspace" || event.key === "Delete" ||
        ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z")) removeDrawingPoint();
      else return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [cancelDrawing, finishDrawing, isDrawing, removeDrawingPoint]);

  const addPoint = (point: RoadPoint) => {
    if (!isDrawing) return;
    const snapped = { x: grid(point.x), z: grid(point.z) };
    if (Math.abs(snapped.x) > 12 || Math.abs(snapped.z) > 8) return;
    setDrawing((current) => {
      if (!current || current.points.length >= 32) return current;
      const last = current.points.at(-1);
      if (last && Math.hypot(last.x - snapped.x, last.z - snapped.z) < .5) return current;
      return { ...current, points: [...current.points, snapped] };
    });
  };

  const startNodeDrag = (event: React.PointerEvent<SVGElement>, road: CustomRoad, index: number, part: RoadPart) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    setSelection({ kind: "road", id: road.id });
    setActiveNode({ roadId: road.id, index });
    const original = structuredClone(road);
    drag.current = {
      road: original, index, part,
      start: toLocal(road, screenToWorld(event.clientX, event.clientY)),
      preview: original, moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const pointerMove = (event: React.PointerEvent<SVGSVGElement>): boolean => {
    const world = screenToWorld(event.clientX, event.clientY);
    if (isDrawing) {
      setCursor({ x: grid(world.x), z: grid(world.z) });
      return true;
    }
    const current = drag.current;
    if (!current) return false;
    const local = toLocal(current.road, world);
    const dx = local.x - current.start.x;
    const dz = local.z - current.start.z;
    if (Math.hypot(dx, dz) < .015 && !current.moved) return true;
    const road = structuredClone(current.road);
    const node = road.nodes[current.index];
    const original = current.road.nodes[current.index];
    if (current.part === "anchor") {
      node.x = tidy(original.x + dx);
      node.z = tidy(original.z + dz);
      for (const side of ["in", "out"] as const) {
        node[side] = { x: tidy(original[side].x + dx), z: tidy(original[side].z + dz) };
      }
    } else {
      const side = current.part;
      node[side] = { x: tidy(original[side].x + dx), z: tidy(original[side].z + dz) };
      if (!event.altKey) {
        const other = side === "in" ? "out" : "in";
        node[other] = { x: tidy(2 * node.x - node[side].x), z: tidy(2 * node.z - node[side].z) };
      }
    }
    current.preview = road;
    current.moved = true;
    setPreview(road);
    return true;
  };

  const endDrag = (cancel = false) => {
    const current = drag.current;
    drag.current = null;
    setPreview(null);
    if (!cancel && current?.moved) {
      commitMap((map) => ({
        ...map,
        roads: map.roads.map((road) => road.id === current.road.id ? current.preview : road),
      }));
    }
  };

  const smoothRoad = (road: CustomRoad) => {
    commitMap((map) => ({
      ...map,
      roads: map.roads.map((entry) => entry.id === road.id ? { ...entry, nodes: createRoadNodes(entry.nodes) } : entry),
    }));
  };

  const removeNode = (road: CustomRoad) => {
    if (activeNode?.roadId !== road.id || activeNode.index >= road.nodes.length || road.nodes.length <= 2) return;
    commitMap((map) => ({
      ...map,
      roads: map.roads.map((entry) => entry.id === road.id
        ? { ...entry, nodes: entry.nodes.filter((_, index) => index !== activeNode.index) }
        : entry),
    }));
    setActiveNode(null);
  };

  const draftPoints = [...points];
  if (cursor && (!draftPoints.length || Math.hypot(cursor.x - draftPoints.at(-1)!.x, cursor.z - draftPoints.at(-1)!.z) >= .5)) {
    draftPoints.push(cursor);
  }

  return {
    isDrawing, points, draftNodes: createRoadNodes(draftPoints), preview, activeNode,
    beginDrawing, cancelDrawing, cancelInteraction, finishDrawing, removeDrawingPoint, addPoint,
    startNodeDrag, pointerMove, endDrag, smoothRoad, removeNode,
  };
}
