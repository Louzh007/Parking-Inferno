import type React from "react";
import type { CustomRoad } from "../../config/customLevels";
import {
  buildRoadCenterlineDashes,
  ROAD_CENTERLINE_WIDTH,
  sampleRoad,
  type RoadPoint,
  type RoadShape,
} from "../../config/roads";

function polygon(points: RoadPoint[]) {
  return points.map((point) => `${point.x},${point.z}`).join(" ");
}

export function RoadSprite({ road, selected = false }: { road: RoadShape; selected?: boolean }) {
  const samples = sampleRoad(road);
  const left = samples.map((sample) => sample.left);
  const right = samples.map((sample) => sample.right);
  const outerLeft = samples.map((sample) => ({
    x: sample.left.x - sample.tangent.z * road.curbWidth,
    z: sample.left.z + sample.tangent.x * road.curbWidth,
  }));
  const outerRight = samples.map((sample) => ({
    x: sample.right.x + sample.tangent.z * road.curbWidth,
    z: sample.right.z - sample.tangent.x * road.curbWidth,
  }));
  return (
    <g>
      <polygon points={polygon([...outerLeft, ...[...outerRight].reverse()])}
        fill="#c4c7c3" stroke={selected ? "#ff9f43" : "#84918f"} strokeWidth={selected ? .08 : .035} />
      <polygon points={polygon([...left, ...[...right].reverse()])} fill="#353e46" />
      {[1, -1].map((side) => (
        <polyline key={side} points={polygon(samples.map((sample) => ({
          x: sample.center.x - sample.tangent.z * side * (road.width / 2 - .15),
          z: sample.center.z + sample.tangent.x * side * (road.width / 2 - .15),
        })))} fill="none" stroke="#ebe8d5" strokeWidth=".05" pointerEvents="none" />
      ))}
      {buildRoadCenterlineDashes(road, samples).map((dash, index) => (
        <polyline key={`centerline-${index}`} className="level-editor-road-centerline"
          points={polygon(dash.map((sample) => sample.center))} fill="none"
          stroke="#fff" strokeWidth={ROAD_CENTERLINE_WIDTH} strokeLinecap="butt" pointerEvents="none" />
      ))}
    </g>
  );
}

export function RoadControls({ road, activeIndex, onDrag }: {
  road: CustomRoad;
  activeIndex?: number;
  onDrag: (event: React.PointerEvent<SVGElement>, road: CustomRoad, index: number, part: "anchor" | "in" | "out") => void;
}) {
  return (
    <g transform={`translate(${road.x} ${road.z}) rotate(${road.rotationY * 180 / Math.PI})`}>
      {road.nodes.map((node, index) => (
        <g key={index}>
          {(["in", "out"] as const).filter((side) =>
            side === "in" ? index > 0 : index < road.nodes.length - 1,
          ).map((side) => (
            <g key={side}>
              <line x1={node.x} y1={node.z} x2={node[side].x} y2={node[side].z}
                stroke="#72d5ef" strokeWidth=".035" pointerEvents="none" />
              <circle cx={node[side].x} cy={node[side].z} r=".22" fill="transparent"
                className="level-editor-road-handle" role="button" aria-label={`节点 ${index + 1} ${side === "in" ? "入" : "出"}控制柄`}
                onPointerDown={(event) => onDrag(event, road, index, side)}>
                <title>拖动控制柄调整曲线；Alt 拖动可单独调整一侧</title>
              </circle>
              <circle cx={node[side].x} cy={node[side].z} r=".105" fill="#112831"
                stroke="#72d5ef" strokeWidth=".045" pointerEvents="none" />
            </g>
          ))}
          <circle cx={node.x} cy={node.z} r=".25" fill="transparent"
            className="level-editor-road-handle" role="button" aria-label={`道路节点 ${index + 1}`}
            onPointerDown={(event) => onDrag(event, road, index, "anchor")}>
            <title>{index === 0 ? "道路起点" : index === road.nodes.length - 1 ? "道路终点" : `道路节点 ${index + 1}`}：拖动移动</title>
          </circle>
          <rect x={node.x - .11} y={node.z - .11} width=".22" height=".22" rx=".025"
            fill={activeIndex === index ? "#ff9f43" : "#f2f5f4"} stroke="#a85f2f" strokeWidth=".04" pointerEvents="none" />
        </g>
      ))}
    </g>
  );
}
