import { lazy, useLayoutEffect, useMemo, type RefObject } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { getLighting, useDrivingEnvironment } from "../../config/drivingEnvironment";
import type { GameLevel } from "../../config/gameLevels";
import { roofMask, updateRainShelter } from "./rainShelter";
import { scenery } from "./levelAssets";
import ParkingDistrict from "./ParkingDistrict";

import { SCENERY_LAYER, DETAIL_LAYER } from "./sceneLayers";
const Iceland = lazy(scenery.iceland);
const Garage = lazy(scenery.garage);
const Carrier = lazy(scenery.carrier);
const RoofSite = lazy(scenery.roof);
const CherryCoast = lazy(scenery.coast);
const DesertRoad = lazy(scenery.desert);

const skyVertex = /* glsl */ `
  varying vec3 ray;
  void main() {
    ray = position;
    // Discard translation so the mirrors see the same horizon as the main view.
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
    gl_Position = clip.xyww;
  }
`;

const skyFragment = /* glsl */ `
  varying vec3 ray;
  uniform vec3 sun, zenith, horizon, tint, haze;
  uniform float rain, night, time, dust;
  uniform sampler2D cumulus;
  uniform bool coastalDay;

  float hash(vec2 p) {
    vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(cell),hash(cell+vec2(1,0)),f.x),
               mix(hash(cell+vec2(0,1)),hash(cell+vec2(1,1)),f.x),f.y);
  }
  void main() {
    vec3 d = normalize(ray);
    float h = max(0., d.y);
    float falloff = coastalDay ? 13. : 4.6;
    vec3 col = mix(zenith, horizon, exp(-falloff*h));
    float dist = length(d-sun);
    vec3 glow = tint * (1.-rain) * mix(1.,.18,night);
    col += glow * (1.8*exp(-12.*dist) + .35*exp(-3.*dist));
    col += glow * 16. * (1.-smoothstep(.022,.024,dist));
    if (night > 0. && rain < .5) {
      vec2 stars = d.xz * 225. / (h+1.);
      float star = smoothstep(.994,1.,hash(floor(stars)));
      col += star * (1.-smoothstep(.02,.24,length(fract(stars)-.5))) * smoothstep(.05,.42,h);
    }
    if (coastalDay) {
      // A prelit 360° strip, sampled at the same angle from every camera.
      // The two cloud banks flank the open water in the parking cutscene.
      col *= vec3(.57, 1.04, 1.55);
      vec2 uv = vec2(.5 + atan(d.x, -d.z)/6.283185 - time*.000064,
                     asin(h) * 3584./(6.283185 * 252.));
      vec4 packedCloud = texture2D(cumulus, uv);
      float cover = packedCloud.a * smoothstep(.0,.064,h) * (1.-smoothstep(.32,.41,h));
      vec3 cloud = mix(vec3(.48,.73,1.14), vec3(2.75,2.81,2.98), packedCloud.r);
      col = mix(col, cloud, cover);
    } else {
      vec2 p = d.xz * vec2(2.1,3.5) / (h+.08) + vec2(time*.009,0.);
      float f = 0.;
      float weight = .52;
      for(int octave=0; octave<5; octave++){
        f += weight*noise(p);
        p = mat2(1.64,1.24,-1.24,1.64)*p + 13.1;
        weight *= .5;
      }
      float cover = smoothstep(.46-rain*.23,.76,f)*smoothstep(0.,.12,h);
      vec3 cloud = mix(horizon, tint, .48) * mix(1.18,.085,night);
      cloud *= mix(1.,.55,rain) * (1.25-.65*f);
      col = mix(col, cloud, cover);
    }
    col = mix(haze, col, smoothstep(-.04,.065,d.y));
    gl_FragColor = vec4(mix(col,haze,dust),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function CoastSky() {
  const clouds = useLoader(THREE.TextureLoader, "./image/coast/cumulus.webp");
  useLayoutEffect(() => {
    clouds.wrapS = THREE.RepeatWrapping;
  }, [clouds]);
  return <Sky theme="coast" clouds={clouds} />;
}

function Sky({ theme, clouds }: { theme: GameLevel["theme"]; clouds?: THREE.Texture }) {
  const { period, rain } = useDrivingEnvironment();
  // Three caches uniform references after linking. Update those objects in place.
  const uniforms = useMemo(() => ({
    dust: { value: 0 }, cumulus: { value: clouds ?? null }, coastalDay: { value: !!clouds },
    sun: { value: new THREE.Vector3() },
    zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
    tint: { value: new THREE.Color() }, haze: { value: new THREE.Color() },
    rain: { value: 0 }, night: { value: 0 }, time: { value: 0 },
  }), [clouds]);
  useLayoutEffect(() => {
    const light = getLighting({ period, rain }, theme);
    uniforms.sun.value.set(...light.sun).normalize();
    uniforms.zenith.value.set(light.sky);
    uniforms.horizon.value.set(light.horizon);
    uniforms.tint.value.set(light.key);
    uniforms.haze.value.set(light.haze);
    uniforms.rain.value = Number(rain);
    uniforms.night.value = Number(period === "night");
  }, [uniforms, period, rain, theme]);
  useFrame(({ clock, scene }, delta) => {
    // The sky shader bypasses Three fog, so fade the horizon into the same sand.
    if (theme === "desert" && scene.fog instanceof THREE.Fog) {
      uniforms.haze.value.copy(scene.fog.color);
      uniforms.dust.value = 1 - THREE.MathUtils.smoothstep(scene.fog.far, 2, 55);
    } else uniforms.dust.value = 0;
    uniforms.time.value = clouds ? uniforms.time.value + delta : clock.elapsedTime;
  });
  return (
    <mesh layers-mask={1 << SCENERY_LAYER} frustumCulled={false} renderOrder={100}>
      <boxGeometry />
      <shaderMaterial side={THREE.BackSide} depthWrite={false} uniforms={uniforms}
        vertexShader={skyVertex} fragmentShader={skyFragment} />
    </mesh>
  );
}

const rainVertex = /* glsl */ `
  uniform float time;
  uniform vec3 car;
  uniform sampler2D roofs;
  attribute float tail;
  varying float opacity;
  void main() {
    float speed = 5.7 + position.y * .24;
    vec3 p = position + vec3(.62,-speed,.18) * time;
    p.y = mod(p.y,12.);
    // Keep particles fixed in the world while recycling them beyond the fade radius.
    p.xz = mod(p.xz-car.xz+14.,28.)-14.+car.xz;
    float roof = texture2D(roofs, p.xz / 64. + .5).r * 16.;
    vec3 local = p-car;
    float shelter = max(roof, (length(local.xz)<1.26 ? car.y+.83 : 0.));
    float depth = distance(cameraPosition, p);
    opacity = smoothstep(shelter,shelter+.06,p.y)
        * smoothstep(.5,1.5,depth) * (1.-smoothstep(5.,14.,length(local.xz)))
        * (1.-smoothstep(9.,12.,p.y)) * mix(.22,.012,tail);
    p += vec3(-.62,speed,-.18) * .018 * tail;
    gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
  }
`;

function Rain({ carRef }: { carRef: RefObject<THREE.Group | null> }) {
  const { points, tails, uniforms } = useMemo(() => {
    const count = 7400;
    const points = new Float32Array(count * 6);
    const tails = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const offset = i * 6;
      points[offset] = points[offset+3] = Math.random()*28;
      points[offset+1] = points[offset+4] = Math.random()*12;
      points[offset+2] = points[offset+5] = Math.random()*28;
      tails[i*2+1] = 1;
    }
    return { points, tails, uniforms: {
      time: { value: 0 }, car: { value: new THREE.Vector3() }, roofs: roofMask,
    } };
  }, []);
  useFrame(({ clock }) => {
    uniforms.time.value = clock.elapsedTime;
    carRef.current?.getWorldPosition(uniforms.car.value);
  });
  return (
    <lineSegments layers-mask={1 << DETAIL_LAYER} frustumCulled={false} renderOrder={5}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[points, 3]} />
        <bufferAttribute attach="attributes-tail" args={[tails, 1]} />
      </bufferGeometry>
      <shaderMaterial transparent depthWrite={false} uniforms={uniforms}
        vertexShader={rainVertex} fragmentShader={`
          varying float opacity;
          void main() { gl_FragColor = vec4(.55,.68,.85,opacity); }
        `} />
    </lineSegments>
  );
}

export default function DrivingAtmosphere({ level, carRef, clock, flight, hoists, celebrating }: {
  flight: RefObject<import("../../config/drivingChallenges").DeckFlight>;
  hoists: RefObject<import("../../config/roofLayout").Hoists>;
  clock: RefObject<number>;
  celebrating: boolean;
  level: GameLevel;
  carRef: RefObject<THREE.Group | null>;
}) {
  const weather = useDrivingEnvironment();
  const lighting = getLighting(weather, level.theme);
  const camera = useThree(state => state.camera);
  useLayoutEffect(() => {
    const mask = camera.layers.mask;
    camera.layers.enable(SCENERY_LAYER);
    camera.layers.enable(DETAIL_LAYER);
    return () => { camera.layers.mask = mask; };
  }, [camera]);
  useLayoutEffect(() => {
    updateRainShelter(level);
    return () => updateRainShelter();
  }, [level]);
  return (
    <>
      <fog attach="fog" args={[lighting.haze, weather.rain ? 8 : 14, lighting.distance]} />
      {level.theme === "coast" && weather.period === "day" && !weather.rain
        ? <CoastSky />
        : level.theme !== "garage" && <Sky theme={level.theme} />}
      {level.theme === "iceland" ? <Iceland /> : level.theme === "garage" ? <Garage level={level} />
        : level.theme === "carrier" ? <Carrier clock={clock} flight={flight} carRef={carRef} /> : level.theme === "roof" ? <RoofSite hoists={hoists} /> : level.theme === "coast" ? <CherryCoast celebrating={celebrating} /> : level.theme === "desert"
        ? <DesertRoad clock={clock} carRef={carRef} />
        : <ParkingDistrict district={level.districtLot} radius={(level.boundary?.size ?? 40) * .5} />}
      {weather.rain && level.theme !== "garage" && <Rain carRef={carRef} />}
    </>
  );
}
