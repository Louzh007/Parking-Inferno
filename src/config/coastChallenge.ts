import type { GameLevel, ParkingLayoutSpot } from "./gameLevels";
import { CAMPAIGN_PENALTY_PER_HIT, campaignWallet } from "./gameEconomy";

const width = 1.3;
const angle = -Math.PI / 4;
// 中后排只作阻挡和视觉，进深可以比目标车位短一些，用来收紧通道。
const rowDepth = 2.6;
const rowX = -1.3, rowCount = 10;
const upperZ = -4.41, lowerZ = -1.03;
// Preserve a straight seafront and measure spacing perpendicular to the bay stripes.
const seaRow = Array.from({ length: 6 }, (_, i): ParkingLayoutSpot => ({
  kind: "yige",
  id: `S-${i + 1}`,
  position: [(i - 2.5) * width / Math.cos(angle), 0, -9.35],
  rotation: [0, angle, 0],
  spotWidth: width,
}));

// 绿色目标位是画面从左数第三个斜车位。
export const SEA_TARGET = seaRow[2];

// 只删减中央三排内部的占位车，保留 S/W/E/P 外圈以及每排最外侧车辆。
// 这些车位仍然保留，只是不再放占位车，也不会显示绿色目标框。
const coastSparseEmptySpots = [
  "U-2", "U-4", "U-5", "U-7", "U-9",
  "N-2", "N-4", "N-5", "N-7", "N-8", "N-9",
  "M-5", "M-6", "M-8",
];

export const COAST_CHALLENGE: GameLevel = {
  id: 2,
  theme: "coast",
  label: "樱花海岸",
  initialVehicle: { modelId: "xiaomi su7-action3", paintId: "black" },
  difficultyStars: 2,
  winText: "藤原拓海来了吗",
  winSubText: "这地方还可以啊",
  loseText: "请问你开过车吗",
  loseSubText: "给我整无语了",
  timeLimitSec: 60,
  wallet: campaignWallet(2),
  penaltyPerHit: CAMPAIGN_PENALTY_PER_HIT,
  // 出生点位于上下两排车位之间的通道，车头朝左，需要绕行中央车位才能到达海边。
  initialPos: [0, 0, 1.57],
  initialRotY: Math.PI,
  bonusStarPos: [10.2, 0.62, 9.8],
  spotWidth: width,
  spotDepth: 3.28,
  boundary: { size: 22.8, height: .5, thickness: .16 },
  walls: [],
  // 横贯两排车位之间的缝隙，端头与车位外缘对齐，保留侧面绕行空间。
  facilities: [{
    kind: "fence", position: [rowX, 0, (upperZ + lowerZ) / 2],
    width: rowCount * width, height: .61, depth: .12,
  }],
  targetSpots: [SEA_TARGET.id],
  emptySpotsCount: 1,
  // 除绿色目标位和中央三排的留空位外保持停放；外圈车辆不删减。
  silentEmptySpots: coastSparseEmptySpots,
  parkingLayout: [
    ...seaRow,
    // 上排与海边斜车位最近的角之间保留约 2.02 个单位。
    { kind: "yipai", idPrefix: "U", anchor: [rowX, 0, upperZ], count: rowCount, rotationY: 0, spotDepth: rowDepth },
    { kind: "yipai", idPrefix: "N", anchor: [rowX, 0, lowerZ], count: rowCount, rotationY: Math.PI, spotDepth: rowDepth },
    // 左右两排各 4 个，收窄左右两条绕行通道。
    { kind: "yipai", idPrefix: "W", anchor: [-9.9, 0, 2.87], count: 4, rotationY: Math.PI / 2, spotDepth: rowDepth },
    { kind: "yipai", idPrefix: "E", anchor: [9.9, 0, 2.87], count: 4, rotationY: -Math.PI / 2, spotDepth: rowDepth },
    // 出生点下方的中央排，把车道绕成 U 形。
    { kind: "yipai", idPrefix: "M", anchor: [0, 0, 4.17], count: 9, rotationY: 0, spotDepth: rowDepth },
    // 最南侧一整排，封住绕行路线的下边界。
    { kind: "yipai", idPrefix: "P", anchor: [0, 0, 9.57], count: 12, rotationY: 0, spotDepth: rowDepth },
  ],
};
