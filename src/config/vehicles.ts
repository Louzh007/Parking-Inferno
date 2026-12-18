import { SU7_PAINTS, SU7_ULTRA_PAINTS, YU7_PAINTS, type PaintPalette } from "./vehiclePaints";

export interface VehicleConfig {
  id: string;
  label: string;
  selectorClass: string;
  paints: PaintPalette;
  modelPath: string;
  hullPath: string;
  wheelRadius: number;
  wheelbase: number;
  footprint: { centerX: number; halfLength: number; halfWidth: number };
  flow: {
    path: string;
    intensity?: number;
    glowWidth?: number;
    doubleSided?: boolean;
    color: [number, number, number];
    scale: number;
    position: [number, number, number];
  };
  transitionVideo: string;
}

export const VEHICLES: VehicleConfig[] = [
  {
    id: "xiaomi su7-action3",
    label: "小米 SU7",
    selectorClass: "modelselect_su7",
    paints: SU7_PAINTS,
    modelPath: "./models/xiaomi su7-action3.glb",
    hullPath: "./models/su7 pengzhuangtibaobian.glb",
    wheelRadius: 0.175,
    wheelbase: 1.5,
    footprint: { centerX: 0.15, halfLength: 1.17, halfWidth: 0.5 },
    flow: {
      path: "./models/xiaomi su7_xiantiao.glb",
      color: [0.2, 0.5, 1],
      scale: 0.5,
      position: [0.1, -0.68, 0],
    },
    transitionVideo: "./image/流光彩虹.mp4",
  },
  {
    id: "su7U2",
    label: "小米 SU7 Ultra",
    selectorClass: "modelselect_su7U",
    paints: SU7_ULTRA_PAINTS,
    modelPath: "./models/su7U2.glb",
    hullPath: "./models/su7U pengzhuangtibaobian.glb",
    wheelRadius: 0.175,
    wheelbase: 1.5,
    footprint: { centerX: 0.15, halfLength: 1.17, halfWidth: 0.5 },
    flow: {
      path: "./models/xiaomi su7utrl_xiantiao.glb",
      color: [1, 0.83, 0.34],
      scale: 0.5,
      position: [0.1, -0.68, 0],
    },
    transitionVideo: "./image/su7 转场动画 4k.mp4",
  },
  {
    id: "xiaomi-yu7",
    label: "小米 YU7",
    selectorClass: "modelselect_yu7",
    paints: YU7_PAINTS,
    modelPath: "./models/xiaomi-yu7.glb",
    hullPath: "./models/xiaomi-yu7-collision.glb",
    wheelRadius: 0.1835873529,
    wheelbase: 1.4371087316,
    footprint: { centerX: 0.15, halfLength: 1.2, halfWidth: 0.48 },
    flow: {
      path: "./models/xiaomi-yu7-flow.glb",
      intensity: 0.4,
      // Linear YU7 UVs need half the width to match SU7's denser UVs over the body.
      glowWidth: 0.1,
      // Closed tubes have an outward face from either side; avoid additive backfaces.
      doubleSided: false,
      color: [0.34, 0.66, 0.48],
      scale: 1,
      position: [0, 0, 0],
    },
    transitionVideo: "./image/流光彩虹.mp4",
  },
];

export function getVehicleConfig(id: string): VehicleConfig {
  return VEHICLES.find((vehicle) => vehicle.id === id) ?? VEHICLES[0];
}

export function getVehiclePaint(modelId: string, paintId?: string) {
  const { paints } = getVehicleConfig(modelId);
  return paints.find((paint) => paint.id === paintId) ?? paints[0];
}
