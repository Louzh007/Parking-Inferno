import { useLoader } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { getLighting, useDrivingEnvironment } from "../../../config/drivingEnvironment";
import { SCENERY_LAYER } from "../sceneLayers";
import { makeArcs } from "./backdropGeometry";

const vertex = /* glsl */ `
  varying vec2 tex;
  varying vec3 world;
  void main() {
    tex = uv;
    world = (modelMatrix * vec4(position, 1.)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
    // Mirror cameras stop at 60m. Keep distant scenery just in front of the sky.
    gl_Position.z = min(gl_Position.z, gl_Position.w * .99999);
  }`;

const fragment = /* glsl */ `
  uniform sampler2D art;
  uniform vec3 haze, light;
  uniform float windows, rain;
  varying vec2 tex;
  varying vec3 world;
  void main() {
    vec4 plate = texture2D(art, tex);
    if (plate.a < .25) discard;
    vec3 color = plate.rgb * light;
    float dist = distance(cameraPosition, world);
    float mist;
    if (tex.y > .4444) {
      float lamp = max(0., plate.a - .52) * 2.;
      color += vec3(1.6, .71, .25) * lamp * windows;
      mist = mix(.11, .29, smoothstep(20., 65., dist)) + .59 * rain;
    } else {
      mist = mix(.42, .62, smoothstep(110., 200., dist));
      mist += .14 * (1. - smoothstep(0., 5., world.y));
      mist = mix(mist, .95, rain);
    }
    gl_FragColor = vec4(mix(color, haze, mist), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export default function CoastalBackdrop() {
  const art = useLoader(THREE.TextureLoader, "./image/coast/panorama.webp");
  const geometry = useMemo(makeArcs, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const weather = useDrivingEnvironment();
  const uniforms = useMemo(() => ({
    art: { value: art },
    haze: { value: new THREE.Color() },
    light: { value: new THREE.Color() },
    windows: { value: 0 },
    rain: { value: 0 },
  }), [art]);
  useLayoutEffect(() => {
    art.colorSpace = THREE.SRGBColorSpace;
    const lighting = getLighting(weather, "coast");
    const tint = { dawn: "#ffd5c6", day: "#fffaf7", dusk: "#ecb5ab", night: "#435486" };
    uniforms.haze.value.set(lighting.haze);
    uniforms.light.value.set(tint[weather.period]).multiplyScalar(weather.rain ? .52 : 1);
    uniforms.windows.value = lighting.windows;
    uniforms.rain.value = Number(weather.rain);
  }, [art, uniforms, weather]);
  return <mesh name="coastal-panorama" geometry={geometry} layers-mask={1 << SCENERY_LAYER}>
    <shaderMaterial uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment} />
  </mesh>;
}
