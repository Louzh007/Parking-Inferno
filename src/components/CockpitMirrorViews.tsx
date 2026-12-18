import { SCENERY_LAYER } from "./parking/sceneLayers";
import { runtimeVehicleState } from "./state";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import {
  AgXToneMapping,
  HalfFloatType,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from "three";

export type MirrorViewports = readonly [RefObject<HTMLDivElement | null>, RefObject<HTMLDivElement | null>];

interface CockpitMirrorViewsProps {
  carVisualRef: RefObject<Object3D | null>;
  halfWidth: number;
  viewports: MirrorViewports;
}

const MIRROR_WIDTH = 320;
const MIRROR_HEIGHT = 192;

export function CockpitMirrorViews({ carVisualRef, halfWidth, viewports }: CockpitMirrorViewsProps) {
  const schedule = useRef({ next: 0, side: 0, width: 0, height: 0, dpr: 0 });
  const carPosition = useRef(new Vector3());
  const carRotation = useRef(new Quaternion());
  const lookAt = useRef(new Vector3());
  const savedViewport = useRef(new Vector4());

  const mirrors = useMemo(() => [-1, 1].map((side) => {
    const target = new WebGLRenderTarget(MIRROR_WIDTH, MIRROR_HEIGHT, { type: HalfFloatType });
    // Match the horizontal reversal of an optical mirror.
    target.texture.repeat.x = -1;
    target.texture.offset.x = 1;
    const camera = new PerspectiveCamera(44, MIRROR_WIDTH / MIRROR_HEIGHT, 0.04, 60);
    camera.layers.enable(SCENERY_LAYER);
    return {
      side,
      target,
      camera,
      viewport: new Vector4(),
    };
  }), []);

  const blit = useMemo(() => {
    const scene = new Scene();
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
    camera.position.z = 1;
    const geometry = new PlaneGeometry(2, 2);
    const material = new MeshBasicMaterial({ map: mirrors[0].target.texture, depthTest: false, depthWrite: false });
    scene.add(new Mesh(geometry, material));
    return { scene, camera, geometry, material };
  }, [mirrors]);

  useEffect(() => () => {
    for (const mirror of mirrors) mirror.target.dispose();
    blit.geometry.dispose();
    blit.material.dispose();
  }, [mirrors, blit]);

  // BloomEffect draws the main view at priority 1. Draw the small feeds on top.
  useFrame(({ gl, scene, clock, size }, delta) => {
    const car = carVisualRef.current;
    const [left, right] = viewports;
    if (!car || !left.current || !right.current || gl.getRenderTarget() !== null) return;

    const timing = schedule.current;
    const now = clock.elapsedTime;
    const dpr = gl.getPixelRatio();
    // Mirror frames are fixed to the canvas. Read layout on resize only.
    const resized = size.width !== timing.width || size.height !== timing.height || dpr !== timing.dpr;
    if (resized) {
      timing.width = size.width;
      timing.height = size.height;
      timing.dpr = dpr;
      const canvas = gl.domElement.getBoundingClientRect();
      const openings = [left.current, right.current];
      mirrors.forEach(({ viewport, target }, index) => {
        const opening = openings[index].getBoundingClientRect();
        viewport.set(opening.left - canvas.left, canvas.bottom - opening.bottom, opening.width, opening.height);
        // Supersample the visible pixels in 40px steps, keeping the 5:3 crop.
        const width = Math.min(MIRROR_WIDTH, Math.max(160, 40 * Math.ceil(opening.width*dpr*1.25/40)));
        target.setSize(width, width * MIRROR_HEIGHT / MIRROR_WIDTH);
      });
    }
    const { autoClear, toneMapping } = gl;
    const scissorTest = gl.getScissorTest();
    const shadowAutoUpdate = gl.shadowMap.autoUpdate;
    const matrixAutoUpdate = scene.matrixWorldAutoUpdate;
    gl.getViewport(savedViewport.current);

    try {
      if (resized || now >= timing.next) {
        car.getWorldPosition(carPosition.current);
        car.getWorldQuaternion(carRotation.current);
        // Alternate feeds to spread scene submissions across frames. Populate
        // both on first use and don't halve the refresh rate on slow devices.
        const interval = runtimeVehicleState.wheelSpeed ? 1/20 : 1/12;
        const both = resized || delta >= interval;
        gl.autoClear = true;
        gl.shadowMap.autoUpdate = false;
        // The main camera has already updated all world matrices this frame.
        scene.matrixWorldAutoUpdate = false;

        mirrors.forEach(({ side, target, camera, viewport }, index) => {
          if ((!both && index !== timing.side) || viewport.z <= 0 || viewport.w <= 0) return;

          // Vehicle coordinates: +X is forward and -Z is the driver's left.
          camera.position.set(0.34, 0.55, side * (halfWidth + 0.15))
            .applyQuaternion(carRotation.current).add(carPosition.current);
          lookAt.current.set(-1, -0.24, side * 0.26)
            .applyQuaternion(carRotation.current).add(camera.position);
          camera.lookAt(lookAt.current);
          gl.setRenderTarget(target);
          gl.render(scene, camera);
        });

        timing.side = 1 - timing.side;
        timing.next = both ? now + interval : Math.max(now, timing.next + interval/2);
        gl.setRenderTarget(null);
      }

      gl.autoClear = false;
      gl.setScissorTest(false);
      gl.toneMapping = AgXToneMapping;
      for (const { target, viewport } of mirrors) {
        if (viewport.z <= 0 || viewport.w <= 0) continue;
        gl.setViewport(viewport);
        blit.material.map = target.texture;
        gl.render(blit.scene, blit.camera);
      }
    } finally {
      scene.matrixWorldAutoUpdate = matrixAutoUpdate;
      gl.setRenderTarget(null);
      gl.setViewport(savedViewport.current);
      gl.setScissorTest(scissorTest);
      gl.autoClear = autoClear;
      gl.toneMapping = toneMapping;
      gl.shadowMap.autoUpdate = shadowAutoUpdate;
    }
  }, 2);

  return null;
}
