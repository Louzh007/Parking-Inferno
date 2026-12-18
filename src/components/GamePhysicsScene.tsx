import { wallZones, deckNotice, flightContact, flightEvent, launchTriggerZ, runwayStrip, sandGust, type Zone } from "../config/drivingChallenges";
import { outsideSpawn, updateCockpitPhase, type CockpitPhase } from "../config/gameScoring";
import { hitsBarrier } from "../config/parkingCollision";
import { advanceHoist, createHoists, roofBarriers } from "../config/roofLayout";
import { soundEvent } from "../audio/events";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three";
import { Physics, type RapierRigidBody } from "@react-three/rapier";
import { createParkingRadar } from "./parking/parkingRadar";
import { ReverseSensor } from "./parking/ReverseSensor";
import { VehicleContact } from "./parking/VehicleContact";
import DrivingAtmosphere from "./parking/DrivingAtmosphere";
import GameCar from "./GameCar";
import ParkingLevel from "./ParkingLevel";
import { GameCamera, type DrivingCameraMode } from "./GameCamera";
import { CockpitReverseDisplay } from "./CockpitReverseDisplay";
import { CockpitMirrorViews, type MirrorViewports } from "./CockpitMirrorViews";
import { snowRails, garageBarriers } from "../config/northernLots";
import { carrierBarriers } from "../config/carrierLayout";
import { createGarageRace } from "../config/garageRace";
import GarageRival from "./parking/garage/GarageRival";
import { isScenicLot, type GameLevel } from "../config/gameLevels";
import type { VehicleConfig } from "../config/vehicles";

import { prepareAsphalt } from "./parking/parkingAsphalt";

// This module is imported at startup, before the intro covers the scene.
prepareAsphalt();

interface GamePhysicsSceneProps {
  running: boolean;
  celebrating: boolean;
  onNotice: (text: string) => void;
  currentModel: string;
  paintId?: string;
  currentVehicle: VehicleConfig;
  drivingCameraMode: DrivingCameraMode;
  cockpitPhase: RefObject<CockpitPhase>;
  bonusStarCollected: boolean;
  isSpaceJumpEnabled: boolean;
  health: number;
  resetKey: number;
  levelIndex: number;
  currentLevelConfig: GameLevel;
  customLevelConfig: GameLevel | null;
  isCustomGame: boolean;
  showCockpitFeeds: boolean;
  targetSpotId: string;
  gameCarRBRef: RefObject<RapierRigidBody | null>;
  gameCarVisualRef: RefObject<Group | null>;
  wheelSpeedRef: RefObject<number>;
  mirrorViewports: MirrorViewports;
  onSceneReady: () => void;
  onScrape: () => void;
  onRaceLost: () => void;
  onCollision: (damage: number, fatal?: boolean) => void;
  onSyncWheelSpeed: (speed: number) => void;
  onExitGame: () => void;
  onParked: (parkedLevelIdx: number) => void;
  onInitTarget: (id: string) => void;
  onCollectBonusStar?: () => void;
}

export default function GamePhysicsScene({
  running, celebrating, onNotice,
  currentModel,
  paintId,
  currentVehicle,
  drivingCameraMode,
  cockpitPhase,
  bonusStarCollected,
  isSpaceJumpEnabled,
  health,
  resetKey,
  levelIndex,
  currentLevelConfig,
  customLevelConfig,
  isCustomGame,
  showCockpitFeeds,
  targetSpotId,
  gameCarRBRef,
  gameCarVisualRef,
  wheelSpeedRef,
  mirrorViewports,
  onSceneReady,
  onCollision,
  onScrape,
  onRaceLost,
  onSyncWheelSpeed,
  onExitGame,
  onParked,
  onInitTarget,
  onCollectBonusStar,
}: GamePhysicsSceneProps) {
  const { theme } = currentLevelConfig;
  const clock = useRef(0);
  const flight = useRef(flightEvent(null));
  const fatalHit = useRef(false);
  const launchStart = useRef<number | null>(null);
  const hoists = useRef(useMemo(createHoists, []));
  const warningSource = useRef("");
  const notice = useRef("");
  // 每次重试由 resetKey 重建整个场景，切换车款则保留抢位进度。
  const [race] = useState(() => theme === "garage" && !isCustomGame ? createGarageRace() : null);
  const endOnImpact = () => {
    fatalHit.current = true;
    onSyncWheelSpeed(0);
    soundEvent({ type: "contact", speed: .24, surface: "fence" });
    onCollision(10, true);
  };
  useFrame((_, delta) => {
    if (!running || fatalHit.current) return;
    const dt = Math.min(delta, .1);
    clock.current += dt;
    const t = clock.current;
    if (!theme) return;
    const pos = theme === "carrier" || theme === "roof"
      ? gameCarRBRef.current?.translation() : undefined;
    const x = pos?.x ?? currentLevelConfig.initialPos[0];
    let deckMessage = "";
    if (theme === "carrier" && pos) {
      if (launchStart.current === null && pos.z <= launchTriggerZ) launchStart.current = t;
      const previous = flight.current;
      const next = flightEvent(launchStart.current === null ? null : t - launchStart.current);
      flight.current = next;
      const q = gameCarRBRef.current!.rotation();
      const yaw = 2*Math.atan2(q.y,q.w);
      const contact = flightContact(previous, next, x, pos.z, yaw, currentVehicle.footprint);
      if (contact !== null) {
        flight.current = contact;
        return endOnImpact();
      }
      const safe = !hitsBarrier(x,pos.z,yaw,currentVehicle.footprint,Infinity,[runwayStrip]);
      deckMessage = deckNotice(next,safe,pos.z);
      if (next.warning && (!previous.warning || next.seconds !== previous.seconds && next.seconds <= 3)) {
        soundEvent({ type:"scene", cue:"warning" });
        if (next.seconds === 3) soundEvent({ type:"scene", cue:"spool" });
      }
      if (next.phase === "passing" && previous.warning) soundEvent({ type:"scene", cue:"flyby" });
    }
    let crane;
    if (theme === "roof" && pos) {
      const q = gameCarRBRef.current!.rotation();
      const yaw = 2 * Math.atan2(q.y,q.w);
      const overlaps = (zone: Zone) => hitsBarrier(pos.x,pos.z,yaw,currentVehicle.footprint,Infinity,[zone]);
      for (const hoist of hoists.current) {
        if (advanceHoist(hoist, t, overlaps)) return endOnImpact();
      }
      crane = x < -4 ? hoists.current[0] : x < 1.7 ? hoists.current[1] : undefined;
    }
    const gust = theme === "desert" && sandGust(t) > .02;
    const alert = crane?.pose.warning || deckMessage;
    const laneHint = theme === "roof" && x > -4 && x < 1.7
      ? "R-1 · 建议向左借位倒入"
      : "";
    const source = gust ? "wind" : crane?.pose.warning ? (crane === hoists.current[0] ? "entry" : "inner")
      : "";
    if (source !== warningSource.current) {
      warningSource.current = source;
      if (source) soundEvent({ type: "scene", cue: gust ? "wind" : "warning" });
    }
    const message = alert || laneHint || (gust ? "沙尘暴来袭，注意停车避让" : "");
    if (message !== notice.current) {
      notice.current = message;
      onNotice(message);
    }
  }, -.6);
  // 在物理更新 (-0.2) 后、停车结算 (0) 前检查，首次出圈后无需再读车身位置。
  useFrame(() => {
    if (!running || cockpitPhase.current !== "starting") return;
    const pos = gameCarRBRef.current?.translation();
    if (pos && outsideSpawn(pos, currentLevelConfig.initialPos)) {
      cockpitPhase.current = updateCockpitPhase(cockpitPhase.current, drivingCameraMode === "cockpit", true);
    }
  }, -0.1);

  const fixedZones = currentLevelConfig.theme === "iceland" ? snowRails
    : currentLevelConfig.theme === "garage" ? garageBarriers
    : currentLevelConfig.theme === "carrier" ? carrierBarriers
    : currentLevelConfig.theme === "roof" ? roofBarriers : undefined;
  const barriers = useMemo(() => {
    const walls = wallZones(currentLevelConfig);
    return walls.length ? [...(fixedZones ?? []), ...walls] : fixedZones;
  }, [currentLevelConfig, fixedZones]);
  // 车辆在提交位姿前会被截停，墙体未必能收到 Rapier 的进入事件。
  const [hitWall, setHitWall] = useState<number | null>(null);
  useEffect(() => {
    if (hitWall === null) return;
    const timer = window.setTimeout(() => setHitWall(null), 400);
    return () => window.clearTimeout(timer);
  }, [hitWall]);
  const flashWall = (index: number) => {
    const wall = index - (fixedZones?.length ?? 0);
    if (wall >= 0 && wall < currentLevelConfig.walls.length) setHitWall(wall);
  };
  const rendered = useRef(false);
  const radar = useRef(useMemo(createParkingRadar, []));
  // After postprocessing (1) and mirror overlays (2), once per entry.
  useFrame(() => {
    if (rendered.current || !gameCarVisualRef.current) return;
    rendered.current = true;
    onSceneReady();
  }, 3);
  return (
    <>
      <VehicleContact carRef={gameCarVisualRef} vehicle={currentVehicle} />
      <DrivingAtmosphere flight={flight} hoists={hoists} clock={clock} celebrating={celebrating} level={currentLevelConfig} carRef={gameCarVisualRef} />
      <Physics timeStep="vary" updatePriority={-0.2}>
        <GameCar
          key={`car-${currentModel}-${resetKey}`}
          currentModel={currentModel}
          paintId={paintId}
          cameraMode={drivingCameraMode}
          enableSpaceJump={isSpaceJumpEnabled}
          challenge={{theme: theme ?? "city", clock, fatalHit}}
          garageRace={race}
          frozen={!running}
          fixedZones={barriers}
          onBarrierHit={theme === "garage" ? flashWall : undefined}
          fixedEdge={currentLevelConfig.theme === "roof" && currentLevelConfig.boundary
            ? (currentLevelConfig.boundary.size - (currentLevelConfig.boundary.thickness ?? 0)) / 2 : Infinity}
          health={health}
          onCollision={onCollision}
          onScrape={onScrape}
          setWheelSpeed={onSyncWheelSpeed}
          carRBRef={gameCarRBRef}
          carVisualRef={gameCarVisualRef}
          initialPos={currentLevelConfig.initialPos}
          initialRotY={currentLevelConfig.initialRotY}
        />
        {race && <GarageRival race={race} player={gameCarRBRef} vehicle={currentVehicle}
          running={running} onLost={onRaceLost} />}
        <ReverseSensor body={gameCarRBRef} speed={wheelSpeedRef} footprint={currentVehicle.footprint}
          enabled={showCockpitFeeds} radar={radar} />
        <ParkingLevel
          key={`level-${resetKey}`}
          currentModel={currentModel}
          carRigidBodyRef={gameCarRBRef}
          wheelSpeedRef={wheelSpeedRef}
          levelIndex={levelIndex}
          levelConfigOverride={customLevelConfig ?? undefined}
          fixedZones={fixedZones}
          hitWall={hitWall}
          onWallHit={theme === "garage" ? setHitWall : undefined}
          targetOnly={isCustomGame || isScenicLot(currentLevelConfig)}
          onExitGame={onExitGame}
          onParked={onParked}
          onInitTarget={onInitTarget}
          onCollectBonusStar={onCollectBonusStar}
        />
      </Physics>

      <GameCamera
        key={`game-camera-${resetKey}`}
        clock={clock}
        celebrating={celebrating}
        districtLot={currentLevelConfig.districtLot}
        theme={currentLevelConfig.theme}
        carRBRef={gameCarRBRef}
        carVisualRef={gameCarVisualRef}
        initialPos={currentLevelConfig.initialPos}
        initialRotY={currentLevelConfig.initialRotY}
        currentModel={currentModel}
        cameraMode={drivingCameraMode}
      />

      {showCockpitFeeds && (
        <>
          <CockpitReverseDisplay
            level={currentLevelConfig}
            targets={targetSpotId}
            bonusStarCollected={bonusStarCollected}
            radar={radar}
            key={`reverse-display-${currentModel}-${resetKey}`}
            vehicle={currentVehicle}
            carVisualRef={gameCarVisualRef}
            wheelSpeedRef={wheelSpeedRef}
          />
          <CockpitMirrorViews
            carVisualRef={gameCarVisualRef}
            halfWidth={currentVehicle.footprint.halfWidth}
            viewports={mirrorViewports}
          />
        </>
      )}
    </>
  );
}
