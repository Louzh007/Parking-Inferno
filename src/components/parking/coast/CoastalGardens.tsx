import { useLoader } from "@react-three/fiber";
import { useLayoutEffect } from "react";
import * as THREE from "three";
import { useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { SCENERY_LAYER } from "../sceneLayers";

export default function CoastalGardens({ geometry }: { geometry: THREE.BufferGeometry }) {
  const atlas = useLoader(THREE.TextureLoader, "./image/coast/foliage.webp");
  useLayoutEffect(() => { atlas.colorSpace = THREE.SRGBColorSpace; },[atlas]);
  const {period,rain} = useDrivingEnvironment();
  const tint = { dawn: "#ffe7d7", day: "#fffdf4", dusk: "#ffdec9", night: "#52638b" };
  const light = new THREE.Color(tint[period]).multiplyScalar(rain ? .53 : 1);
  return <mesh name="coast-gardens" geometry={geometry} layers-mask={1 << SCENERY_LAYER}>
    <meshBasicMaterial color={light} map={atlas} vertexColors alphaTest={.34} side={THREE.DoubleSide} />
  </mesh>;
}
