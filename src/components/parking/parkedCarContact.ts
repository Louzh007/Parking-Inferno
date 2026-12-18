import { Box3, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type Object3D } from "three";

const templates = new WeakMap<Object3D, Mesh>();

/** 原始车模以米计，Y 向上、车头 +Z。每款车只计算一次轮距和前后轴位置。 */
export function parkedCarContact(model: Object3D): Mesh {
  const cached = templates.get(model);
  if (cached) {
    const patch = cached.clone();
    patch.raycast = cached.raycast;
    return patch;
  }

  const size = new Box3().setFromObject(model).getSize(new Vector3());
  const front = new Vector3(size.x * .39, 0, size.z * .31);
  const rear = new Vector3(front.x, 0, -front.z);
  model.traverse((part) => {
    if (!(part instanceof Mesh) || !/^passenger_wheel_/i.test(part.material.name)) return;
    // 取同侧两只轮胎最低一圈顶点的包围盒，兼容前后轮距不同的车型。
    const vertices = part.geometry.getAttribute("position");
    const vertex = new Vector3();
    const frontPatch = new Box3();
    const rearPatch = new Box3();
    for (let i = 0; i < vertices.count; i++) {
      vertex.fromBufferAttribute(vertices, i);
      if (vertex.x < 0 || vertex.y > .03) continue;
      (vertex.z > 0 ? frontPatch : rearPatch).expandByPoint(vertex);
    }
    if (!frontPatch.isEmpty()) frontPatch.getCenter(front);
    if (!rearPatch.isEmpty()) rearPatch.getCenter(rear);
  });

  const geometry = new PlaneGeometry(size.x + 1, size.z + 1).rotateX(-Math.PI / 2);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      footprint: { value: [size.x / 2, size.z / 2] },
      wheels: { value: [front.x, front.z, rear.x, rear.z] },
    },
    vertexShader: `
      varying vec2 p;
      varying float visibility;
      void main() {
        p = position.xz;
        vec4 world = modelMatrix * vec4(position, 1.);
        // 碰撞抬起车身时让接触阴影留在地面并淡出。
        visibility = 1. - smoothstep(.015, .42, abs(world.y));
        world.y = .006;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      varying vec2 p;
      varying float visibility;
      uniform vec2 footprint;
      uniform vec4 wheels;
      void main() {
        vec2 edge = abs(p) - footprint + vec2(.49, .52);
        float chassis = 1. - smoothstep(.02, .73, length(max(edge, 0.)));
        vec2 tire = vec2(abs(p.x), p.y) - (p.y > 0. ? wheels.xy : wheels.zw);
        float contact = 1. - smoothstep(.04, .31, length(tire * vec2(1., .84)));
        float shade = min(.85, .56 * chassis + .50 * contact);
        gl_FragColor = vec4(.002, .002, .003, shade * visibility);
      }`,
  });
  const patch = new Mesh(geometry, material);
  patch.userData.contactShadow = true;
  patch.renderOrder = 1;
  patch.raycast = () => {};
  templates.set(model, patch);
  return patch;
}
