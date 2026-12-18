import * as THREE from "three";

// One indexed draw. Fixed arcs give the town more parallax than the two offshore ridges.
export function makeArcs() {
  const positions: number[] = [], coords: number[] = [], indices: number[] = [];

  function strip(start: number, end: number, radius: number, from: number, to: number) {
    const town = radius < 60;
    // Restore source pixel proportions even when only part of the art is used.
    const v0 = town ? .452 : .002;
    const v1 = town ? .998 : .437;
    const fullHeight = town ? 700 : 577;
    const pixels = fullHeight * (v1 - v0) * 864 / (town ? 480 : 384);
    const arc = radius * THREE.MathUtils.degToRad(end - start);
    const height = arc * pixels / (3061 * Math.abs(to - from));
    const steps = Math.ceil((end - start) / 1.2);
    for (let i = 0; i <= steps; ++i) {
      const t = i / steps;
      const angle = THREE.MathUtils.lerp(start, end, t);
      const a = THREE.MathUtils.degToRad(angle);
      const x = radius * Math.sin(a), z = -radius * Math.cos(a);
      const edge = town ? Math.min(angle - 64, 324 - angle) : Math.min(angle - start, end - angle);
      const rise = THREE.MathUtils.smoothstep(edge, 0, town ? 20 : 12);
      const u = THREE.MathUtils.lerp(from, to, t);
      // Sink the ends below the shore without scaling houses or ridges.
      const bottom = -1.1 - (1 - rise) * height;
      const k = positions.length / 3;
      positions.push(x, bottom, z, x, bottom + height, z);

      // Leave gutters at the horizontal atlas boundary for filtered mip levels.
      coords.push(u, v0, u, v1);
      if (i) indices.push(k-2, k, k-1, k-1, k, k+1);
    }
  }
  for (let i = 0; i < 4; i++) {
    const start = 64 + i * 65;
    strip(start, start + 65, 42, i % 2 ? .02 : .98, i % 2 ? .98 : .02);
  }
  strip(-58, -24, 148, .02, .96);
  strip(13, 48, 180, .95, .06);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(coords, 2));
  geo.setIndex(indices);
  return geo;
}
