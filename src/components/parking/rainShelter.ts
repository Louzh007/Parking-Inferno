import { DataTexture, LinearFilter, RedFormat } from "three";
import type { GameLevel } from "../../config/gameLevels";

// World XZ [-32,32], one byte per texel, red = roof height / 16.
// Shared by the rain vertex shader and pavement, rebuilt only on level changes.
const SIZE = 512;
const SCALE = SIZE / 64;
const heights = new Uint8Array(SIZE * SIZE);
const texture = new DataTexture(heights, SIZE, SIZE, RedFormat);
texture.minFilter = texture.magFilter = LinearFilter;
texture.needsUpdate = true;
export const roofMask = { value: texture };

export function updateRainShelter(level?: Pick<GameLevel, "carports" | "facilities">) {
  heights.fill(0);
  const facilities = level?.facilities?.filter(f => f.kind === "carport") ?? [];
  for (const roof of [...level?.carports ?? [], ...facilities]) {
    const [cx, cy, cz] = roof.position;
    const angle = roof.rotationY ?? 0;
    const c = Math.cos(angle), s = Math.sin(angle);
    // Match the overhangs, slope and minimum dimensions in ParkingCarport.
    const width = Math.max(roof.width, 0.8) / 2 + 0.44;
    const depth = Math.max(roof.depth ?? 3.4, 1) / 2 + 0.36;
    const height = Math.max(roof.height ?? 1.5, 1.25);
    const radius = Math.hypot(width, depth);
    const start = (center: number) => Math.max(0, Math.floor((center - radius + 32) * SCALE));
    const end = (center: number) => Math.min(SIZE, Math.ceil((center + radius + 32) * SCALE));
    for (let j = start(cz); j < end(cz); j++) {
      const z = (j + 0.5) / SCALE - 32 - cz;
      for (let i = start(cx); i < end(cx); i++) {
        const x = (i + 0.5) / SCALE - 32 - cx;
        const localZ = x * s + z * c;
        if (Math.abs(x * c - z * s) > width || Math.abs(localZ) > depth) continue;
        const index = j * SIZE + i;
        const y = cy + height - localZ * 0.055;
        heights[index] = Math.max(heights[index], Math.min(255, Math.round(y * 255 / 16)));
      }
    }
  }
  texture.needsUpdate = true;
}

/** Sample the same height field as the rain shader at the centre of the cabin. */
export function isSheltered(x: number, y: number, z: number) {
  const i = Math.floor((x + 32) * SCALE);
  const j = Math.floor((z + 32) * SCALE);
  return i >= 0 && i < SIZE && j >= 0 && j < SIZE && heights[j * SIZE + i] * 16 / 255 > y + .8;
}
