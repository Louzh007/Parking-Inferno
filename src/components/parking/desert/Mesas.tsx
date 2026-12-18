import { useEffect, useMemo } from "react";
import { BufferGeometry, Color, Float32BufferAttribute } from "three";

// Coordinates are in lot units. The break between the northern and southern
// outcrops leaves the highway at z = -21 clear all the way to the horizon.
const buttes = [
  // centre x/z, apron radii, height
  [-36, -13, 6, 5, 10.8], [-34, -16, 3.2, 2, 9.2], [-32, -10, 2.3, 3, 7.5],
  [-37, -7, 6, 5, 12.5], [-38, 0, 6, 6, 7], [-33, 3, 3, 4, 4],
  [-39, -32, 8, 6, 7.4], [-32, -31, 4, 5, 5.6], [-26, -33, 3, 4, 4.1],
  [-17, -49, 10, 6, 5.8], [-10, -47, 5, 5, 4.9], [4, -55, 5, 7, 3.3],
  [19, -47, 12, 7, 7.5], [28, -45, 5, 7, 8.1], [35, -32, 4, 5, 9.2],
  [39, -30, 3, 4, 6.5], [48, -10, 9, 4, 5.7], [37, 4, 6, 8, 9.7],
  [37, 11, 5, 5, 10.4], [34, 16, 4, 4, 6.2], [38, 29, 6, 6, 4.4],
  [19, 42, 4, 5, 10.5], [15, 43, 3, 4, 7.5], [7, 50, 7, 7, 5.6],
  [-12, 39, 9, 6, 5.3], [-29, 35, 8, 7, 8.5], [-37, 30, 6, 5, 7.8],
  [-48, 17, 6, 8, 5.2],
];

// Height, radius and sandstone colour. Undercuts are darker under the ledges.
const profile = [
  [0, 1, 0x9c5636], [.11, .79, 0xe29b6a], [.21, .62, 0xc07550],
  [.26, .56, 0x95422b], [.3, .57, 0xe38753], [.32, .46, 0xb15b3e],
  [.43, .42, 0xd57749], [.46, .39, 0x933d2a], [.49, .4, 0xe7905d],
  [.64, .37, 0xce6741], [.77, .35, 0xc06545], [.8, .34, 0xe98a54],
  [.88, .33, 0xc7663b], [.925, .31, 0x91432e], [.94, .34, 0xdc774b],
  [.98, .33, 0xe18551], [1, .28, 0xffb674],
];

function sandstone() {
  let seed = 637;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const vertices: number[] = [], colours: number[] = [], indices: number[] = [];
  const tau = Math.PI * 2;
  const colour = new Color();
  const square = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), .59);

  for (const [cx, cz, rx, rz, height] of buttes) {
    const n = Math.hypot(cx, cz) < 40 ? 44 : 24;
    const first = vertices.length / 3;
    const lean = (random() - .5) * .18;
    const width = .78 + random() * .48;
    const shift = random() * tau;
    // Keep erosion channels continuous between strata. The talus below the
    // cliff has a shallower slope and more irregular debris than the cap.
    for (let i = 0; i < n; i++) {
      const theta = tau * i / n;
      const dx = square(Math.cos(theta)), dz = square(Math.sin(theta));
      const groove = random() ** 4;
      const face = 1 - groove * .24 + .08 * Math.sin(5*theta + shift);
      const tilt = .018 * Math.sin(theta + shift) + .014 * random();
      const base = first + i * profile.length;
      const next = first + ((i + 1) % n) * profile.length;
      profile.forEach(([h, r, tint], j) => {
        const radius = (r + (random() - .5) * .036) * face * (h < .3 ? 1 : width);
        const y = j === 0 ? -.5 : height * (h + tilt + (random() - .5) * .013);
        vertices.push(cx + rx * (dx * radius + h * lean), y, cz + rz * dz * radius);
        colour.setHex(tint).multiplyScalar((1 - .62 * groove) * (.82 + .3 * random()));
        colours.push(colour.r, colour.g, colour.b);
        const a = base + j, b = next + j;
        if (j) indices.push(a-1, a, b-1, b-1, a, b);
        if (j === profile.length - 1) indices.push(a, first + n * profile.length, b);
      });
    }
    vertices.push(cx + rx * lean, height, cz);
    colours.push(.8, .42, .2);
  }

  // A single closed strip of foothills fills gaps between the nearer stacks.
  const start = vertices.length / 3;
  const steps = 512;
  for (let i = 0; i < steps; i++) {
    const a = i * tau / steps;
    const d = 65 + Math.sin(9*a) * 4;
    const x = d * Math.cos(a), z = d * Math.sin(a);
    const h = 5 + 2*Math.sin(5*a) + 1.6*Math.cos(12*a) + .7*Math.sin(37*a) + random();
    vertices.push(x, -.5, z, x, h, z);
    colours.push(.28, .12, .08, .39, .21, .17);
    const bottom = start + 2*i, next = start + 2*((i+1)%steps);
    indices.push(bottom, next, bottom+1, bottom+1, next, next+1);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export default function Mesas() {
  const geometry = useMemo(sandstone, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry}>
      <meshLambertMaterial vertexColors />
    </mesh>
  );
}
