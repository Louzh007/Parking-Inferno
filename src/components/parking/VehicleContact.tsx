import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { Mesh, type Group } from "three";
import type { VehicleConfig } from "../../config/vehicles";

/** A soft contact patch anchors dark tires on reflective asphalt, even under cloud cover. */
export function VehicleContact({ carRef, vehicle }: {
  carRef: RefObject<Group | null>;
  vehicle: VehicleConfig;
}) {
  const patch = useRef<Mesh>(null);
  const { halfLength, halfWidth, centerX } = vehicle.footprint;
  const uniforms = useMemo(() => ({ height: { value: 0 } }), []);
  useFrame(() => {
    const mesh = patch.current;
    const car = carRef.current;
    if (!mesh || !car) return;
    car.getWorldPosition(mesh.position);
    car.getWorldQuaternion(mesh.quaternion);
    mesh.translateX(centerX);
    uniforms.height.value = Math.max(0, mesh.position.y);
    mesh.position.y = .017;
  });
  return (
    <mesh ref={patch} renderOrder={1} scale={[halfLength * 2.8, 1, halfWidth * 3.4]}>
      <planeGeometry />
      <shaderMaterial uniforms={uniforms} transparent depthWrite={false}
        vertexShader={`
          varying vec2 delta;
          void main() {
            delta = position.xy * 2.;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x,0.,-position.y,1.);
          }
        `}
        fragmentShader={`
          varying vec2 delta;
          uniform float height;
          void main() {
            vec2 d = abs(delta);
            float chassis = length(max(d-vec2(.49,.31),0.));
            float tire = length((d-vec2(.45,.51))*vec2(1.8,1.));
            float a = .78*(1.-smoothstep(0.,.46,chassis));
            a += .50*(1.-smoothstep(.02,.21,tire));
            gl_FragColor = vec4(.001,.002,.003, min(.96,a)*exp(-3.*height));
          }
        `} />
    </mesh>
  );
}
