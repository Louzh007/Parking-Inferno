import * as THREE from "three";

// 五条凸棱、五条凹谷和一圈窄倒角。每个切面独立法线，避免平滑插值抹掉棱线。
export function createStarCrystal() {
  const positions: number[] = [];
  const coords: number[] = [];
  function point(index: number, radius: number, height: number, edge: number) {
    const a = Math.PI / 2 + index * Math.PI / 5;
    const r = radius * (index % 2 ? .166 : .374);
    positions.push(Math.cos(a) * r, Math.sin(a) * r, height);
    coords.push(radius, edge);
  }
  for (const side of [1, -1]) {
    for (let i = 0; i < 10; i++) {
      const j = i + side;
      const facet = (n: number) => point(n, .95, side * (n % 2 ? .027 : .045), 0);
      const rim = (n: number) => point(n, 1, 0, 1);
      point(i, 0, side * .145, 0);
      facet(i); facet(j);
      facet(i); rim(i); rim(j);
      facet(i); rim(j); facet(j);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(coords, 2));
  geometry.computeVertexNormals();
  return geometry;
}

// 每个视角单独计算朝向，俯视、后视镜和驾驶视角都能看到完整的星形。
const vertex = /* glsl */ `
  uniform float time, burst;
  varying vec2 vUv;
  varying float depth;
  void project(vec3 p) {
    depth = -p.z;
    vUv = uv;
    gl_Position = projectionMatrix * vec4(p, 1.);
  }
`;
const fragment = /* glsl */ `
  uniform float time, burst;
  varying vec2 vUv;
  varying float depth;
  #include <fog_pars_fragment>
  void outputLight(vec3 rgb, float alpha) {
    #ifdef USE_FOG
      alpha *= 1. - smoothstep(fogNear, fogFar, depth);
    #endif
    gl_FragColor = vec4(rgb, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const crystalVertex = vertex + /* glsl */ `
  varying vec3 facet, local;
  void main() {
    facet = normalize(mat3(modelMatrix) * normal);
    local = position;
    project(modelViewMatrix[3].xyz + mat3(modelMatrix) * position);
  }
`;

// 用切面反射、边缘透光和背面叠色模拟金色玻璃，省去全场景折射缓冲。
export const crystalFragment = fragment + /* glsl */ `
  varying vec3 facet, local;
  void main() {
    vec3 n = normalize(facet);
    vec3 ray = reflect(vec3(0., 0., -1.), n);
    float light = .5 + .5 * dot(ray, normalize(vec3(-.54, .85, .15)));
    float fresnel = pow(1. - abs(n.z), 2.);
    float edge = smoothstep(.937, .995, vUv.x);
    float core = exp(-vUv.x * 9.);
    float stripe = local.x + .44 * local.y + .17 * ray.x - .63 * sin(time * 1.25);
    float flash = exp(-210. * stripe * stripe);
    float gleam = pow(max(0., dot(ray, normalize(vec3(-.55, .82, .18)))), 12.);
    vec3 amber = vec3(.64, .125, .002);
    vec3 gold = vec3(2.86, 1.39, .055);
    vec3 whiteGold = vec3(1., .84, .28);
    vec3 color = mix(amber, gold, light * light);
    // 在凸棱上留一条窄高光，亮暗面之间保留琥珀色。
    float ridge = abs(sin(5. * atan(local.x, local.y))) * length(local.xy);
    float shine = exp(-ridge * 86.);
    color *= (.62 + .50 * vUv.x);
    color += whiteGold * (gleam * 1.35 + flash * .66 + core * 5. + shine * .87);
    color += vec3(1., .59, .069) * (edge * 2.65 + fresnel * .46);
    float alpha = .48 + light * .17 + edge * .33 + flash * .10;
    if (!gl_FrontFacing) {
      color *= vec3(.61, .39, .19);
      alpha *= .77;
    }
    outputLight(color, min(alpha, 1.) * (1. - burst * burst));
  }
`;

export const ringVertex = vertex + /* glsl */ `
  void main() {
    project((modelViewMatrix * vec4(position, 1.)).xyz);
  }
`;
export const ringFragment = fragment + /* glsl */ `
  void main() {
    vec2 p = vUv * 2. - 1.;
    float r = length(p);
    float d = abs(r - .52 - burst * .33);
    float w = max(.014, fwidth(r) * .58);
    float line = (1. - smoothstep(.0, 1.65 * w, d)) * (.014 / w);
    float glint = pow(abs(dot(p / max(.001, r), vec2(cos(time*1.6),sin(time*1.6)))), 16.);
    vec3 halo = vec3(1., .34, .014) * (.94 * exp(-d * 13.) + .21 * exp(-r*r*4.));
    vec3 rim = vec3(4.3, 2.48, .52) * line * (1. + glint);
    outputLight(halo + rim, (.91 + .09*sin(time*3.)) * (1. - burst));
  }
`;

export const auraVertex = vertex + /* glsl */ `
  void main() {
    project(modelViewMatrix[3].xyz + position);
  }
`;
export const auraFragment = fragment + /* glsl */ `
  void main() {
    vec2 p = vUv * 2. - 1.;
    float halo = pow(max(0., 1. - length(p)), 3.);
    // 倾斜的短弧光带，随星屑环绕，在晶体后方渐隐。
    vec2 orbit = mat2(.93, -.37, .37, .93) * p;
    orbit.y *= 2.95;
    float r = length(orbit);
    float w = max(.008, fwidth(r) * .5);
    float trail = .5 + .5 * dot(orbit / max(r, .001), vec2(cos(time*1.7),sin(time*1.7)));
    float arc = (1. - smoothstep(0., w * 1.7, abs(r-.51))) * (.008 / w);
    float glow = halo * (.84 + .14*sin(time*3.) + burst*2.);
    vec3 light = vec3(1., .4, .015) * glow + vec3(2., 1., .19) * arc * trail * trail;
    outputLight(light, 1. - burst);
  }
`;

// 全部光点合并绘制，实例编号决定轨迹和闪烁相位。
export const sparkleVertex = vertex + /* glsl */ `
  varying float intensity;
  void main() {
    float id = float(gl_InstanceID);
    float seed = fract(id * .618034);
    float cycle = fract(id * .327 + time * (.31 + .23 * seed));
    float a = id * 2.4 + time * (.67 + .57 * seed);
    float radius = .29 + .26 * fract(id * .413);
    vec3 offset = vec3(radius * cos(a), (cycle - .5) * .98, radius * sin(a));
    vec3 p = modelViewMatrix[3].xyz + mat3(viewMatrix) * offset;
    float flare = pow(.5 + .5 * sin(time * 4.1 + id * 12.3), 4.);
    intensity = sin(cycle * 3.14159) * (.37 + flare) * (1. - burst);
    p += vec3(cos(id*2.4), sin(id*2.4), seed-.5) * burst * (.43 + seed*.34);
    p.xy += position.xy * (.062 + .11 * flare + .055*burst) * (.7 + seed);
    project(p);
  }
`;
export const sparkleFragment = fragment + /* glsl */ `
  varying float intensity;
  void main() {
    vec2 p = abs(2. * vUv - 1.);
    float r = length(p);
    float rays = pow(max(0., 1. - r), 2.) * exp(-65. * min(p.x, p.y));
    float core = exp(-r*r*56.);
    vec3 color = vec3(6.5, 4.1, 1.42) * (core + .8*rays) + vec3(1., .42, .08) * exp(-r*r*6.);
    outputLight(color, intensity);
  }
`;
