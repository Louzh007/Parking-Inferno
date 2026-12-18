import {
  BufferGeometry, CanvasTexture, Float32BufferAttribute, LinearFilter,
  Mesh, MeshBasicMaterial, SRGBColorSpace,
} from "three";
import type { drivingReadout } from "./cockpitState";

// Measured from the two sedans' instrument faces in carbodyParent space.
// The quad sits ~1 mm toward the driver and follows the body suspension.
const faces: Record<string, number[]> = {
  "xiaomi su7-action3": [
    .8026, .7146, -.5666, .8026, .7146, -.3449,
    .7773, .6445, -.5666, .7773, .6445, -.3449,
  ],
  su7U2: [
    .7991, .7514, -.5679, .7991, .7514, -.3462,
    .7738, .6813, -.5679, .7738, .6813, -.3462,
  ],
};

export function createInstrumentCluster(id: string) {
  const corners = faces[id];
  if (!corners) return null;
  const canvas = document.createElement("canvas");
  canvas.width = 360;
  canvas.height = 120;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return null;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = LinearFilter;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(corners, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
  geometry.setIndex([0, 2, 1, 1, 2, 3]);
  const material = new MeshBasicMaterial({ map: texture, fog: false });
  const panel = new Mesh(geometry, material);
  panel.name = "cockpit-speed-display";

  const glow = ctx.createRadialGradient(180, 130, 0, 180, 130, 137);
  glow.addColorStop(0, "#96430c");
  glow.addColorStop(1, "#07090b");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let lastGear = "";
  let lastSpeed = -1;
  const update = ({ gear, kmh, ratio }: ReturnType<typeof drivingReadout>) => {
    if (lastGear === gear && lastSpeed === kmh) return;
    lastGear = gear;
    lastSpeed = kmh;
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 360, 120);
    ctx.fillStyle = gear === "R" ? "#ffab52" : "#f6fcff";
    ctx.font = "bold 54px Arial";
    ctx.fillText(gear, 59, 55);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 84px Arial";
    ctx.fillText(String(kmh), 180, 58);
    ctx.fillStyle = "#d4e1ef";
    ctx.font = "bold 29px Arial";
    ctx.fillText("km/h", 296, 58);
    ctx.fillStyle = "#545a60";
    ctx.fillRect(24, 98, 312, 5);
    ctx.fillStyle = "#ffae4f";
    ctx.fillRect(24, 98, 312 * ratio, 5);
    texture.needsUpdate = true;
  };
  return {
    panel,
    update,
    dispose() {
      panel.removeFromParent();
      texture.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
