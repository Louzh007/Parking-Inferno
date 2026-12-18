import * as THREE from "three";

function hash(x: number, y: number) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(ix, iy), hash(ix + 1, iy), sx),
    THREE.MathUtils.lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), sx), sy,
  );
}

/** 一组静态小纹理供所有水泥墩共享；细孔、灰斑与淡雨痕全部本地生成。 */
function createBarrierMaterials() {
  const size = 256;
  const colorData = new Uint8Array(size * size * 4);
  const surfaceData = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const grain = hash(x, y);
      const cloud = smoothNoise(x / 37, y / 31);
      const fine = smoothNoise(x / 4, y / 4);
      const pore = Math.max(0, (grain - 0.94) / 0.06);
      const runoff = Math.max(0, smoothNoise(x / 6, 9.2) - 0.52) *
        (0.3 + smoothNoise(x / 19, y / 65)) * 47;
      const value = Math.round(179 + (cloud - 0.5) * 30 + (fine - 0.5) * 12 +
        (grain - 0.5) * 8 - pore * 43 - runoff);
      const surface = Math.round(230 + (fine - 0.5) * 19 - pore * 80);
      const i = (y * size + x) * 4;
      colorData.set([value, value - 1, value - 4, 255], i);
      surfaceData.set([surface, surface, surface, 255], i);
    }
  }
  const texture = (data: Uint8Array) => {
    const map = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    return map;
  };
  const color = texture(colorData);
  color.colorSpace = THREE.SRGBColorSpace;
  const surface = texture(surfaceData);
  return {
    concrete: new THREE.MeshStandardMaterial({
      color: "#c6c2b8", map: color, bumpMap: surface, bumpScale: 0.003,
      roughnessMap: surface, roughness: 1, metalness: 0, vertexColors: true,
    }),
    steel: new THREE.MeshStandardMaterial({ color: "#65645b", metalness: 0.55, roughness: 0.84 }),
  };
}

// 材质缓存和纹理随应用生命周期共用；单个组件卸载只释放自己的几何体。
let sharedMaterials: ReturnType<typeof createBarrierMaterials> | undefined;
export function barrierMaterials() {
  sharedMaterials ??= createBarrierMaterials();
  return sharedMaterials;
}

// 与水泥墩共用混凝土贴图。局部空间的分缝和警示漆随可推动的墙体一起移动。
export const wallMaterial = barrierMaterials().concrete.clone();
wallMaterial.vertexColors = false;
wallMaterial.onBeforeCompile = shader => {
  shader.vertexShader = "varying vec2 wallCoord;\n" + shader.vertexShader.replace(
    "#include <begin_vertex>", `
      #include <begin_vertex>
      float width = abs(normal.x) > .5 ? length(modelMatrix[2].xyz) : length(modelMatrix[0].xyz);
      wallCoord = vec2(uv.x * width, uv.y);
      vMapUv.x = wallCoord.x;
      vRoughnessMapUv.x = wallCoord.x;
      vBumpMapUv.x = wallCoord.x;
    `);
  shader.fragmentShader = "varying vec2 wallCoord;\n" + shader.fragmentShader.replace(
    "#include <map_fragment>", `
      #include <map_fragment>
      float seam = abs(fract(wallCoord.x * .5 + .5) - .5);
      float y = wallCoord.y;
      float band = smoothstep(.68,.7,y) * (1.-smoothstep(.84,.86,y));
      float stripe = smoothstep(.46,.50,fract(wallCoord.x * 2.2 - y * 1.6));
      vec3 marking = mix(vec3(.09,.095,.11), vec3(2.55,1.46,.19), stripe);
      diffuseColor.rgb *= mix(vec3(1.),marking,band);
      diffuseColor.rgb *= (.73+.27*smoothstep(.0,.012,seam))*(.62+.38*smoothstep(0.,.23,y));
    `);
};
