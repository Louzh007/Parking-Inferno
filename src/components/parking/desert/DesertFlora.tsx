import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";

const TAU = 2 * Math.PI;

// A single shared, ribbed saguaro mesh. Sweep the cross-section from the
// trunk out through each elbow, then taper the last rings into rounded caps.
function saguaro() {
  const xyz: number[] = [], rgb: number[] = [], indices: number[] = [];
  const rib = new THREE.Color("#799253");
  function shoot(yaw: number, path: [number, number, number][]) {
    const sections = 16;
    const start = xyz.length / 3;
    path.forEach(([x, y, radius], i) => {
      const prev = path[i - 1] ?? path[i], next = path[i + 1] ?? path[i];
      const tilt = Math.atan2(next[0] - prev[0], next[1] - prev[1]);
      for (let j = 0; j < sections; j++) {
        const a = TAU * j / sections;
        const r = j % 2 ? radius * .90 : radius;
        const dx = r * Math.cos(a), dz = r * Math.sin(a);
        const p = x + dx * Math.cos(tilt);
        xyz.push(p * Math.cos(yaw) - dz * Math.sin(yaw), y - dx * Math.sin(tilt),
          p * Math.sin(yaw) + dz * Math.cos(yaw));
        const shade = (j % 2 ? .49 : 1.2) * Math.min(1, y + .32);
        rgb.push(rib.r * shade, rib.g * shade, rib.b * shade);
        if (i > 0) {
          const a0 = start + (i - 1) * sections + j;
          const a1 = start + (i - 1) * sections + (j + 1) % sections;
          indices.push(a0, a0 + sections, a1, a1, a0 + sections, a1 + sections);
        }
      }
    });
  }
  shoot(0, [[0, -.04, .09], [0, .5, .115], [.025, 1.48, .128],
    [.014, 2.2, .107], [.014, 2.26, .078], [.014, 2.29, 0]]);
  function arm(yaw: number, height: number, length: number, width: number) {
    const top = height + length;
    shoot(yaw, [[0, height, .072], [width - .18, height, .086],
      [width - .066, height + .036, .093], [width, height + .155, .09],
      [width + .01, top - .07, .074], [width + .01, top - .02, .049], [width + .01, top, 0]]);
  }
  arm(0, .94, .84, .39);
  arm(3.5, 1.31, .67, .34);
  arm(2, .63, .42, .29);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Solid blades keep coverage sparse at low viewing angles without large
// overlapping alpha cards. Dark roots and brighter tips provide local shading.
function rosette(kind: "yucca" | "sage" | "grass") {
  const xyz: number[] = [], rgb: number[] = [];
  const yucca = kind === "yucca", sage = kind === "sage";
  const count = yucca ? 32 : sage ? 45 : 14;
  const base = new THREE.Color(yucca ? "#756438" : "#815830");
  const tip = new THREE.Color(yucca ? "#a6ab6d" : sage ? "#aba46a" : "#ebbd70");
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4, spread = Math.sqrt((i + .5) / count);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const seed = (i * .7583) % 1;
    const length = (.8 + .35 * seed) * (yucca ? .53 : sage ? .43 : .25);
    const x = length * spread, y = length * Math.sqrt(1 - spread ** 2) + .03;
    const w = yucca ? .033 : sage ? .055 : .014;
    const root = x * (sage ? .42 : .12);
    const mid = x * .63, rise = y * .75;
    const shade = .6 + seed * .65;
    function vertex(r: number, h: number, d: number, blend: number) {
      xyz.push(cos * r - sin * d, h, sin * r + cos * d);
      rgb.push(...base.clone().lerp(tip, blend).multiplyScalar(shade).toArray());
    }
    vertex(root, -.01, 0, .05);
    vertex(mid, rise, -w, .6);
    vertex(mid, rise, w, .6);
    vertex(mid, rise, -w, .6);
    vertex(x, y, .01, 1);
    vertex(mid, rise, w, .6);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function grove() {
  let seed = 7468;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cactus = saguaro(), sage = rosette("sage"), yucca = rosette("yucca"), grass = rosette("grass");
  const rock = new THREE.IcosahedronGeometry(1);
  const shade = new THREE.CircleGeometry(1, 7).rotateX(-Math.PI / 2);
  // Only the disk centre is opaque. The rim fades into the sand.
  const fade = new Float32Array(shade.attributes.position.count * 4);
  fade[3] = .49;
  shade.setAttribute("color", new THREE.BufferAttribute(fade, 4));

  type Copy = { matrix: THREE.Matrix4; color: THREE.Color };
  const layers = [cactus, sage, yucca, grass, rock, shade].map(geometry => ({
    geometry, copies: [] as Copy[], shadow: geometry === shade, cast: geometry === cactus,
    blades: geometry === sage || geometry === grass || geometry === yucca,
  }));
  const copies = new Map(layers.map(layer => [layer.geometry, layer.copies]));
  function place(shape: THREE.BufferGeometry, x: number, z: number, size: number, yaw = TAU * random()) {
    const radius = shape === rock ? size : (shape === grass ? .33 : .7) * size;
    if (Math.max(Math.abs(x), Math.abs(z)) < 11.4 + radius ||
        Math.abs(z + 21) < 1.95 + radius ||
        (x > -11 - radius && x < 5 + radius && z > -19 - radius && z < -11 + radius)) return;
    const height = shape === rock ? .35 + .47 * random() : .8 + .4 * random();
    const matrix = new THREE.Matrix4().makeRotationY(yaw)
      .scale(new THREE.Vector3(size, size * height, size * (.68 + random() * .32)))
      .setPosition(x, -.025, z);
    const color = shape === rock ? new THREE.Color("#a36341").lerp(new THREE.Color("#ca9770"), random())
      : new THREE.Color(1, .85 + .23 * random(), .72 + .34 * random());
    copies.get(shape)!.push({ matrix, color: color.multiplyScalar(.65 + .65 * random()) });
    if (radius > .09) {
      const r = radius * 1.28;
      copies.get(shade)!.push({ matrix: new THREE.Matrix4().makeScale(r, 1, r).setPosition(x, -.019, z),
        color: new THREE.Color() });
    }
  }
  const landmarks = [
    [-12.8, -12.6, 1.12, .44], [-16.4, -16.2, .76, 2.95], [6.9, -14.7, 1.08, -.48],
    [14.2, -6, .81, .95], [13.8, 9, 1.2, 1.9], [-15, 3, .84, 1.08], [-7, 14, .95, .58],
  ];
  for (const [x, z, scale, facing] of landmarks) place(cactus, x, z, scale, facing);
  // Clumps leave patches of bare earth between islands of vegetation.
  for (let i = 0; i < 232; i++) {
    const theta = random() * TAU;
    const r = 11.8 / Math.max(Math.abs(Math.cos(theta)), Math.abs(Math.sin(theta))) + 25 * random() ** 2;
    const [x, z] = landmarks[i] ?? [r * Math.cos(theta), r * Math.sin(theta)];
    if (r > 20 && i >= landmarks.length && random() < .18) place(cactus, x, z, .59 + .72 * random());
    const stone = random() < .28;
    if (stone) place(rock, x, z, .28 + random() ** 2 * 1.1);
    else place(random() < .44 ? yucca : sage, x, z, .4 + .74 * random());
    for (let j = 0; j < 7; j++) {
      const dx = (random() - .5) * 3.5, dz = (random() - .5) * 2.1;
      if (random() < .36) place(grass, x + dx, z + dz, .46 + random());
      else place(rock, x + dx, z + dz, .023 + random() ** 3 * (stone ? .32 : .14));
    }
  }
  return layers;
}

function Patch({ geometry, copies, cast, shadow, blades }: ReturnType<typeof grove>[number]) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    copies.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      if (!shadow) mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [copies, shadow]);
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, copies.length]} castShadow={cast} receiveShadow={!shadow}>
      {shadow ? <meshBasicMaterial transparent vertexColors depthWrite={false} /> :
        <meshLambertMaterial vertexColors={blades || cast} side={blades ? THREE.DoubleSide : THREE.FrontSide} />}
    </instancedMesh>
  );
}

export default function DesertFlora() {
  const layers = useMemo(grove, []);
  return layers.map(layer => <Patch key={layer.geometry.uuid} {...layer} />);
}
