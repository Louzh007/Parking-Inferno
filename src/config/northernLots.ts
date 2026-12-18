import type { ParkingLayoutRow } from "./gameLevels";

// The side bays frame the narrower challenge without intruding into the entry lane.
export const northernPerimeter: ParkingLayoutRow[] = [
  { kind:"yipai", idPrefix:"W", anchor:[-9.6,0,0], count:6, rotationY:Math.PI/2, spotWidth:1.8, spotDepth:3.2 },
  { kind:"yipai", idPrefix:"E", anchor:[9.6,0,0], count:6, rotationY:-Math.PI/2, spotWidth:1.8, spotDepth:3.2 },
];

// Closed edges use the same extents for the parking sensors and movement tests.
const edges = [
  [-11.52,-11.32,-11.52,11.52], [11.32,11.52,-11.52,11.52],
  [-11.32,11.32,-11.52,-11.32], [-11.32,11.32,11.32,11.52],
] as const;

export const gateLamps = [[-4.5,4.05],[4.5,4.05]] as const;
export const gateLampPoleHeight = 2.12;
export const gateLampTop = gateLampPoleHeight + .538 + .092/2;
export const snowRails = [
  ...edges,
  ...gateLamps.map(([x,z])=>[x-.14,x+.14,z-.14,z+.14,gateLampTop] as const),
] as const;

export const pillars = [
  [-4.99,-4.4],[5.03,-4.4],[-4.99,3.66],[5.03,3.66],
  [-8.6,-7.33],[8.6,-7.33],[-8.6,7.33],[8.6,7.33],
] as const;
export const strayCart = { x: 1.24, z: 5.08 } as const;
export const garageBarriers = [
  ...edges, [-2.95,2.95,-11.32,-8.05],
  ...pillars.map(([x,z])=>[x-.28,x+.28,z-.28,z+.28] as const),
  [strayCart.x-.193,strayCart.x+.193,strayCart.z-.25,strayCart.z+.294],
] as const;
