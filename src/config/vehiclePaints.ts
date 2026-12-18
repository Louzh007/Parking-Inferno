export interface VehiclePaint {
  id: string;
  label: string;
  color: string;
  flake: string;
  perl: string;
}

// Game palettes; color values are visual presets, not manufacturer paint codes.
export type PaintPalette = readonly [VehiclePaint, ...VehiclePaint[]];

const FOREST_GREEN: VehiclePaint = {
  id: "green",
  label: "森林绿",
  color: "#004225",
  flake: "#199861",
  perl: "#01632a",
};

export const SU7_PAINTS: PaintPalette = [
  FOREST_GREEN,
  {
    id: "black",
    label: "曜石黑",
    color: "#202020",
    flake: "#6b6b6b",
    perl: "#4c4c4c",
  },
  {
    id: "rose",
    label: "玫瑰红",
    color: "#86004E",
    flake: "#FF6BD7",
    perl: "#86004E",
  },
  {
    id: "purple",
    label: "星云紫",
    color: "#6C0086",
    flake: "#edcfff",
    perl: "#6C0086",
  },
  {
    id: "white",
    label: "珍珠白",
    color: "#ffffff",
    flake: "#eeffff",
    perl: "#eeffff",
  },
  {
    id: "teal",
    label: "深海青",
    color: "#116767",
    flake: "#29BDBD",
    perl: "#013455",
  },
  {
    id: "blue",
    label: "湖水蓝",
    color: "#0298A6",
    flake: "#39D4F7",
    perl: "#00B9C9",
  },
];

export const SU7_ULTRA_PAINTS: PaintPalette = [
  {
    id: "red",
    label: "熔岩红",
    color: "#9F2024",
    flake: "#F58F6F",
    perl: "#5B101E",
  },
  FOREST_GREEN,
  {
    id: "yellow",
    label: "竞速黄",
    color: "#e7cc1d",
    flake: "#fffda3",
    perl: "#b99008",
  },
  {
    id: "black",
    label: "曜石黑",
    color: "#151719",
    flake: "#656B74",
    perl: "#303640",
  },
  {
    id: "silver",
    label: "钛银",
    color: "#899298",
    flake: "#EBF1F5",
    perl: "#606D79",
  },
  {
    id: "white",
    label: "冰川白",
    color: "#E7EEF2",
    flake: "#FFFFFF",
    perl: "#AFCBD8",
  },
];

export const YU7_PAINTS: PaintPalette = [
  // {
  //   id: "green",
  //   label: "松石绿",
  //   color: "#526E60",
  //   flake: "#BDCFAD",
  //   perl: "#264A42",
  // },
  FOREST_GREEN,
  {
    id: "blue",
    label: "深海蓝",
    color: "#203B64",
    flake: "#8DAFDC",
    perl: "#112440",
  },
  {
    id: "orange",
    label: "赤霞橙",
    color: "#c76718",
    flake: "#ffd793",
    perl: "#86351A",
  },
  {
    id: "purple",
    label: "雾光紫",
    color: "#786B88",
    flake: "#D7CDE8",
    perl: "#4A405B",
  },
  {
    id: "white",
    label: "云母白",
    color: "#EAE7DE",
    flake: "#FFF8E8",
    perl: "#BEC4BC",
  },
  {
    id: "gray",
    label: "熔金灰",
    color: "#706C61",
    flake: "#C7BFA4",
    perl: "#454840",
  },
];
