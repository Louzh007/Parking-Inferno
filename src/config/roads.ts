/** 道路坐标采用编辑器的 X/Z 平面；控制柄是相对于整条道路原点的绝对坐标。 */
export interface RoadPoint { x: number; z: number }

export interface RoadNode extends RoadPoint {
  in: RoadPoint;
  out: RoadPoint;
}

export interface RoadShape {
  nodes: RoadNode[];
  /** 两侧路沿内侧之间的净通行宽度。 */
  width: number;
  curbWidth: number;
  curbHeight: number;
}

export interface BezierRoadConfig extends RoadShape {
  position: [number, number, number];
  /** Three 场景中的 yaw；由编辑器平面角度取负得到。 */
  rotationY?: number;
}

export interface RoadSample {
  center: RoadPoint;
  left: RoadPoint;
  right: RoadPoint;
  tangent: RoadPoint;
  distance: number;
}

export interface RoadCurbCollider {
  position: [number, number, number];
  halfExtents: [number, number, number];
  rotationY: number;
}

export const DEFAULT_ROAD_WIDTH = 3;
export const DEFAULT_CURB_WIDTH = 0.18;
export const DEFAULT_CURB_HEIGHT = 0.38;
export const ROAD_SURFACE_Y = 0.018;
/** 最宽车辆可视包络约 1.09，向上取 1.1；净宽另留两侧各 0.25 和会车间隙 0.5。 */
export const ROAD_REFERENCE_VEHICLE_WIDTH = 1.1;
export const ROAD_SIDE_CLEARANCE = 0.25;
export const ROAD_MEETING_CLEARANCE = 0.5;
export const ROAD_TWO_WAY_MIN_WIDTH =
  2 * ROAD_REFERENCE_VEHICLE_WIDTH + 2 * ROAD_SIDE_CLEARANCE + ROAD_MEETING_CLEARANCE;
export const ROAD_CENTERLINE_WIDTH = 0.06;
export const ROAD_CENTERLINE_DASH_LENGTH = 0.8;
export const ROAD_CENTERLINE_GAP_LENGTH = 0.6;
const SAMPLE_SPACING = 0.12;
const EPSILON = 1e-7;

const distance = (a: RoadPoint, b: RoadPoint) => Math.hypot(a.x - b.x, a.z - b.z);
const finitePoint = (p: RoadPoint | undefined) => Boolean(p && Number.isFinite(p.x) && Number.isFinite(p.z));

export function createRoadNode(x: number, z: number): RoadNode {
  return { x, z, in: { x, z }, out: { x, z } };
}

/** 通过落点生成 C1 连续的三次贝塞尔控制柄，随后可自由编辑。 */
export function createRoadNodes(points: RoadPoint[]): RoadNode[] {
  return points.map((point, index) => {
    const previous = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const factor = index === 0 || index === points.length - 1 ? 1 / 3 : 1 / 6;
    const dx = (next.x - previous.x) * factor;
    const dz = (next.z - previous.z) * factor;
    return { ...point, in: { x: point.x - dx, z: point.z - dz }, out: { x: point.x + dx, z: point.z + dz } };
  });
}

export function roadPathData(nodes: RoadNode[]): string {
  if (!nodes.length) return "";
  let path = `M ${nodes[0].x} ${nodes[0].z}`;
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1];
    const b = nodes[i];
    path += ` C ${a.out.x} ${a.out.z} ${b.in.x} ${b.in.z} ${b.x} ${b.z}`;
  }
  return path;
}

/** 编辑器、路面网格、路沿及碰撞体均使用同一套曲线采样，避免视觉与物理错位。 */
export function sampleRoad(shape: RoadShape): RoadSample[] {
  if (!Array.isArray(shape.nodes) || shape.nodes.length < 2 ||
      !Number.isFinite(shape.width) || shape.nodes.some((p) => !finitePoint(p) || !finitePoint(p.in) || !finitePoint(p.out))) return [];
  const result: RoadSample[] = [];
  let traveled = 0;
  for (let segment = 1; segment < shape.nodes.length; segment++) {
    const a = shape.nodes[segment - 1];
    const b = shape.nodes[segment];
    const polygonLength = distance(a, a.out) + distance(a.out, b.in) + distance(b.in, b);
    const steps = Math.max(12, Math.min(256, Math.ceil(polygonLength / SAMPLE_SPACING)));
    for (let i = segment === 1 ? 0 : 1; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      const center = {
        x: u ** 3 * a.x + 3 * u * u * t * a.out.x + 3 * u * t * t * b.in.x + t ** 3 * b.x,
        z: u ** 3 * a.z + 3 * u * u * t * a.out.z + 3 * u * t * t * b.in.z + t ** 3 * b.z,
      };
      let tx = 3 * u * u * (a.out.x - a.x) + 6 * u * t * (b.in.x - a.out.x) + 3 * t * t * (b.x - b.in.x);
      let tz = 3 * u * u * (a.out.z - a.z) + 6 * u * t * (b.in.z - a.out.z) + 3 * t * t * (b.z - b.in.z);
      let magnitude = Math.hypot(tx, tz);
      if (magnitude < EPSILON) {
        // 折叠在端点上的控制柄仍能生成普通直线；真正反向/尖点由校验拦住。
        tx = b.x - a.x;
        tz = b.z - a.z;
        magnitude = Math.hypot(tx, tz);
      }
      if (magnitude < EPSILON) continue;
      const tangent = { x: tx / magnitude, z: tz / magnitude };
      const previous = result.at(-1);
      if (previous) {
        const step = distance(previous.center, center);
        if (step < EPSILON) continue;
        traveled += step;
      }
      const nx = -tangent.z * shape.width / 2;
      const nz = tangent.x * shape.width / 2;
      result.push({ center, tangent, left: { x: center.x + nx, z: center.z + nz },
        right: { x: center.x - nx, z: center.z - nz }, distance: traveled });
    }
  }
  return result;
}

export function hasRoadCenterline(width: number): boolean {
  return Number.isFinite(width) && width >= ROAD_TWO_WAY_MIN_WIDTH;
}

/** 按整条道路的累计弧长切出白色虚线，跨越贝塞尔节点时不重置节奏。 */
export function buildRoadCenterlineDashes(shape: RoadShape, sampled?: RoadSample[]): RoadSample[][] {
  if (!hasRoadCenterline(shape.width)) return [];
  const samples = sampled ?? sampleRoad(shape);
  if (samples.length < 2) return [];
  const totalLength = samples.at(-1)!.distance;
  const cycle = ROAD_CENTERLINE_DASH_LENGTH + ROAD_CENTERLINE_GAP_LENGTH;
  const dashes: RoadSample[][] = [];
  let index = 0;

  const atDistance = (target: number, fromIndex: number): RoadSample => {
    const a = samples[fromIndex];
    const b = samples[Math.min(fromIndex + 1, samples.length - 1)];
    if (Math.abs(a.distance - target) < EPSILON) return a;
    if (Math.abs(b.distance - target) < EPSILON) return b;
    const fraction = (target - a.distance) / (b.distance - a.distance);
    const center = {
      x: a.center.x + (b.center.x - a.center.x) * fraction,
      z: a.center.z + (b.center.z - a.center.z) * fraction,
    };
    const tx = a.tangent.x + (b.tangent.x - a.tangent.x) * fraction;
    const tz = a.tangent.z + (b.tangent.z - a.tangent.z) * fraction;
    const magnitude = Math.hypot(tx, tz);
    const tangent = magnitude > EPSILON ? { x: tx / magnitude, z: tz / magnitude } : a.tangent;
    const nx = -tangent.z * shape.width / 2;
    const nz = tangent.x * shape.width / 2;
    return { center, tangent, left: { x: center.x + nx, z: center.z + nz },
      right: { x: center.x - nx, z: center.z - nz }, distance: target };
  };

  for (let start = 0; start < totalLength - EPSILON; start += cycle) {
    const end = Math.min(start + ROAD_CENTERLINE_DASH_LENGTH, totalLength);
    while (index < samples.length - 2 && samples[index + 1].distance <= start) index++;
    const dash = [atDistance(start, index)];
    while (index < samples.length - 2 && samples[index + 1].distance < end - EPSILON) {
      index++;
      if (samples[index].distance > start + EPSILON) dash.push(samples[index]);
    }
    dash.push(atDistance(end, index));
    dashes.push(dash);
  }
  return dashes;
}

export function roadFootprint(shape: RoadShape): RoadPoint[] {
  const samples = sampleRoad(shape);
  return [
    ...samples.map((p) => ({ x: p.left.x - p.tangent.z * shape.curbWidth, z: p.left.z + p.tangent.x * shape.curbWidth })),
    ...samples.map((p) => ({ x: p.right.x + p.tangent.z * shape.curbWidth, z: p.right.z - p.tangent.x * shape.curbWidth })).reverse(),
  ];
}

/** 每段盒体有微小重叠，消除弯道路沿接缝；首尾不生成横向封口。 */
export function buildRoadCurbColliders(shape: RoadShape): RoadCurbCollider[] {
  const samples = sampleRoad(shape);
  const colliders: RoadCurbCollider[] = [];
  for (const side of [1, -1]) {
    const points = samples.map((p) => ({
      x: p.center.x - p.tangent.z * side * (shape.width + shape.curbWidth) / 2,
      z: p.center.z + p.tangent.x * side * (shape.width + shape.curbWidth) / 2,
    }));
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const length = distance(a, b);
      if (length < EPSILON) continue;
      colliders.push({ position: [(a.x + b.x) / 2, shape.curbHeight / 2, (a.z + b.z) / 2],
        halfExtents: [length / 2 + 0.025, shape.curbHeight / 2, shape.curbWidth / 2],
        rotationY: Math.atan2(-(b.z - a.z), b.x - a.x) });
    }
  }
  return colliders;
}

function cross(a: RoadPoint, b: RoadPoint, c: RoadPoint): number {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

function segmentsCross(a: RoadPoint, b: RoadPoint, c: RoadPoint, d: RoadPoint): boolean {
  if (Math.max(a.x, b.x) + EPSILON < Math.min(c.x, d.x) || Math.max(c.x, d.x) + EPSILON < Math.min(a.x, b.x) ||
      Math.max(a.z, b.z) + EPSILON < Math.min(c.z, d.z) || Math.max(c.z, d.z) + EPSILON < Math.min(a.z, b.z)) return false;
  const abC = cross(a, b, c);
  const abD = cross(a, b, d);
  const cdA = cross(c, d, a);
  const cdB = cross(c, d, b);
  return abC * abD <= 0 && cdA * cdB <= 0;
}

export function validateRoadShape(shape: RoadShape): string[] {
  if (!shape || !Array.isArray(shape.nodes) || shape.nodes.length < 2 || shape.nodes.length > 32 ||
      shape.nodes.some((p) => !finitePoint(p) || !finitePoint(p.in) || !finitePoint(p.out))) {
    return ["道路需要 2–32 个有效节点和控制柄"];
  }
  if (!Number.isFinite(shape.width) || shape.width < 1.6 || shape.width > 8 ||
      !Number.isFinite(shape.curbWidth) || shape.curbWidth < 0.1 || shape.curbWidth > 0.6 ||
      !Number.isFinite(shape.curbHeight) || shape.curbHeight < 0.25 || shape.curbHeight > 1.2) {
    return ["道路净宽须为 1.6–8，路沿宽须为 0.1–0.6、高须为 0.25–1.2"];
  }
  if (shape.nodes.some((node, i) => i > 0 && distance(node, shape.nodes[i - 1]) < 0.4)) {
    return ["道路相邻节点距离过近，请拉开至少 0.4"];
  }
  const samples = sampleRoad(shape);
  if (samples.length < 2 || samples.at(-1)!.distance < 0.8) return ["道路太短，请拉开起点和终点"];
  const minimumRadius = shape.width / 2 + shape.curbWidth + 0.08;
  for (let i = 1; i < samples.length; i++) {
    const previous = samples[i - 1];
    const current = samples[i];
    const dot = previous.tangent.x * current.tangent.x + previous.tangent.z * current.tangent.z;
    const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
    if (angle > 0.001 && (current.distance - previous.distance) / angle < minimumRadius) {
      return ["道路转弯过急或控制柄反向，请放缓弯道或减小道路宽度"];
    }
  }
  const outline = roadFootprint(shape);
  for (let i = 0; i < outline.length; i++) {
    for (let j = i + 2; j < outline.length; j++) {
      if (i === 0 && j === outline.length - 1) continue;
      if (segmentsCross(outline[i], outline[(i + 1) % outline.length], outline[j], outline[(j + 1) % outline.length])) {
        return ["道路或两侧路沿发生交叉，请调整节点与控制柄"];
      }
    }
  }
  return [];
}
