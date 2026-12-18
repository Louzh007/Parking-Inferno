import { useEffect, useLayoutEffect, useMemo } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import { useGLTF, type CameraControlsImpl } from "@react-three/drei";
import * as THREE from "three";

import { trees } from "./treeLayout";
import { DETAIL_LAYER } from "../sceneLayers";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Quaternius MapleTree_4 has 216 individually unwrapped leaf cards.
// Bake variation once into two batches so the wind uses continuous world coordinates.
function grove(trunk: THREE.BufferGeometry, canopy: THREE.BufferGeometry) {
  const branches: THREE.BufferGeometry[] = [], flowers: THREE.BufferGeometry[] = [];
  let seed = 4249;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const [x, z] of trees) {
    const width = 1.07 + random() * .19;
    const height = z < -11 && Math.abs(x) < 2 ? .82 : .91 + random() * .14;
    const transform = new THREE.Matrix4().makeRotationY(random() * 2 * Math.PI)
      .scale(new THREE.Vector3(width, height, width)).setPosition(x, -.03, z);
    const wood = trunk.clone();
    const stems = wood.attributes.position;
    // Pull exposed maple tips inside the shorter sprays of cherry flowers.
    for (let i = 0; i < stems.count; ++i) {
      const y = stems.getY(i);
      const taper = THREE.MathUtils.smoothstep(y, 1.6, 3.6);
      stems.setXYZ(i, stems.getX(i)*(1-.14*taper), y-.35*taper, stems.getZ(i)*(1-.14*taper));
    }
    wood.computeVertexNormals();
    branches.push(wood.applyMatrix4(transform));
    const crown = canopy.clone();
    const { position, uv, normal } = crown.attributes;
    const tint = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
    const point = new THREE.Vector3(), center = new THREE.Vector3();
    for (let i = 0; i < position.count; i += 4) {
      const tile = Math.floor(random() * 4);
      const blush = .53 + random() * .32;
      center.set(0,0,0);
      for (let j = i; j < i+4; j++) center.add(point.fromBufferAttribute(position, j));
      center.multiplyScalar(.25);
      const scale = 1.16 + random() * .39;
      const drape = .13 * Math.sin(4*center.x + center.z) + .105 * Math.cos(5*center.z);
      const shade = .68 + .35 * THREE.MathUtils.smoothstep(center.y, 1.6, 3.9);
      for (let j = i; j < i+4; j++) {
        point.fromBufferAttribute(position,j).sub(center).multiplyScalar(scale).add(center);
        position.setXYZ(j, point.x, point.y + drape, point.z);
        // Soft radial normals keep light continuous across intersecting sprays.
        point.y = .5 + .7 * (point.y - 2.5);
        point.normalize();
        normal.setXYZ(j, point.x, point.y, point.z);
        uv.setXY(j, (tile%2 + uv.getX(j))*.5, (Math.floor(tile/2) + 1 - uv.getY(j))*.5);
        tint.setXYZ(j, shade * 1.23, shade * blush, shade * (.12 + blush));
      }
    }
    crown.setAttribute("color", tint);
    flowers.push(crown.applyMatrix4(transform));
  }
  const limbs = mergeGeometries(branches)!;
  const crown = mergeGeometries(flowers)!;
  for (const g of [...branches,...flowers]) g.dispose();
  return { limbs, crown };
}

export default function Sakura() {
  const { nodes } = useGLTF("./image/coast/maple.glb");
  const map = useLoader(THREE.TextureLoader, "./image/coast/blossoms.webp");
  const { limbs, crown } = useMemo(() => grove(
    (nodes.Trunk as THREE.Mesh).geometry, (nodes.Crown as THREE.Mesh).geometry
  ), [nodes]);
  useLayoutEffect(() => { map.colorSpace = THREE.SRGBColorSpace; }, [map]);
  const time = useMemo(() => new THREE.Uniform(0), []);
  const carDepth = useMemo(() => new THREE.Uniform(0), []);
  useEffect(() => () => {
    limbs.dispose();
    crown.dispose();
  }, [limbs,crown]);
  useFrame(({ controls, clock }) => {
    time.value = clock.elapsedTime;
    const orbit = controls as CameraControlsImpl | null;
    carDepth.value = orbit?.enabled ? orbit.distance : 0;
  });
  // Cut away only the foreground portions between the orbit lens and the car.
  // Depth materials still cast the full tree shadow onto the promenade.
  const bend = useMemo(() => (shader: THREE.WebGLProgramParametersWithUniforms) => {
    shader.uniforms.treeTime = time;
    shader.uniforms.carDepth = carDepth;
    shader.vertexShader = "varying vec3 treePoint; uniform float treeTime;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      treePoint = position;
      float phase = position.x * 1.3 + position.z * .96;
      transformed.x += smoothstep(1.2,4.,position.y) *
        (.039*sin(phase+treeTime*1.5)+.014*sin(phase*2.+treeTime*3.1));
    `);
    shader.fragmentShader = "varying vec3 treePoint; uniform float carDepth;\n" + shader.fragmentShader
      .replace("#include <clipping_planes_fragment>",`
        #include <clipping_planes_fragment>
        if (vViewPosition.z < carDepth &&
          (vViewPosition.z < 1. || length(vViewPosition.xy) < 1.2 + vViewPosition.z*.15)) discard;
      `)
      .replace("#include <normal_fragment_begin>", `
        #include <normal_fragment_begin>
        #ifdef DOUBLE_SIDED
          normal *= faceDirection;
        #endif
      `)
      .replace("#include <opaque_fragment>", `
        #ifdef DOUBLE_SIDED
          outgoingLight += diffuseColor.rgb * ambientLightColor * 1.98;
        #else
          // Short horizontal lenticels on the bark with elongated vertical fissures.
          vec2 bark = treePoint.xz * 43. + 1.45 * sin(treePoint.y * 3. + treePoint.zx);
          float groove = sin(bark.x) * sin(1.9 * bark.y);
          float fleck = fract(sin(dot(floor(treePoint * vec3(14.,106.,14.)),vec3(7.2,3.7,14.9))) * 312.5);
          outgoingLight += diffuseColor.rgb * ambientLightColor * .8;
          outgoingLight *= .91 + .29 * groove + step(.95,fleck)*.74;
        #endif
        #include <opaque_fragment>
      `);
  }, [time,carDepth]);
  return <group name="coast-sakura">
    <mesh layers-mask={1 << DETAIL_LAYER} geometry={limbs} castShadow receiveShadow>
      <meshLambertMaterial color="#66463d" onBeforeCompile={bend} />
    </mesh>
    <mesh layers-mask={1 << DETAIL_LAYER} geometry={crown} castShadow>
      <meshLambertMaterial vertexColors map={map} alphaTest={.27} side={THREE.DoubleSide}
        onBeforeCompile={bend} />
    </mesh>
  </group>;
}
