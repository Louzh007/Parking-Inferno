import * as THREE from "three";

export function createCoastCarLights(model: THREE.Object3D) {
  const signals = new THREE.Vector4();
  const cleanups: (() => void)[] = [];
  model.traverse(part => {
    if (!(part instanceof THREE.Mesh) || part.material.name !== "passenger_optics") return;
    // 同款停放车辆共用原材质，只有出库车辆需要独立灯光。
    const original = part.material;
    const lens: THREE.MeshStandardMaterial = original.clone();
    part.material = lens;
    cleanups.push(() => {
      part.material = original;
      lens.dispose();
    });
    lens.onBeforeCompile = shader => {
      shader.uniforms.coastSignals = { value: signals };
      shader.vertexShader = "varying vec3 lampPos;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>", "#include <begin_vertex>\nlampPos = position;");
      // 模型车头朝 +Z。sedan 的倒车灯位于尾灯内侧，compact 的侧灯与前转向灯在 z < 1.5。
      shader.fragmentShader = "varying vec3 lampPos; uniform vec4 coastSignals;\n" +
        shader.fragmentShader.replace("#include <emissivemap_fragment>", `
          #include <emissivemap_fragment>
          bool tail = lampPos.z < 0.;
          bool reverseLight = lampPos.z < -2.3 && abs(lampPos.x) < .54 && lampPos.y < .775;
          bool indicator = tail ? lampPos.y > .79 :
            (lampPos.z < 1.5 || (abs(lampPos.x) > .74 && lampPos.y > .63));
          if (indicator && lampPos.x * coastSignals.x > 0.) {
            totalEmissiveRadiance = vec3(17., 6., .02);
          } else if (reverseLight && coastSignals.y > 0.) {
            totalEmissiveRadiance = vec3(12., 13., 15.);
          } else if (lampPos.z > 1.5 && coastSignals.w > 0.) {
            totalEmissiveRadiance = vec3(6., 6., 5.);
          } else if (tail && !reverseLight && coastSignals.z > 0.) {
            totalEmissiveRadiance = vec3(14., .08, .03);
          }
        `);
    };
  });
  return {
    update(reverse: boolean, turn: -1 | 0 | 1, braking: boolean, time: number) {
      signals.set(time % .68 < .34 ? turn : 0, Number(reverse), Number(braking), Number(turn !== 0));
    },
    dispose() {
      cleanups.forEach(restore => restore());
    },
  };
}
