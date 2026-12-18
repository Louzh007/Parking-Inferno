import { Group, Mesh, MeshStandardMaterial, SpotLight, Vector4, type Object3D } from "three";
import type { KeyPressedState } from "./state";

// Both sides of each lamp are one mesh, including on the YU7. Split its
// emission in vehicle space so the lenses follow suspension without extra draws.
function bindLens(mesh: Mesh, material: MeshStandardMaterial, signals: Vector4) {
  const front = material.name === "dadeng";
  const toVehicle = mesh.matrixWorld.clone();
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const bounds = mesh.geometry.boundingBox!.clone().applyMatrix4(toVehicle);
  const width = Math.max(Math.abs(bounds.max.z), Math.abs(bounds.min.z));
  material.emissive.setRGB(0, 0, 0);
  if (!front) {
    // The Ultra exports both the emitter and its cover as transparent.
    // Draw the emitter first so the cover never occludes it via depth writes.
    material.transparent = false;
    material.opacity = 1;
    material.color.setRGB(0.48, 0.004, 0.002);
  }

  material.customProgramCacheKey = () => "vehicle-lens-v1";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lensToVehicle = { value: toVehicle };
    shader.uniforms.lensHalfWidth = { value: width };
    shader.uniforms.lampSignals = { value: signals };
    shader.vertexShader = /* glsl */ `
      uniform mat4 lensToVehicle;
      uniform float lensHalfWidth;
      varying vec3 vLens;
    ` + shader.vertexShader.replace("#include <begin_vertex>", /* glsl */ `
      #include <begin_vertex>
      vLens = (lensToVehicle * vec4(position, 1.0)).xyz;
      vLens.z /= lensHalfWidth;
    `);
    shader.fragmentShader = /* glsl */ `
      uniform vec4 lampSignals;
      varying vec3 vLens;
    ` + shader.fragmentShader.replace("#include <emissivemap_fragment>", /* glsl */ `
      #include <emissivemap_fragment>
      bool headlamp = vLens.x > 0.0;
      float lateral = abs(vLens.z);
      // Leave the low bumper reflectors passive.
      if (vLens.y > 0.28) {
        if (lampSignals.w * vLens.z > (headlamp ? 0.82 : 0.72)) {
          totalEmissiveRadiance = vec3(13.0, 2.2, 0.015);
        } else if (headlamp) {
          totalEmissiveRadiance = vec3(0.83, 0.92, 1.0) * lampSignals.x;
        } else if (lampSignals.z > 0.0 && lateral > 0.47 && lateral < 0.67) {
          totalEmissiveRadiance = vec3(10.0, 11.0, 12.0);
        } else {
          totalEmissiveRadiance = vec3(1.0, 0.003, 0.001) * lampSignals.y;
        }
      }
    `);
  };
  return bounds;
}

/** Call on the unmounted clone, before its world matrices include the spawn pose. */
export function createVehicleLights(scene: Object3D) {
  const beams = new Group();
  const signals = new Vector4();
  const headlights: SpotLight[] = [];
  const rear = new SpotLight(0xff1810, 0, 2.2, 1.05, 0.85, 1);
  scene.updateMatrixWorld(true);
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!(material instanceof MeshStandardMaterial)) continue;
      if (material.name !== "dadeng" && material.name !== "Car_backlight") continue;
      const { min, max } = bindLens(node, material, signals);
      if (material.name === "dadeng") {
        for (const side of [-1, 1]) {
          const light = new SpotLight(0xe4efff, 0, 8, 0.5, 0.8, 1.15);
          light.position.set(max.x + 0.05, (min.y + max.y) / 2, side * max.z * 0.8);
          light.target.position.set(max.x + 4, 0, side * 0.64);
          headlights.push(light);
          beams.add(light, light.target);
        }
      } else {
        rear.position.set(min.x - 0.04, max.y - 0.035, 0);
        rear.target.position.set(min.x - 0.85, 0, 0);
        beams.add(rear, rear.target);
      }
    }
  });

  let turn = 0;
  let turnTime = 0;
  function update(
    keys: KeyPressedState,
    speed: number,
    lowBeam: boolean,
    delta: number,
    selectedGear?: "D" | "R" | null,
    steerInput?: number | null,
  ) {
    // Opposing the current direction brakes first. S only selects reverse
    // once the vehicle has stopped, just like the cockpit reverse camera.
    const braking = (keys.w && keys.s) || (speed > 0 && keys.s) || (speed < 0 && keys.w);
    const reversing = speed < 0 || (speed === 0 && (selectedGear === "R" || (keys.s && !keys.w)));
    const steering =
      steerInput !== null && steerInput !== undefined
        ? (steerInput < -0.28 ? 1 : steerInput > 0.28 ? -1 : 0)
        : Number(keys.d) - Number(keys.a);
    turnTime = steering === turn ? turnTime + delta : 0;
    turn = steering;
    signals.set(
      lowBeam ? 14 : 1.6,
      braking ? 12 : lowBeam ? 2.4 : 0.5,
      Number(reversing),
      turnTime % 0.72 < 0.36 ? turn : 0,
    );

    // Keep light counts constant to avoid recompiling scene shaders on gear changes.
    for (const light of headlights) light.intensity = lowBeam ? 15 : 0;
    rear.color.setHex(reversing ? 0xe4efff : 0xff1810);
    rear.intensity = reversing ? 2.4 : braking ? 3 : lowBeam ? 0.42 : 0;
  }

  return { beams, update };
}
