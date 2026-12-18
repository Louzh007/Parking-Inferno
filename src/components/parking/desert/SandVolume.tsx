import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DETAIL_LAYER } from "../sceneLayers";

interface Gust {
  time: { value: number };
  density: { value: number };
  sand: { value: THREE.Color };
  sun: { value: THREE.Vector3 };
}

// A small repeating 3D value field. Hardware trilinear filtering keeps the
// same eddies continuous across all three world axes as the camera turns.
function volumeNoise() {
  const size = 32;
  let state = 427;
  const bytes = Uint8Array.from({length: size ** 3}, () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state >>> 24;
  });
  const texture = new THREE.Data3DTexture(bytes, size, size, size);
  texture.format = THREE.RedFormat;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const marchVertex = /* glsl */ `
  out vec3 ray;
  void main() {
    vec2 slope = position.xy / vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
    ray = vec3(slope,-1.) * mat3(viewMatrix);
    gl_Position = vec4(position.xy,0.,1.);
  }
`;

const marchFragment = /* glsl */ `
  uniform highp sampler3D field;
  uniform float time, density;
  uniform vec3 sun, sand;
  in vec3 ray;
  layout(location=0) out vec4 closeDust;
  layout(location=1) out vec4 middleDust;
  layout(location=2) out vec4 distantDust;

  float noiseAt(vec3 p) { return texture(field,p/32.).r-.5; }

  // Integrate extinction front-to-back. All sampling is anchored to the lot.
  // The cloud front and thinner trailing edge both travel towards +X.
  vec4 march(float start, float end, int steps, float light) {
    vec4 fog = vec4(0.);
    // Clip the integration interval to the ground before dividing it into steps.
    if (ray.y < 0.) end = min(end, -cameraPosition.y / ray.y);
    if (end <= start) return fog;
    float stride = (end-start)/float(steps);
    float opticalStep = stride * length(ray) * smoothstep(.0,.26,density);
    for (int i=0; i<steps; ++i) {
      if (fog.a > .995) break;
      float depth = start + (float(i)+.5)*stride;
      vec3 p = cameraPosition + ray*depth;
      float edge = min((time-4.28)*12.-p.x, p.x-(time-9.48)*10.);
      if (edge < -5.) continue;

      vec3 q = p - vec3(time*12.,time*.55,0.);
      float roll = noiseAt(q*vec3(.29,.62,.42));
      float swirl = noiseAt(q*vec3(.59,2.4,1.6) + vec3(roll*1.6,roll*2.1,time*.35));
      float fine = noiseAt((q-vec3(time*2.,0.,0.))*vec3(.87,9.,5.5)+swirl*1.8);
      float eddy = roll + .58*swirl + .28*fine;
      float front = smoothstep(-1.65,1.48,edge+3.65*eddy);
      float mass = front * (.19 + .65*density) * max(.16,1.+eddy*1.62);
      // Let the more distant billows show through the first metre of dust.
      float alpha = 1.-exp(-opticalStep*mass*mix(.32,1.,smoothstep(.9,4.,depth)));
      float shade = max(.15,light + 1.2*roll + 1.6*swirl + 1.45*fine - mass*.28);
      vec3 scattered = sand * shade * mix(vec3(1.1,1.12,1.27),vec3(.89,.72,.59),front);
      fog += (1.-fog.a) * vec4(scattered,1.) * alpha;
    }
    return fog;
  }

  void main() {
    vec3 dir = normalize(ray);
    float light = 1.1 + .34*dir.y + .46*pow(max(dot(dir,sun),0.),4.);
    closeDust = march(.86,4.,5,light);
    middleDust = march(4.,10.,6,light);
    distantDust = march(10.,34.,8,light);
  }
`;

// Composite the three depth ranges far-to-near against the existing depth
// buffer. The cabin stays clear and nearby cars occlude more distant dust.
const compositeVertex = /* glsl */ `
  varying vec2 coord;
  flat out int band;
  void main() {
    coord = uv;
    band = gl_InstanceID;
    float depth = band == 0 ? 10. : band == 1 ? 4. : .86;
    vec4 clip = projectionMatrix * vec4(0.,0.,-depth,1.);
    gl_Position = vec4(position.xy*clip.w,clip.zw);
  }
`;
const compositeFragment = /* glsl */ `
  varying vec2 coord;
  flat in int band;
  uniform sampler2D nearMap, middleMap, farMap;
  void main(){
    gl_FragColor = band == 0 ? texture2D(farMap,coord) :
      band == 1 ? texture2D(middleMap,coord) : texture2D(nearMap,coord);
  }
`;

export function SandVolume({ gust }: { gust: Gust }) {
  const volume = useMemo(() => {
    const field = volumeNoise();
    const buffer = new THREE.WebGLRenderTarget(1, 1, { count: 3, depthBuffer: false });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: { ...gust, field: {value:field} },
      vertexShader: marchVertex, fragmentShader: marchFragment,
      depthTest: false, depthWrite: false, toneMapped: false,
    }));
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    const [near, middle, far] = buffer.textures;
    const maps = { nearMap:{value:near}, middleMap:{value:middle}, farMap:{value:far} };
    return { field, buffer, quad, scene, maps };
  }, [gust]);
  useEffect(() => () => {
    volume.buffer.dispose();
    volume.field.dispose();
    volume.quad.geometry.dispose();
    volume.quad.material.dispose();
  }, [volume]);

  // After camera controls and the parking feed, before the main composer.
  useFrame(({ gl, camera }) => {
    if (gust.density.value <= .001) return;
    const { width, height } = gl.domElement;
    const scale = Math.min(1/3, 512/Math.max(width,height));
    volume.buffer.setSize(Math.max(1,Math.round(width*scale)), Math.max(1,Math.round(height*scale)));
    const target = gl.getRenderTarget();
    try {
      gl.setRenderTarget(volume.buffer);
      gl.render(volume.scene, camera);
    } finally {
      gl.setRenderTarget(target);
    }
  }, .6);

  return <instancedMesh args={[undefined,undefined,3]} frustumCulled={false}
    layers-mask={1 << DETAIL_LAYER} renderOrder={101}>
    <planeGeometry args={[2,2]} />
    <shaderMaterial transparent premultipliedAlpha depthWrite={false} uniforms={volume.maps}
      vertexShader={compositeVertex} fragmentShader={compositeFragment} />
  </instancedMesh>;
}
