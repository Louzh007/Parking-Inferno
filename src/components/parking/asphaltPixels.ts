/** 按项目半比例车辆尺度（车长约 2.4 单位）标定：中灰干燥风化沥青 + 细网状龟裂 + 轮胎印 + 柔和油渍微反光。 */
export const PARKING_ASPHALT = {
  detailWorldSize: 3.1,
  weatherWorldSize: 24,
  detailResolution: 512,
  weatherResolution: 1024,
  dampStrength: 0.36,
} as const;

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const lerp = (a: number, b: number, t: number) => (1-t)*a + t*b;
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function randomGenerator(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** 周期插值噪声；首尾连续，不依赖图片、Canvas 或逐帧噪声计算。 */
function noiseGrid(cells: number, random: () => number) {
  const data = Float32Array.from({ length: cells * cells }, random);
  return (u: number, v: number) => {
    const px = u * cells;
    const py = v * cells;
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const fx = smooth(0, 1, px - ix);
    const fy = smooth(0, 1, py - iy);
    const at = (x: number, y: number) => data[((y + cells) % cells) * cells + (x + cells) % cells];
    return lerp(
      lerp(at(ix, iy), at(ix + 1, iy), fx),
      lerp(at(ix, iy + 1), at(ix + 1, iy + 1), fx), fy,
    );
  };
}

function createAggregate() {
  const size = PARKING_ASPHALT.detailResolution;
  const random = randomGenerator(0x61737068);
  const low = noiseGrid(48, random);
  const mid = noiseGrid(190, random);
  const height = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4);
  const roughness = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const n = mid(x / size, y / size);
      const grain = random();
      // 小块石英、玄武岩骨料和暗色胶结料。留出亮度跨度，让俯视降采样后仍能读出颗粒。
      const stone = smooth(0.62, 0.84, n * 0.53 + grain * 0.47);
      const value = 48 + low(x / size, y / size) * 13 + grain * 17 + n * 9 + stone * 16;
      height[i] = n * 0.55 + grain * 0.26 + stone * 0.13;
      color.set([value, value, value * 0.99, 255], i * 4);
      const r = 221 + grain * 23 - stone * 17;
      roughness.set([r, r, r, 255], i * 4);
    }
  }
  const at = (x: number, y: number) => height[((y + size) % size) * size + (x + size) % size];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * 1.25;
      const dy = (at(x, y - 1) - at(x, y + 1)) * 1.25;
      const length = Math.hypot(dx, dy, 1);
      normal.set([(dx / length * 0.5 + 0.5) * 255,
        (dy / length * 0.5 + 0.5) * 255, (1 / length * 0.5 + 0.5) * 255, 255], (y * size + x) * 4);
    }
  }
  return { color, normal, roughness };
}

function createWeather() {
  const size = PARKING_ASPHALT.weatherResolution;
  const random = randomGenerator(0x726f6164);
  const broad = noiseGrid(9, random);
  const medium = noiseGrid(31, random);
  const fine = noiseGrid(79, random);
  const damp = noiseGrid(23, random);
  const patches = new Float32Array(size * size);
  const cracks = new Float32Array(size * size);
  const data = new Uint8Array(size * size * 4);
  const pixelsPerUnit = size / PARKING_ASPHALT.weatherWorldSize;

  // 老旧修补块：按半比例车位尺度缩放，避免单块补丁比几台车还大。
  for (let p = 0; p < 32; p++) {
    const cx = random() * size;
    const cy = random() * size;
    const halfW = (0.23 + random() * 0.41) * pixelsPerUnit;
    const halfH = (0.4 + random() * 0.90) * pixelsPerUnit;
    const angle = (p % 2) * Math.PI / 2 + (random() - 0.5) * 0.12;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const radius = Math.ceil(Math.hypot(halfW, halfH) + 2);
    for (let y = Math.max(0, Math.floor(cy - radius)); y <= Math.min(size - 1, cy + radius); y++) {
      for (let x = Math.max(0, Math.floor(cx - radius)); x <= Math.min(size - 1, cx + radius); x++) {
        const dx = x - cx;
        const dy = y - cy;
        const edge = Math.max(Math.abs(dx * c + dy * s) / halfW, Math.abs(-dx * s + dy * c) / halfH);
        const mask = 0.53 * (1 - smooth(0.92, 1.04, edge + (fine(x / size, y / size) - 0.5) * 0.18));
        patches[y * size + x] = Math.max(patches[y * size + x], mask);
      }
    }
  }

  // 油迹以大小不一的点簇分布，部分老油迹会留下边缘更深的晕圈。
  for (let stain = 0; stain < 160; stain++) {
    const x0 = random() * size;
    const y0 = random() * size;
    const scale = (0.055 + random() * 0.20) * pixelsPerUnit;
    const strength = 0.38 + random() * 0.60;
    for (let spot = 0; spot < 12; spot++) {
      const spread = 0.7 + spot * 0.25;
      const cx = x0 + (random() - 0.5) * scale * spread;
      const cy = y0 + (random() - 0.5) * scale * spread;
      const radius = (random() * 0.52 + 0.55) * scale / spread;
      const aspect = 1 + random() * 0.8;
      for (let y = Math.floor(cy - radius); y <= cy + radius; y++) {
        for (let x = Math.floor(cx - radius); x <= cx + radius; x++) {
          const d = Math.hypot(x - cx, (y - cy) * aspect) / radius;
          const mask = (1 - smooth(0.72, 1.04, d)) * (0.7 + d * 0.3);
          const i = ((y + size) % size) * size + (x + size) % size;
          patches[i] = Math.max(patches[i], mask * strength);
        }
      }
    }
  }

  const segment = (ax: number, ay: number, bx: number, by: number, width: number, strength: number) => {
    const vx = bx - ax;
    const vy = by - ay;
    const length2 = vx * vx + vy * vy;
    const radius = width + 0.65;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - radius)); y <= Math.min(size - 1, Math.ceil(Math.max(ay, by) + radius)); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - radius)); x <= Math.min(size - 1, Math.ceil(Math.max(ax, bx) + radius)); x++) {
        const t = clamp(((x - ax) * vx + (y - ay) * vy) / Math.max(length2, 0.001), 0, 1);
        const distance = Math.hypot(x - ax - vx * t, y - ay - vy * t);
        const mask = (1 - smooth(width * 0.25, radius, distance)) * strength;
        cracks[y * size + x] = Math.max(cracks[y * size + x], mask);
      }
    }
  };

  // 断续分叉，末梢逐渐减细。主裂缝两侧叠加松动骨料的暗边。
  function fracture(x: number, y: number, heading: number, steps: number, main: boolean) {
    let bearing = heading;
    for (let i = 0; i < steps; i++) {
      bearing += (random() - 0.5) * 0.56;
      const angle = bearing + (random() - 0.5) * 1.65;
      const length = (0.04 + random() * 0.105) * pixelsPerUnit;
      const nx = x + Math.cos(angle) * length;
      const ny = y + Math.sin(angle) * length;
      const strength = (0.64 + random() * 0.35) * (1 - smooth(0.6, 1, i / steps));
      if (main) segment(x, y, nx, ny, 1.9, strength * 0.28);
      segment(x, y, nx, ny, main ? 0.28 : 0.14, strength * (main ? 1 : 0.80));
      if (main && random() < 0.15) {
        fracture(x, y, bearing + (random() < 0.5 ? -1 : 1) * 1.24, 4 + random() * 13, false);
      }
      x = nx;
      y = ny;
    }
  }
  for (let p = 0; p < 131; p++) {
    fracture(random() * size, random() * size, random() * Math.PI * 2, 12 + random() * 41, true);
  }

  // 弧形双轨轮胎摩擦印（与裂缝共用遮罩，沿弧逐渐淡出）
  for (let t = 0; t < 25; t++) {
    const cx = random() * size;
    const cy = random() * size;
    const turnRadius = (2.2 + random() * 4.5) * pixelsPerUnit;
    const startAngle = random() * Math.PI * 2;
    const sweep = (0.45 + random() * 0.95) * (random() < 0.5 ? 1 : -1);
    const wheelTrack = 0.72 * pixelsPerUnit;
    const segCount = 30;
    const strength = 0.34 + random() * 0.29;
    for (const offset of [-wheelTrack * 0.5, wheelTrack * 0.5]) {
      const r = turnRadius + offset;
      for (let s = 0; s < segCount; s++) {
        const a0 = startAngle + (sweep * s) / segCount;
        const a1 = startAngle + (sweep * (s + 1)) / segCount;
        const fade = Math.sin(((s + 0.5) / segCount) * Math.PI);
        segment(
          cx + Math.cos(a0) * r,
          cy + Math.sin(a0) * r,
          cx + Math.cos(a1) * r,
          cy + Math.sin(a1) * r,
          2.85,
          strength * fade,
        );
      }
    }
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const i = y * size + x;
      const m = medium(u, v);
      const f = fine(u, v);
      const weather = broad(u, v) * 0.42 + m * 0.29 + f * 0.29;
      // 柔和油渍/微潮暗斑场（不再形成大片蓝黑深水潭，而是自然的局部油污与微湿反光斑）
      const basin = damp(u, v) * 0.62 + m * 0.26 + f * 0.12;
      const wet = smooth(0.42, 0.86, basin);
      // R 风化明暗，G 局部油渍与微潮暗斑，B 修补块与油渍，A 细龟裂+轮胎擦痕，四种遮罩共用一次采样。
      data.set([weather * 255, wet * 255, patches[i] * 255, cracks[i] * 255], i * 4);
    }
  }
  return data;
}

export function bakeAsphalt() {
  return { ...createAggregate(), weather: createWeather() };
}
