import { scoreTitles } from "../../audio/score";
import { expandParkingLayoutToSpots, type GameLevel } from "../../config/gameLevels";
import type { Period } from "../../config/drivingEnvironment";
import { median } from "../../config/districtMedian";
import { roofDropZones } from "../../config/roofDrop";
import { cards, CAMERA_HOLD_MS, type ScreenMode, type ScreenAction } from "./cockpitState";
import { createAlbumArt } from "./albumArt";
import { drawRadarCar } from "./radarCar";
import { nearestParkingHazard, type ParkingRadar } from "./parkingRadar";

const cyan = "#6adeff", green = "#5effbe", white = "#eff7ff";
const directions = ["前方", "右前方", "右侧", "右后方", "后方", "左后方", "左侧", "左前方"];
const periods = { dawn: "清晨", day: "白天", dusk: "黄昏", night: "夜间" };

export const view = { x: 218, y: 60, width: 372, height: 280 };

type Context = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
function box(c: Context, x: number, y: number, w: number, h: number, radius: number, fill: Paint) {
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(x, y, w, h, radius);
  c.fill();
}
function text(c: Context, value: string, x: number, y: number, size: number,
  fill = white, align: CanvasTextAlign = "center", max = 370) {
  c.textAlign = align;
  c.textBaseline = "middle";
  c.font = `600 ${size}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  c.fillStyle = fill;
  c.fillText(value, x, y, max);
}

// Draw static bays once. Moving markers are drawn over the cached map, north is -Z.
export function createLotMap(level: GameLevel, targets: string, bonusStarCollected: boolean,
  movingStar?: { x: number; z: number } | null) {
  const map = document.createElement("canvas");
  map.width = 540;
  map.height = 540;
  const c = map.getContext("2d")!;
  const spots = expandParkingLayoutToSpots(level);
  const goal = targets.split(", ");
  const size = level.boundary?.size ?? 40;
  const scale = (map.height - 22) / size;
  c.translate(map.width / 2, map.height / 2);
  c.scale(scale, scale);
  const half = size / 2;
  c.fillStyle = "#233d59";
  c.fillRect(-half, -half, size, size);
  c.strokeStyle = "#86aecf";
  c.lineWidth = 2 / scale;
  c.strokeRect(-half, -half, size, size);
  function rect([x, , z]: number[], width: number, depth: number, yaw: number, fill: string) {
    c.save();
    c.translate(x, z);
    c.rotate(-yaw);
    c.fillStyle = fill;
    c.fillRect(-width/2, -depth/2, width, depth);
    c.restore();
  }
  if (level.districtLot) {
    const { left, right, radius } = median;
    c.fillStyle = "#637d96";
    c.beginPath();
    c.roundRect(left-radius, -radius, right-left+2*radius, 2*radius, radius);
    c.fill();
    for (const z of [-5.87, 5.82]) {
      for (let i=-3; i<=3; i++) rect([i*2,0,z],1.1,.10,0,"#92aec9");
    }
  }
  for (const wall of level.walls) rect(wall.position, wall.args[0], wall.args[2], wall.rotation?.[1] ?? 0, "#bac6d1");
  if (bonusStarCollected && level.theme === "roof" && level.id === 5) {
    c.fillStyle = "#ff6655";
    for (const [x, right, z, front] of roofDropZones) c.fillRect(x, z, right-x, front-z);
  }
  for (const item of level.facilities ?? []) {
    if (item.kind === "fence" || item.kind === "barrier") {
      rect(item.position, item.width, item.depth ?? .23, item.rotationY ?? 0, "#bac6d1");
    }
  }
  for (const spot of spots) {
    const w = spot.spotWidth ?? level.spotWidth, d = spot.spotDepth ?? 3.4;
    const active = goal.includes(spot.id);
    rect(spot.position, w*.93, d*.96, spot.rotation[1], active ? green : "#7096bc");
    if (!active) rect(spot.position, w*.77, d*.86, spot.rotation[1], "#2a425a");
    else text(c, "P", spot.position[0], spot.position[2], Math.min(w*1.05, d*.8), "#002f26");
  }
  if (level.bonusStarPos && !bonusStarCollected && !movingStar) {
    text(c, "★", level.bonusStarPos[0], level.bonusStarPos[2], 1.45, "#ffd54a");
  }
  return { map, scale, originalTitle: scoreTitles[level.theme ?? "city"],
    movingStar: level.bonusStarPos && !bonusStarCollected ? movingStar : null };
}

function drawRadar(c: Context, distances: number[], reverse: boolean, steering: number) {
  c.save();

  c.lineCap = "round";
  // Three arcs per sector, ordered from the bumper outwards.
  for (let sector=0; sector<8; sector++) {
    const d = distances[sector];
    const count = d < .30 ? 3 : d < .56 ? 2 : Number.isFinite(d) ? 1 : 0;
    const tint = count === 3 ? "#ff523e" : count === 2 ? "#ffb43a" : cyan;
    for (let band=0; band<3; band++) {
      const angle = (sector-2)*Math.PI/4;
      c.lineWidth = 6;
      c.strokeStyle = band >= 3-count ? tint : "#92c2ed42";
      c.beginPath();
      c.ellipse(0,0,63+band*12,101+band*12,0,angle-.325,angle+.325);
      c.stroke();
    }
  }
  drawRadarCar(c, steering, reverse);
  c.restore();
}

interface Frame {
  gear: string; kmh: number; speed: number; steering: number;
  mode: ScreenMode; progress: number;
  radar: ParkingRadar; x: number; z: number; yaw: number;
  hover?: ScreenAction; music: number; muted: boolean;
  period: Period; rain: boolean; time: string; targets: string;
}

type Lot = ReturnType<typeof createLotMap>;


function drawMap(c: Context, lot: Lot, f: Frame, zoom: boolean) {
  c.save();
  const factor = zoom ? .9 : .49;
  const scale = lot.scale * factor;
  const x = f.x * scale, z = f.z * scale;
  if (zoom) c.translate(-x, -z);
  const width = lot.map.width * factor;
  c.drawImage(lot.map,-width/2,-width/2,width,width);
  if (lot.movingStar) {
    text(c, "★", lot.movingStar.x * scale, lot.movingStar.z * scale, 1.45 * scale, "#ffd54a");
  }
  c.translate(x,z);
  c.rotate(-f.yaw);
  c.fillStyle = "#5adfff44";
  c.beginPath();
  c.moveTo(0,0);
  c.arc(0,0,58,-.5,.5);
  c.fill();
  c.beginPath();
  c.moveTo(16,0); c.lineTo(-11,11); c.lineTo(-6,0); c.lineTo(-11,-11); c.closePath();
  c.strokeStyle = white;
  c.lineWidth = 3;
  c.fillStyle = "#148dff";
  c.fill();
  c.stroke();
  c.restore();
}

function icon(c: Context, path: string, tint = white) {
  c.strokeStyle = tint;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.lineWidth = 3;
  c.stroke(new Path2D(path));
}

function drawHome(c: Context, lot: Lot, f: Frame) {
  // Three independently tappable cards, sharing hit regions with the 3D panel.
  const colors = { switchTrack: ["#473f62","#1a243c"], expand: ["#223d59","#172b40"], open: ["#345778","#192b43"] };
  for (const key of ["switchTrack","expand","open"] as const) {
    const { x, width } = cards[key];
    const bg = c.createLinearGradient(x,50,x+width,334);
    bg.addColorStop(0,colors[key][0]);
    bg.addColorStop(1,colors[key][1]);
    box(c,x,52,width,284,16,bg);
  }
  const cover = createAlbumArt(false);
  c.save();
  c.beginPath();
  c.roundRect(25,68,140,140,12);
  c.clip();
  c.drawImage(cover,25,68,140,140);
  c.restore();
  text(c,lot.originalTitle,95,236,25,white,"center",153);
  text(c,"原创配乐",95,267,19,"#c4cde6");

  c.save();
  c.beginPath();
  c.roundRect(188,52,214,284,16);
  c.clip();
  c.translate(295,190);
  drawMap(c,lot,f,true);
  c.restore();
  box(c,202,64,186,38,12,"#0e1d30ed");
  text(c,"目标  "+f.targets,295,84,23,green,"center",172);
  c.save();
  c.translate(500,194);
  const light = c.createRadialGradient(0,0,0,0,0,132);
  light.addColorStop(0,"#75c6ff8a");
  light.addColorStop(1,"#5bafff00");
  box(c,-89,-140,178,280,16,light);
  c.scale(.93,.99);
  drawRadar(c, f.radar.distances, f.gear === "R", f.steering);
  c.restore();
  if (f.hover && f.hover in cards) {
    const { x, width } = cards[f.hover as keyof typeof cards];
    box(c,x,52,width,284,16,"#79daff1c");
    c.strokeStyle = cyan;
    c.lineWidth = 3;
    c.stroke();
  }
}

function drawDock(c: Context, f: Frame) {
  const silent = f.muted || !f.music;
  if (f.hover === "music") box(c,10,346,170,47,14,"#253b54");
  icon(c,"M35 365h7l9 -8v24l-9 -8h-7Z");
  icon(c,silent ? "M59 364l10 10m-10 0l10 -10" : "M59 363q6 6 0 12 M65 358q11 11 0 22");
  text(c,!f.music ? "开音乐" : Math.round(f.music*100)+"%",118,370,23);
  icon(c,"M229 365v-7h8 M229 373v7h8 M251 365v-7h-8 M251 373v7h-8");
  text(c,"全场地图",313,370,22);
  box(c,410,346,180,47,15,f.hover === "open" ? "#abfaff" : "#69deff");
  icon(c,"M434 362h7l4 -4h8l4 4h6v17h-29Z M453 370a5 5 0 1 1 -10 0a5 5 0 1 1 10 0","#08203c");
  text(c,"360° 环视",523,371,22,"#08203c");
}

function drawDetail(c: Context, lot: Lot, f: Frame) {
  box(c,10,7,113,45,15,f.hover === "close" ? "#457096" : "#2b435d");
  icon(c,"M29 22l15 15m0 -15l-15 15");
  text(c,"关闭",81,31,23);
  text(c,f.mode === "map" ? "全场地图" : "全景环视",217,31,25);
  text(c,f.gear+"   "+f.kmh+" km/h",380,31,22);
  if (f.mode === "hold") {
    text(c,Math.ceil(f.progress*CAMERA_HOLD_MS/1000)+" 秒后退出",519,31,20,cyan);
  } else text(c,f.time,530,31,22);
  c.save();
  c.translate(110,200);
  drawRadar(c, f.radar.distances, f.gear === "R", f.steering);
  c.restore();

  c.save();
  c.beginPath();
  c.roundRect(view.x, view.y, view.width, view.height, 15);
  c.clip();
  c.translate(view.x, view.y);
  if (f.mode === "live" || f.mode === "hold") {
    c.clearRect(0,0,view.width,view.height);
    if (f.mode === "hold") box(c,0,275,view.width*f.progress,5,2,cyan);
  } else {
    c.fillStyle = "#101d2d";
    c.fillRect(0,0,view.width,view.height);
    c.translate(view.width/2, view.height/2);
    if (f.mode === "map") drawMap(c,lot,f,false);
    else {
      c.lineWidth = 7;
      for (const part of [1, f.progress]) {
        c.beginPath();
        c.arc(0,-28,35,-Math.PI/2,Math.PI*(2*part-.5));
        c.strokeStyle = part === 1 ? "#344559" : cyan;
        c.stroke();
      }
      text(c, Math.round(f.progress*100) + "%",0,-27,21,cyan);
      text(c,"正在启动环视",0,47,26);
    }
  }
  c.restore();
}

export function drawCockpit(c: Context, lot: Lot, f: Frame) {
  c.fillStyle = "#0b1422";
  c.fillRect(0,0,600,400);
  if (f.mode === "home") {
    box(c,16,8,38,35,10,f.gear === "R" ? "#ffc067" : cyan);
    text(c,f.gear,35,27,26,"#0c192d");
    text(c,String(f.kmh),106,27,30,white,"right");
    text(c,"km/h",116,29,18,"#adbfd6","left");
    text(c,f.time,295,27,24);
    text(c,periods[f.period]+(f.rain ? "  ·  雨" : "  ·  晴"),566,27,20,"#ccddf3","right");
    drawHome(c,lot,f);
  } else drawDetail(c,lot,f);

  const hazard = nearestParkingHazard(f.radar, f.speed);
  if (hazard) {
    const danger = hazard.distance < .30;
    box(c,8,346,584,49,10,danger ? "#cd231d" : "#ffb144");
    const distance = (hazard.distance * 2).toFixed(1);
    text(c, `${directions[hazard.sector]}  ${distance} m    ${danger ? "立即停车" : "注意障碍"}`,
      300,371,29,danger ? white : "#241508");
  } else if (f.mode === "home") drawDock(c,f);
  else {
    text(c, "泊车雷达",110,370,24,cyan);
    text(c, f.mode === "map" ? "目标  " + f.targets : "请注意周围环境",404,370,25,
      f.mode === "map" ? green : white,"center",342);
  }
  return !!hazard;
}
