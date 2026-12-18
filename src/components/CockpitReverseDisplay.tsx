import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import {
  BufferGeometry,
  Float32BufferAttribute,
  Frustum,
  HalfFloatType,
  Matrix4,
  Mesh,
  CanvasTexture,
  LinearFilter,
  ShaderMaterial,
  SRGBColorSpace,
  Object3D,
  OrthographicCamera,
  Quaternion,
  Vector3,
  WebGLRenderTarget,
} from "three";
import { getCockpitDisplayCorners } from "../config/cockpitDisplays";
import type { VehicleConfig } from "../config/vehicles";
import { createReverseGuides } from "./parking/reverseGuides";
import { createInstrumentCluster } from "./parking/instrumentCluster";
import { bindCockpitInput } from "./parking/cockpitInput";
import { soundEvent } from "../audio/events";
import { DEFAULT_AUDIO_SETTINGS, useAudioSettings } from "../audio/settings";
import { createCameraSwitch, drivingReadout, screen, type ScreenAction, type ScreenMode } from "./parking/cockpitState";
import { createLotMap, drawCockpit, view } from "./parking/cockpitPanel";
import type { ParkingRadar } from "./parking/parkingRadar";
import { useDrivingEnvironment } from "../config/drivingEnvironment";
import type { GameLevel } from "../config/gameLevels";
import { useInputStore } from "./state";

interface CockpitReverseDisplayProps {
  vehicle: VehicleConfig;
  carVisualRef: RefObject<Object3D | null>;
  wheelSpeedRef: RefObject<number>;
  level: GameLevel;
  targets: string;
  bonusStarCollected: boolean;
  movingStar?: { x: number; z: number } | null;
  radar: RefObject<ParkingRadar>;
}

const REFRESH_MS = 1000 / 20;
const HALF_HEIGHT = 2.8;
const UI_INTERVAL = 1000 / 15;
let previousMusicVolume = DEFAULT_AUDIO_SETTINGS.music;

export function CockpitReverseDisplay({ vehicle, carVisualRef, wheelSpeedRef, level, targets, bonusStarCollected, movingStar, radar }: CockpitReverseDisplayProps) {
  const carPosition = useRef(new Vector3());
  const carRotation = useRef(new Quaternion());
  const cameraFocus = useRef(new Vector3());
  const lastRefresh = useRef(-Infinity);
  const cachedHideTargetsRef = useRef<Object3D[] | null>(null);

  const canvas = useThree(s => s.gl.domElement);
  const mainCamera = useThree(s => s.camera);
  const lot = useMemo(
    () => createLotMap(level, targets, bonusStarCollected, movingStar),
    [level, targets, bonusStarCollected, movingStar],
  );
  const display = useMemo(() => {
    const corners = getCockpitDisplayCorners(vehicle.id);
    if (!corners) return null;
    const aspect = view.width / view.height;
    const canvas = document.createElement("canvas");
    canvas.width = screen.width;
    canvas.height = screen.height;
    const ctx = canvas.getContext("2d")!;
    const ui = new CanvasTexture(canvas);
    ui.colorSpace = SRGBColorSpace;
    ui.minFilter = LinearFilter;
    ui.generateMipmaps = false;
    const camera = new OrthographicCamera(-HALF_HEIGHT * aspect, HALF_HEIGHT * aspect, HALF_HEIGHT, -HALF_HEIGHT, 0.1, 20);
    const target = new WebGLRenderTarget(Math.round(240 * aspect), 240, { type: HalfFloatType });
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(corners.flat(), 3));
    geometry.setAttribute("uv", new Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
    geometry.setIndex([0, 2, 1, 1, 2, 3]);
    // Composite directly on the dashboard mesh. Only the camera gets a shadow
    // lift and highlight roll-off, keeping the road outside the cabin dark.
    const material = new ShaderMaterial({
      uniforms: {
        overlay: { value: ui }, feed: { value: target.texture },
        gain: { value: 1 },
        aperture: { value: [view.x/screen.width, 1-(view.y+view.height)/screen.height,
          view.width/screen.width, view.height/screen.height] },
      },
      vertexShader: `
        varying vec2 screenUV;
        void main() {
          screenUV = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }
      `,
      fragmentShader: `
        varying vec2 screenUV;
        uniform sampler2D overlay, feed;
        uniform vec4 aperture;
        uniform float gain;
        void main() {
          vec4 ui = texture2D(overlay, screenUV);
          vec3 color = ui.rgb * 1.45;
          if (ui.a < .999) {
            vec2 p = (screenUV - aperture.xy) / aperture.zw;
            vec3 raw = max(texture2D(feed, p).rgb, 0.);
            float luma = dot(raw, vec3(.2126, .7152, .0722));
            vec3 exposed = raw * (1. + gain / (1. + luma * 10.));
            vec3 lifted = pow(exposed, vec3(.80));
            color = mix(lifted / (1. + lifted * .44), color, ui.a);
          }
          gl_FragColor = vec4(color,1.);
          #include <colorspace_fragment>
        }
      `,
    });
    const panel = new Mesh(geometry, material);
    panel.name = "cockpit-reverse-display";
    panel.visible = false;
    const { centerX, halfLength, halfWidth } = vehicle.footprint;
    const guides = createReverseGuides(halfWidth, centerX - halfLength, vehicle.wheelbase);
    return { camera, target, panel, guides, ctx, ui, cluster: createInstrumentCluster(vehicle.id),
      frustum: new Frustum(), projection: new Matrix4(),
      cameraSwitch: createCameraSwitch(),
      pending: undefined as ScreenAction | undefined,
      hover: undefined as ScreenAction | undefined, warning: false,
      lastUI: -Infinity, signature: "", mode: "home" as ScreenMode };
  }, [vehicle]);

  useEffect(() => {
    if (!display) return;
    return bindCockpitInput(canvas, mainCamera, display.panel, display, action => {
      soundEvent({ type: "console" });
      const audio = useAudioSettings.getState();
      if (action === "music") {
        if (audio.music) previousMusicVolume = audio.music;
        useAudioSettings.setState({ music: audio.music ? 0 : previousMusicVolume });
      } else display.pending = action;
      display.lastUI = -Infinity;
    });
  }, [canvas, mainCamera, display]);

  useEffect(() => () => {
    if (!display) return;
    display.panel.removeFromParent();
    display.panel.geometry.dispose();
    display.panel.material.dispose();
    display.cluster?.dispose();
    display.ui.dispose();
    display.target.dispose();
    display.guides.dispose();
  }, [display]);

  // After vehicle motion and before BloomEffect renders the main camera at priority 1.
  useFrame(({ gl, scene }) => {
    if (!display) return;
    const { camera, target, panel, guides } = display;
    const car = carVisualRef.current;
    if (!car) return;
    if (!panel.parent) {
      const parent = car.getObjectByName("carbodyParent");
      parent?.add(panel);
      if (display.cluster) parent?.add(display.cluster.panel);
    }
    if (!panel.parent) return;

    const now = performance.now();
    const speed = wheelSpeedRef.current;
    const { keys, gear: selectedGear } = useInputStore.getState();
    const readout = drivingReadout(speed, keys, undefined, undefined, selectedGear);
    const { kmh, gear } = readout;
    const { mode, progress } = display.cameraSwitch(gear === "R", now, display.pending);
    display.pending = undefined;
    const changed = mode !== display.mode;
    const live = mode === "live" || mode === "hold";
    const interval = mode === "hold" && !speed ? 200 : REFRESH_MS;
    const refresh = live && (changed || now - lastRefresh.current >= interval);
    const paint = changed || now - display.lastUI >= UI_INTERVAL;
    if (!paint && !refresh) return;
    car.getWorldPosition(carPosition.current);
    car.getWorldQuaternion(carRotation.current);
    const steering = car.getObjectByName("zuoqianlunParent")?.rotation.y ?? 0;
    if (paint) {
      const { music, muted } = useAudioSettings.getState();
      const { period, rain } = useDrivingEnvironment.getState();
      const time = new Date().toTimeString().slice(0,5);
      const { x, z } = carPosition.current;
      const q = carRotation.current;
      const yaw = Math.atan2(2*(q.w*q.y-q.x*q.z), 1-2*(q.y*q.y+q.z*q.z));
      const scan = radar.current;
      const star = mode === "home" || mode === "map" ? lot.movingStar : null;
      // No canvas repaint or texture upload when the dashboard is unchanged.
      const signature = [mode, music, muted, display.hover, gear, kmh, time, period, rain, targets, bonusStarCollected, Math.round(progress*100),
        ...(star ? [Math.round(star.x*20), Math.round(star.z*20)] : []),
        Math.round(steering*50), scan.alerts?.map(d => Math.round(d*100)).join(","), ...scan.distances.map(d => Math.round(d*100)),
        ...(live ? [] : [Math.round(x*20), Math.round(z*20), Math.round(yaw*100)])].join("/");
      if (signature !== display.signature) {
        display.warning = drawCockpit(display.ctx, lot, { mode, progress, gear, kmh, steering, speed, time,
          hover: display.hover, music, muted,
          period, rain, targets, x, z, yaw, radar: scan });
        display.cluster?.update(readout);
        display.ui.needsUpdate = true;
        display.signature = signature;
        panel.material.uniforms.gain.value = (period === "night" ? 6 : period === "dusk" ? 3 : .75) + (rain ? 1.4 : 0);
      }
      display.mode = mode;
      display.lastUI = now;
      panel.visible = true;
    }
    if (!refresh) return;
    // Turning away from the centre console should not cost another scene pass.
    // Keep the camera timer and proximity alerts running while out of view.
    panel.updateWorldMatrix(true, false);
    display.projection.multiplyMatrices(mainCamera.projectionMatrix, mainCamera.matrixWorldInverse);
    if (!display.frustum.setFromProjectionMatrix(display.projection).intersectsObject(panel)) {
      lastRefresh.current = now;
      return;
    }
    cameraFocus.current.set(-0.55, 0, 0).applyQuaternion(carRotation.current).add(carPosition.current);
    camera.position.copy(cameraFocus.current);
    camera.position.y += 5.5;
    camera.up.set(1, 0, 0).applyQuaternion(carRotation.current);
    camera.lookAt(cameraFocus.current);

    guides.group.position.set(carPosition.current.x, 0, carPosition.current.z);
    guides.group.quaternion.copy(carRotation.current);
    guides.update(steering);

    const previousTarget = gl.getRenderTarget();
    const previousAutoClear = gl.autoClear;
    const previousShadowUpdate = gl.shadowMap.autoUpdate;

    // 仅在首次或缓存对象失效时扫描场景，避免每次刷新遍历整棵 3D 场景树
    if (
      !cachedHideTargetsRef.current ||
      cachedHideTargetsRef.current.some((obj) => !obj.parent)
    ) {
      const targets: Object3D[] = [];
      scene.traverse((object) => {
        if (object.name === "parking-carport-roof" || object.name === "ambient-particles") {
          targets.push(object);
        }
      });
      cachedHideTargetsRef.current = targets;
    }

    const hidden: Object3D[] = [];
    for (const object of cachedHideTargetsRef.current) {
      if (object.visible) {
        object.visible = false;
        hidden.push(object);
      }
    }

    panel.visible = false;
    scene.add(guides.group);
    try {
      gl.autoClear = true;
      gl.shadowMap.autoUpdate = false;
      gl.setRenderTarget(target);
      gl.render(scene, camera);
      lastRefresh.current = now;
    } finally {
      panel.visible = true;
      gl.setRenderTarget(previousTarget);
      gl.autoClear = previousAutoClear;
      gl.shadowMap.autoUpdate = previousShadowUpdate;
      guides.group.removeFromParent();
      for (const object of hidden) object.visible = true;
    }
  }, 0.5);

  return null;
}
