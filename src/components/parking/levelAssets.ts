import { useGLTF } from "@react-three/drei";
import { useLoader } from "@react-three/fiber";
import { TextureLoader } from "three";
import type { GameLevel } from "../../config/gameLevels";
import { getVehicleConfig, type VehicleConfig } from "../../config/vehicles";

// Share import functions with React.lazy. Keep the menu independent of
// the game bundle and start only the selected level's requests in parallel.
export const scenery = {
  iceland: () => import("./iceland/Iceland"),
  garage: () => import("./garage/Garage"),
  carrier: () => import("./carrier/Carrier"),
  roof: () => import("./roof/RoofSite"),
  coast: () => import("./coast/CherryCoast"),
  desert: () => import("./desert/DesertRoad"),
};

export function preloadVehicle(vehicle: VehicleConfig) {
  useGLTF.preload(vehicle.modelPath);
  useGLTF.preload(vehicle.hullPath);
}

export function preloadLevel(level: GameLevel) {
  if (level.initialVehicle) preloadVehicle(getVehicleConfig(level.initialVehicle.modelId));
  const theme = level.theme;
  if (level.parkingLayout.length || level.propObstacles?.some(p => p.kind === "lixiangbaimo")) {
    useGLTF.preload("./models/parked-cars/passenger-pack.glb", "./draco/");
  }
  if (level.propObstacles?.some(p => p.kind === "dianpingche")) {
    useGLTF.preload("./models/dianpingche.glb");
  }
  if (!theme || theme === "city") {
    if (level.districtLot) useGLTF.preload(`${import.meta.env.BASE_URL}models/parking-streetlamp.glb`);
    return;
  }
  void scenery[theme]();
  if (theme === "carrier") {
    // useLoader caches the complete list of URLs passed to each hook.
    useGLTF.preload(["./models/carrier/flightline.glb", "./models/carrier/zhishengji.glb"]);
  }
  if (theme === "coast") {
    useGLTF.preload("./models/coast/blue-whale.glb");
    useGLTF.preload("./image/coast/maple.glb");
    for (const name of ["cumulus", "panorama", "foliage", "blossoms"]) {
      useLoader.preload(TextureLoader, `./image/coast/${name}.webp`);
    }
  }
}
