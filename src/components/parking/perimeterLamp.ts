import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Match the asymmetric arms and oval fittings of parking-streetlamp.glb.
// All perimeter posts share a single frame mesh and a separate emissive lens mesh.
export function perimeterLamp() {
  const frame: THREE.BufferGeometry[] = [];
  const lenses: THREE.BufferGeometry[] = [];
  const steel = new THREE.Color(.22, .207, .185);
  const base = new THREE.Color(.114, .08, .06);
  const gasket = new THREE.Color(.0185, .0176, .0144);

  function metal(part: THREE.BufferGeometry, color = steel) {
    const count = part.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
    part.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    frame.push(part);
  }

  metal(new THREE.BoxGeometry(.286, .026, .286).translate(0, .013, 0), base);
  metal(new THREE.CylinderGeometry(.106, .106, .18, 8).translate(0, .116, 0), base);
  metal(new THREE.CylinderGeometry(.028, .053, 2.4, 8).translate(0, 1.405, 0));
  metal(new THREE.CylinderGeometry(.041, .041, .152, 8).translate(0, 2.566, 0), base);

  type Point = [number, number];
  function arm(points: [Point, Point, Point, Point]) {
    const curve = new THREE.CubicBezierCurve3(...points.map(([x, y]) => new THREE.Vector3(x, y, 0)));
    metal(new THREE.TubeGeometry(curve, 9, .024, 6));
  }
  arm([[0, 2.53], [-.15, 2.89], [-.32, 2.96], [-.652, 2.907]]);
  arm([[0, 2.59], [.25, 2.75], [.52, 3.16], [.803, 3.143]]);

  for (const [x, y, scale] of [[-.75, 2.823, 1], [.93, 3.062, .97]]) {
    function oval(profile: [number, number][]) {
      return new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 12)
        .scale(scale, 1, scale * .564).translate(x, y, 0);
    }
    lenses.push(oval([[0, 0], [.1015, .009], [.152, .035], [.162, .05]]));
    metal(oval([[.162, .05], [.179, .05], [.179, .063]]), gasket);
    metal(oval([[.179, .063], [.188, .07], [.165, .109], [.073, .136], [0, .138]]));
  }

  return { frame: mergeGeometries(frame)!, lenses: mergeGeometries(lenses)! };
}
