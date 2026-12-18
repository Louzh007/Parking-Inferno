type Point3 = readonly [number, number, number];
type DisplayCorners = readonly [Point3, Point3, Point3, Point3];

// Top-left, top-right, bottom-left, bottom-right in the GLB carbodyParent's
// local space. The faces sit about 0.001 world units toward the driver
// from the original screens to prevent z-fighting.
const COCKPIT_DISPLAYS: Readonly<Record<string, DisplayCorners>> = {
  "xiaomi su7-action3": [
    [0.738561, 0.783828, -0.194507],
    [0.738561, 0.783828, 0.194507],
    [0.670685, 0.530611, -0.194507],
    [0.670685, 0.530611, 0.194507],
  ],
  su7U2: [
    [0.735174, 0.820630, -0.195794],
    [0.735174, 0.820630, 0.193248],
    [0.667314, 0.567382, -0.195794],
    [0.667314, 0.567382, 0.193248],
  ],
  "xiaomi-yu7": [
    [0.241648, 0.407808, -0.084682],
    [0.241695, 0.407902, 0.084635],
    [0.207945, 0.303438, -0.084493],
    [0.207898, 0.303438, 0.084493],
  ],
};

export function getCockpitDisplayCorners(vehicleId: string): DisplayCorners | undefined {
  return Object.hasOwn(COCKPIT_DISPLAYS, vehicleId) ? COCKPIT_DISPLAYS[vehicleId] : undefined;
}
