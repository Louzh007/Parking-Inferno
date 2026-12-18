import { CameraControls, type CameraControlsImpl } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { RapierRigidBody } from "@react-three/rapier";
import { Euler, MathUtils, Object3D, PerspectiveCamera, Quaternion, Vector2, Vector3 } from "three";

export type DrivingCameraMode = "orbit" | "cockpit";

import { BREACH_SECONDS, WHALE_X, WHALE_Z } from "../config/coastBreach";
import { deckRoll } from "../config/drivingChallenges";

interface GameCameraProps {
  clock?: React.RefObject<number>;
  celebrating?: boolean;
  carRBRef: React.RefObject<RapierRigidBody | null>;
  carVisualRef?: React.RefObject<Object3D | null>;
  initialPos?: [number, number, number];
  initialRotY?: number;
  currentModel?: string;
  districtLot?: boolean;
  theme?: import("../config/gameLevels").LevelTheme;
  cameraMode?: DrivingCameraMode;
}

// +X faces the bonnet, -Z is the driver's side. Tune each cabin separately:
// the sedans use a lower seating position than the taller YU7 cabin.
const DRIVER_EYES: Record<string, [number, number, number]> = {
  "xiaomi su7-action3": [0.105, 0.57, -0.2144],
  su7U2: [0.105, 0.59, -0.2263],
  "xiaomi-yu7": [0.02, 0.60, -0.1871],
};
const DEFAULT_POSITION: [number, number, number] = [0, 0, 0];
const MAX_YAW = MathUtils.degToRad(85);
const MAX_PITCH = MathUtils.degToRad(25);
const REST_PITCH = MathUtils.degToRad(-6);
// The Canvas camera survives level retries. Keep its baseline across component
// remounts instead of accidentally recording the previous cockpit projection.
const CAMERA_PROJECTIONS = new WeakMap<PerspectiveCamera, { fov: number; near: number }>();

export function GameCamera({
  clock, celebrating, carRBRef,
  carVisualRef,
  initialPos = DEFAULT_POSITION,
  initialRotY = 0,
  currentModel = "xiaomi su7-action3",
  districtLot = false,
  theme,
  cameraMode = "orbit",
}: GameCameraProps) {
  const film = useRef(0);
  const controls = useRef<CameraControlsImpl>(null);
  const { camera, gl, size } = useThree();
  const originalProjection = useMemo(() => {
    if (!(camera instanceof PerspectiveCamera)) return null;
    let baseline = CAMERA_PROJECTIONS.get(camera);
    if (!baseline) {
      baseline = { fov: camera.fov, near: camera.near };
      CAMERA_PROJECTIONS.set(camera, baseline);
    }
    return baseline;
  }, [camera]);
  const roof = theme === "roof";
  const carrier = theme === "carrier";
  const ice = theme === "iceland", indoor = theme === "garage";
  const wide = ice || indoor || carrier || roof || districtLot || theme === "desert" || theme === "coast";
  const orbitPosition = useRef(
    ice ? new Vector3(2.35, 5, 8.28)
    : indoor ? new Vector3(0.48, 2.77, 4.92)
    : carrier ? new Vector3(1.19, 7, 7.91)
    : roof ? new Vector3(-6.11, 4, 5.17)
    : theme === "coast" ? new Vector3(4.95, 3.17, 7.66)
    : theme === "desert" ? new Vector3(2.2, 5.17, 8.28)
    : districtLot ? new Vector3(5.48, 5.50, 6.35) : new Vector3(3.2, 2.45, 5.25)
  );
  const orbitTarget = useRef(new Vector3(0, ice ? 1.87 : indoor ? 0.7 : carrier ? 1.86 : roof ? 1.62 : wide ? 1.15 : 0, 0));
  const previousMode = useRef<DrivingCameraMode | null>(null);
  const carPosition = useRef(new Vector3());
  const carRotation = useRef(new Quaternion());
  const lookRotation = useRef(new Quaternion());
  const lookEuler = useRef(new Euler(0, 0, 0, "YXZ"));
  const eye = useMemo(() => new Vector3(...(DRIVER_EYES[currentModel] ?? DRIVER_EYES["xiaomi su7-action3"])), [currentModel]);
  const look = useRef(new Vector2());
  const targetLook = useRef(new Vector2());
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    // Keep the parking space in view on narrow screens without moving through walls.
    const cockpit = cameraMode === "cockpit";
    const baseFov = cockpit ? 70 : ice ? 50 : indoor ? 48 : carrier ? 49 : roof ? 46 : 40;
    const scale = Math.max(1, size.height / size.width);
    const portraitFov = 2 * Math.atan(Math.tan(MathUtils.degToRad(baseFov / 2)) * scale);
    camera.fov = Math.min(cockpit ? 96 : 86, MathUtils.radToDeg(portraitFov));
    camera.near = cameraMode === "cockpit" ? 0.015 : originalProjection!.near;
    camera.updateProjectionMatrix();
  }, [camera, cameraMode, originalProjection, roof, carrier, ice, indoor, celebrating, size.width, size.height]);

  useLayoutEffect(() => { film.current = 0; }, [celebrating]);

  useLayoutEffect(() => () => {
    if (!(camera instanceof PerspectiveCamera) || !originalProjection) return;
    camera.fov = originalProjection.fov;
    camera.near = originalProjection.near;
    camera.updateProjectionMatrix();
  }, [camera, originalProjection]);

  useLayoutEffect(() => {
    const controller = controls.current;
    if (!controller) return;
    // Physics refs can still point at a removed body during a React commit.
    // Use the most recent frame sample here; read Rapier only in useFrame.
    if (previousMode.current === null) carPosition.current.set(...initialPos);

    if (cameraMode === "cockpit" && previousMode.current === "orbit") {
      controller.getPosition(orbitPosition.current).sub(carPosition.current);
      controller.getTarget(orbitTarget.current).sub(carPosition.current);
      controller.stop();
    }
    if (cameraMode === "orbit") {
      const p = carPosition.current;
      const offset = orbitPosition.current;
      const target = orbitTarget.current;
      void controller.setLookAt(p.x + offset.x, p.y + offset.y, p.z + offset.z,
        p.x + target.x, p.y + target.y, p.z + target.z, false);
    }
    look.current.set(0, 0);
    targetLook.current.set(0, 0);
    previousMode.current = cameraMode;
  }, [cameraMode, carRBRef, initialPos]);

  useEffect(() => {
    if (cameraMode !== "cockpit") return;
    const canvas = gl.domElement;
    const release = () => {
      const active = pointer.current;
      pointer.current = null;
      targetLook.current.set(0, 0);
      if (active && canvas.hasPointerCapture(active.id)) canvas.releasePointerCapture(active.id);
    };
    const down = (event: PointerEvent) => {
      if (event.button !== 0) return;
      event.preventDefault();
      pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
    };
    const move = (event: PointerEvent) => {
      const active = pointer.current;
      if (!active || active.id !== event.pointerId) return;
      if (!(event.buttons & 1)) { release(); return; }
      targetLook.current.x = MathUtils.clamp(targetLook.current.x - (event.clientX - active.x) * 0.004, -MAX_YAW, MAX_YAW);
      targetLook.current.y = MathUtils.clamp(targetLook.current.y - (event.clientY - active.y) * 0.004, -MAX_PITCH, MAX_PITCH);
      active.x = event.clientX;
      active.y = event.clientY;
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId === pointer.current?.id && event.button === 0) release();
    };
    const contextMenu = (event: MouseEvent) => event.preventDefault();
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("contextmenu", contextMenu);
    canvas.addEventListener("lostpointercapture", release);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
    return () => {
      release();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("contextmenu", contextMenu);
      canvas.removeEventListener("lostpointercapture", release);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
    };
  }, [cameraMode, currentModel, gl]);

  // Drei updates orbit controls at priority -1, including when input is disabled.
  // Apply the cockpit pose afterwards so the driver's view always wins.
  useFrame((_, delta) => {
    if (celebrating && camera instanceof PerspectiveCamera) {
      film.current += delta;
      const u = MathUtils.smootherstep(film.current, 0, BREACH_SECONDS);
      camera.position.set(3.6 - .75*u, 2.45 + .28*u, -5.1 - 2.3*u);
      camera.lookAt(WHALE_X - 1.6 + 3*u, 1.14, WHALE_Z);
      camera.fov = (29 - 6*u) * Math.max(1, 1.05/camera.aspect);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      return;
    }
    const body = carRBRef.current;
    const visual = carVisualRef?.current;
    if (visual) {
      // Follow Rapier's interpolated render transform exactly. Reading only
      // the simulation position lets the camera drift against the cabin.
      visual.getWorldPosition(carPosition.current);
      visual.getWorldQuaternion(carRotation.current);
    } else {
      const translation = body?.translation();
      carPosition.current.set(...initialPos);
      if (translation) carPosition.current.set(translation.x, translation.y, translation.z);
      const rotation = body?.rotation();
      if (rotation) carRotation.current.set(rotation.x, rotation.y, rotation.z, rotation.w);
      else carRotation.current.setFromAxisAngle(camera.up, initialRotY);
    }

    if (cameraMode === "orbit") {
      const controller = controls.current;
      if (controller && (body || visual)) {
        // 取消过渡动画并在当帧立即 update(0)，消除相机落后车辆 1 帧导致的跟车顿挫
        const lift = ice ? Math.min(1.87, controller.distance * .19)
          : indoor ? Math.min(1.29, controller.distance * .13)
          : carrier ? Math.min(1.86, controller.distance * .18)
          : roof ? Math.min(1.62, controller.distance * .16)
          : theme === "coast" ? Math.min(1.52, controller.distance * .144)
          : wide ? Math.min(1.22, controller.distance * .122) : 0;
        void controller.moveTo(carPosition.current.x, carPosition.current.y + lift, carPosition.current.z, false);
        controller.update(0);
        if (carrier && clock) {
          camera.lookAt(carPosition.current.x, carPosition.current.y + lift, carPosition.current.z);
          camera.rotateZ(-deckRoll(clock.current) * camera.matrixWorld.elements[10]);
          camera.updateMatrixWorld();
        }
      }
      return;
    }

    const damping = pointer.current ? 24 : 7;
    const dt = Math.min(delta, 0.1);
    look.current.x = MathUtils.damp(look.current.x, targetLook.current.x, damping, dt);
    look.current.y = MathUtils.damp(look.current.y, targetLook.current.y, damping, dt);
    camera.position.copy(eye).applyQuaternion(carRotation.current).add(carPosition.current);
    lookEuler.current.set(REST_PITCH + look.current.y, -Math.PI / 2 + look.current.x, 0, "YXZ");
    lookRotation.current.setFromEuler(lookEuler.current);
    camera.quaternion.copy(carRotation.current).multiply(lookRotation.current);
    camera.updateMatrixWorld();
  });

  return <CameraControls ref={controls} makeDefault enabled={!celebrating && cameraMode === "orbit"}
    minPolarAngle={MathUtils.degToRad(10)} maxPolarAngle={MathUtils.degToRad(85)}
    maxDistance={carrier ? 28 : indoor ? 11.5 : wide ? 13 : 7} minDistance={2} />;
}
