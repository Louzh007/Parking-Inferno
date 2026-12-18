import { deckDrift, iceSlip, iceSteering, jumpStep, lateralVelocity, rollingSpeed } from "../config/drivingChallenges";
import { hitsBarrier } from "../config/parkingCollision";
import { touchesRival } from "../config/garageRace";
import { touchesCoastCar } from "../config/coastTraffic";
import { createVehicleContacts, DAMAGE_SPEED } from "./parking/vehicleContacts";
import { soundEvent } from "../audio/events";
import { useCallback, useRef, useEffect, useLayoutEffect, useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { useApp, useInputStore, runtimeVehicleState } from "./state";
import { CarPaintMaterial } from "../Carpaint/CarPaintMaterial";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RigidBody, MeshCollider } from "@react-three/rapier";
import { getVehicleConfig, getVehiclePaint } from "../config/vehicles";
import { useDrivingEnvironment } from "../config/drivingEnvironment";
import { createSteeringWheel, STEERING_LOCK_DEG } from "./steeringWheel";
import { vehicleShadow } from "./vehicleShadow";
import { createVehicleLights } from "./vehicleLights";
import { cloneVehicleScene, disposeVehicleScene } from "./vehicleScene";

/** 设为 true 可线框查看凸包与车身是否对齐 */
const DEBUG_CAR_HULL = false;
/** 凸包缩放：可直接调这里（同时影响碰撞与可视化） */
const HULL_SCALE = [1, 1, 1];

function guardVehicleMaterial(shader) {
  // 无效的轮胎像素会在玻璃折射和泛光中扩散。保留有效像素的完整光照。
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
      if (any(isnan(normal)) || any(isinf(normal))) {
        normal = nonPerturbedNormal;
      }`,
    )
    .replace(
      "#include <opaque_fragment>",
      `#ifdef USE_TRANSMISSION
        vec4 glassColor = vec4(outgoingLight, material.transmissionAlpha);
        if (any(isnan(glassColor)) || any(isinf(glassColor))) discard;
      #else
        if (any(isnan(outgoingLight)) || any(isinf(outgoingLight))) {
          outgoingLight = diffuseColor.rgb;
        }
      #endif
      #include <opaque_fragment>`,
    );
}

const GameCar = ({
  currentModel = "xiaomi su7-action3",
  paintId = /** @type {string | undefined} */ (undefined),
  cameraMode = "orbit",
  carVisualRef = /** @type {import("react").RefObject<THREE.Group | null> | null} */ (null),
  keyPressed = undefined,
  enableSpaceJump = false,
  garageRace = /** @type {import("../config/garageRace").GarageRace | null} */ (null),
  coastTraffic = /** @type {import("../config/coastTraffic").CoastTraffic | null} */ (null),
  challenge = { theme: "", clock: { current: 0 }, fatalHit: { current: false } },
  frozen = false,
  fixedEdge = 0,
  onBarrierHit = /** @type {((index: number) => void) | undefined} */ (undefined),
  fixedZones = /** @type {readonly import("../config/parkingCollision").Barrier[] | undefined} */ (undefined),
  health,
  onCollision,
  onScrape = /** @type {(() => void) | undefined} */ (undefined),
  setWheelSpeed,
  setChetoufangxiang = undefined,
  carRBRef, // 从 App 传入，供 ParkingLevel 读取碰撞/位置信息
  initialPos = [0, 0, 0], // 新增：初始位置
  initialRotY = 0, // 新增：初始旋转
}) => {
  const wheelSpeedRef = useRef(0);
  const contacts = useMemo(createVehicleContacts, []);
  const lastBarrier = useRef(-1);
  const reportBarrier = (index) => {
    if (lastBarrier.current !== index) onBarrierHit?.(index);
    lastBarrier.current = index;
  };
  const lateral = useRef(0);
  const iceSteer = useRef(0);
  const tempVec3 = useRef(new THREE.Vector3()); // 预分配 Vector3 减少 GC
  const upAxisRef = useRef(new THREE.Vector3(0, 1, 0));
  const sideVecRef = useRef(new THREE.Vector3());
  const turnCenterRef = useRef(new THREE.Vector3());
  const relativePosRef = useRef(new THREE.Vector3());
  const verticalVelocityRef = useRef(0);
  const wasSpacePressedRef = useRef(false);
  const baseYRef = useRef(initialPos[1]);

  const getActiveKeys = () => keyPressed ?? useInputStore.getState().keys;

  const syncSpeed = (nextSpeed) => {
    if (nextSpeed === wheelSpeedRef.current) return;
    wheelSpeedRef.current = nextSpeed;
    runtimeVehicleState.wheelSpeed = nextSpeed;
    setWheelSpeed?.(nextSpeed);
  };

  useEffect(() => {
    runtimeVehicleState.wheelSpeed = 0;
    runtimeVehicleState.steerVisualDeg = 0;
    return () => {
      runtimeVehicleState.wheelSpeed = 0;
      runtimeVehicleState.steerVisualDeg = 0;
    };
  }, [currentModel]);

  // 根据健康值获取颜色（模拟车辆状态变化）
  const getHealthColor = () => {
    if (health > 90) return "#ffffec";
    if (health > 60) return "#ffcd17";
    if (health > 30) return "#ff7f17";
    if (health > 10) return "#ff0400";
    return "black";
  };

  const handleCollision = (event) => {
    const otherBody = event.other.rigidBody;
    const type = otherBody?.userData?.type;
    if (type === "ground" || type === "garage-rival" || type === "coast-car") return;
    stopAtObstacle(otherBody?.userData, otherBody?.handle);
  };

  const stopAtObstacle = (obstacle, handle) => {
    const speed = Math.abs(wheelSpeedRef.current);
    const isParkingStructure = obstacle?.type === "parking-structure";
    const contact = contacts.record(worldPos.current, wheelSpeedRef.current, isParkingStructure ? undefined : handle);
    if (contact) {
      soundEvent({ type: "contact", speed, surface: obstacle?.part });
      if (contact === "impact") onCollision(Math.floor(speed * 50));
      else onScrape?.();
    }
    // 去重仅影响计分和音效，重复顶墙时仍要停车回退。
    if (speed > DAMAGE_SPEED || isParkingStructure) {
      // 💥 碰撞瞬间停车：逻辑 1
      lateral.current = 0;
      iceSteer.current = 0;
      syncSpeed(0);

      // 🛡️ 坐标回退：逻辑 2 (防止穿墙卡死)
      if (lastValidPos.current) {
        worldPos.current.copy(lastValidPos.current);
        if (isParkingStructure) worldRotY.current = lastValidRotY.current;
      }
    }
  };

  // ✅ 用 ref 自己追踪世界坐标和朝向角
  const worldPos = useRef(new Vector3(...initialPos));
  const lastValidPos = useRef(new Vector3(...initialPos)); // 新增：记录上一帧有效位置
  const worldRotY = useRef(initialRotY);
  const lastValidRotY = useRef(initialRotY);

  // ✅ 挂载后立即把初始位置同步到 RigidBody，避免第一帧前出现瞬移
  useEffect(() => {
    baseYRef.current = initialPos[1];
    verticalVelocityRef.current = 0;
    wasSpacePressedRef.current = false;
    if (!carRBRef?.current) return;
    carRBRef.current.setNextKinematicTranslation({
      x: initialPos[0],
      y: initialPos[1],
      z: initialPos[2],
    });
    carRBRef.current.setNextKinematicRotation({
      x: 0,
      y: Math.sin(initialRotY / 2),
      z: 0,
      w: Math.cos(initialRotY / 2),
    });
  }, []); // 仅挂载时执行一次

  // 动态加载模型
  const vehicle = getVehicleConfig(currentModel);
  const { scene: loadedScene } = useGLTF(vehicle.modelPath);
  const { scene: activeHullRoot } = useGLTF(vehicle.hullPath);
  const shadow = useMemo(() => vehicleShadow(vehicle), [vehicle]);
  useEffect(() => () => shadow.dispose(), [shadow]);
  const lowBeam = useDrivingEnvironment((state) => state.period !== "day" || state.rain);
  const { scene, lights } = useMemo(() => {
    const scene = cloneVehicleScene(loadedScene);
    return { scene, lights: createVehicleLights(scene) };
  }, [loadedScene]);
  useEffect(() => () => disposeVehicleScene(scene), [scene]);
  const mergedHullGeometry = useMemo(() => {
    const geoms = [];
    activeHullRoot.updateWorldMatrix(true, true);
    activeHullRoot.traverse((child) => {
      if (child.isMesh && child.geometry) {
        const g = child.geometry.clone();
        g.applyMatrix4(child.matrixWorld);
        geoms.push(g);
      }
    });
    if (geoms.length === 0) return null;
    const hull = mergeGeometries(geoms);
    hull?.computeBoundingBox();
    return hull;
  }, [activeHullRoot]);
  useEffect(() => () => mergedHullGeometry?.dispose(), [mergedHullGeometry]);

  const paint = useApp((state) => getVehiclePaint(vehicle.id, paintId ?? state.paintByVehicle[vehicle.id]));
  const paintRef = useRef(paint);
  paintRef.current = paint;

  const applyPaintColor = useCallback((targetColor) => {
    if (carbodyMaterialsRef.current.length === 0 || !targetColor) return;

    requestAnimationFrame(() => {
      carbodyMaterialsRef.current.forEach((material) => {
        material.setColors(
          targetColor.color,
          targetColor.perl,
          targetColor.flake,
        );
      });
    });
  }, []);

  // 车辆参数
  const jiasudu = 0.003;
  // 码表把轮速 0.79 显示为 120 km/h；远洋甲板单独放宽到 68 km/h。
  const MAX_WHEEL_SPEED = challenge.theme === "carrier" ? 0.79 * 68 / 120 : 0.3;
  const TURN_ANGLE = 0.01;
  const WHEEL_RADIUS = vehicle.wheelRadius;
  const zhouju = vehicle.wheelbase;
  const MAX_TURN_ANGLE = 0.52;

  const carbodyRotationz = useRef(0);
  const carbodyRotationx = useRef(0);

  const xuanguajiasu = 0.0045;
  const MAX_xuanguajiao = 0.039;
  const MIN_xuanguajiao = -0.03;
  const xuanguajiasuzuoyou = 0.0015;
  const MAX_xuanguajiaozuoyou = 0.04;

  // 模型节点引用
  const modelRef = useRef(null);

  // ✅ carParent 作为 RigidBody 的子级
  // 本地坐标保持 (0,0,0)，位置由父级 RigidBody 控制
  // 这个 ref 只用于悬挂视觉动画（rotation）
  const carParent = useRef(null);
  const carbodyParent = useRef(null);
  const car_center_point = useRef(null);
  const cheyuandian = useRef(null);
  const zuoqianlunParent = useRef(null);
  const youqianlunParent = useRef(null);

  const wheelRefs = {
    zuoqianlun: useRef(null),
    youqianlun: useRef(null),
    zuohoulun: useRef(null),
    youhoulun: useRef(null),
  };

  const wheels = Object.values(wheelRefs);
  const carbodyMaterialsRef = useRef([]);
  const glassMaterialRef = useRef(null);

  // 首帧前设置材质，避免透明车窗先编译一次折射程序。
  useLayoutEffect(() => {
    if (!modelRef.current) return;

    carbodyMaterialsRef.current = [];
    const paintMaterialCache = new Map();

    modelRef.current.traverse((node) => {
      if (node.userData.yuanshiMaterial) {
        node.material = node.userData.yuanshiMaterial;
        delete node.userData.yuanshiMaterial;
      }
    });

    modelRef.current.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = false;
        node.receiveShadow = true;
      }

      if (node.name in wheelRefs) wheelRefs[node.name].current = node;
      if (node.name === "zuoqianlunParent") zuoqianlunParent.current = node;
      if (node.name === "youqianlunParent") youqianlunParent.current = node;
      if (node.name === "carbodyParent") carbodyParent.current = node;
      if (node.name === "car_center_point") car_center_point.current = node;
      if (node.name === "cheyuandian") {
        cheyuandian.current = node;
      }

      const visitMaterial = (material, slotIndex) => {
        if (!material) return;
        // SU7's black, zero-thickness glazing transmits essentially no RGB.
        // Alpha and environment reflections keep the tint without rendering
        // the entire opaque scene into an extra refraction buffer each frame.
        if (material.transmission > 0 && (material.name === "Car_window4" || material.name === "toumingboli")) {
          material.transmission = 0;
        }
        const hasTireNormalMap = material.name === "tire" && material.normalMap;
        if ((hasTireNormalMap || material.transmission > 0) &&
            material.onBeforeCompile !== guardVehicleMaterial) {
          material.onBeforeCompile = guardVehicleMaterial;
          material.needsUpdate = true;
        }
        if (material.name === "Car_body") {
          if (!node.userData.yuanshiMaterial) {
            node.userData.yuanshiMaterial = Array.isArray(node.material)
              ? [...node.material]
              : node.material.clone();
          }
          const cacheKey = `${material.aoMap?.uuid ?? ""}_${material.normalMap?.uuid ?? ""}`;
          let customPaint = paintMaterialCache.get(cacheKey);
          if (!customPaint) {
            // 游戏模式下关闭昂贵的 3D Voronoi 闪粉和 PSRD 橘皮，仅保留金属漆与珠光清漆质感
            customPaint = new CarPaintMaterial(material, {
              enableMicroDetail: false,
            });
            paintMaterialCache.set(cacheKey, customPaint);
            carbodyMaterialsRef.current.push(customPaint);
          }
          if (Array.isArray(node.material)) {
            node.material[slotIndex] = customPaint;
          } else {
            node.material = customPaint;
          }
        }
        if (material.name === "Car_window") glassMaterialRef.current = material;
      };

      if (Array.isArray(node.material)) {
        node.material.forEach((m, i) => visitMaterial(m, i));
      } else {
        visitMaterial(node.material, 0);
      }
    });
    applyPaintColor(paintRef.current);
  }, [applyPaintColor, currentModel]);

  // 颜色切换
  useEffect(() => {
    applyPaintColor(paint);
  }, [applyPaintColor, paint]);

  const steeringWheel = useRef(null);
  useEffect(() => {
    if (cameraMode !== "cockpit") return;
    const wheel = createSteeringWheel(scene, currentModel);
    steeringWheel.current = wheel;
    return () => {
      steeringWheel.current = null;
      wheel?.dispose();
    };
  }, [scene, currentModel, cameraMode]);

  // The exterior assets use dark, reflective glass. Keep a clear view from
  // inside, and restore the cloned materials exactly when leaving the cabin.
  useEffect(() => {
    if (cameraMode !== "cockpit") return;

    const originals = new Map();
    scene.traverse((node) => {
      if (!node.isMesh) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      materials.forEach((material) => {
        if (!material || originals.has(material)) return;
        const isCabinGlass = /^Car_window/.test(material.name)
          || material.name === "toumingboli"
          || material.name === "YU7_D_Glass"
          || material.name === "mat_3d66-VRayMtl-22009778-078";
        if (!isCabinGlass) return;

        const original = {
          opacity: material.opacity,
          transparent: material.transparent,
          depthWrite: material.depthWrite,
        };
        for (const property of ["metalness", "envMapIntensity", "transmission"]) {
          if (property in material) original[property] = material[property];
        }
        originals.set(material, original);

        material.opacity = 0.08;
        material.transparent = true;
        material.depthWrite = false;
        if ("metalness" in material) material.metalness = 0;
        if ("envMapIntensity" in material) material.envMapIntensity = 0.15;
        if ("transmission" in material) material.transmission = 0;
        material.needsUpdate = true;
      });
    });

    return () => {
      originals.forEach((original, material) => {
        Object.assign(material, original);
        material.needsUpdate = true;
      });
    };
  }, [cameraMode, scene]);

  // 悬挂：加速/刹车抬头压头（纯视觉，只改 carbodyParent 本地旋转）
  function update_xuangua(step, activeKeys) {
    if (!carbodyParent.current) return;
    let currentRotationz = carbodyRotationz.current;
    const atMaxSpeed =
      Math.abs(wheelSpeedRef.current) >= MAX_WHEEL_SPEED - 0.01;

    if (activeKeys.w && !atMaxSpeed) {
      currentRotationz = Math.min(
        currentRotationz + xuanguajiasu * step,
        MAX_xuanguajiao,
      );
    } else if (activeKeys.s && !atMaxSpeed) {
      currentRotationz = Math.max(
        currentRotationz - xuanguajiasu * step,
        MIN_xuanguajiao,
      );
    } else {
      const suspensionDamping = Math.pow(0.98, step);
      if (currentRotationz > 0) {
        currentRotationz *= suspensionDamping;
        if (currentRotationz < 0.001) currentRotationz = 0;
      } else if (currentRotationz < 0) {
        currentRotationz *= suspensionDamping;
        if (currentRotationz > -0.001) currentRotationz = 0;
      }
    }
    carbodyRotationz.current = currentRotationz;

  }

  // 悬挂：左右转弯摆动（纯视觉）
  function update_xuangua_zuoyou(step, activeKeys, steerInput) {
    if (!carbodyParent.current) return;
    if (Math.abs(wheelSpeedRef.current) < 0.015) return;

    let currentRotationx = carbodyRotationx.current;
    const turnLeft = activeKeys.a || (steerInput !== null && steerInput > 0.12);
    const turnRight = activeKeys.d || (steerInput !== null && steerInput < -0.12);
    if (turnLeft && !turnRight) {
      currentRotationx = Math.min(
        currentRotationx + xuanguajiasuzuoyou * step,
        MAX_xuanguajiaozuoyou,
      );
    } else if (turnRight && !turnLeft) {
      currentRotationx = Math.max(
        currentRotationx - xuanguajiasuzuoyou * step,
        -MAX_xuanguajiaozuoyou,
      );
    } else {
      if (Math.abs(currentRotationx) > 0) {
        currentRotationx *= Math.pow(0.98, step);
        if (Math.abs(currentRotationx) < 0.001) currentRotationx = 0;
      }
    }
    carbodyRotationx.current = currentRotationx;

  }

  useFrame((_, delta) => {
    if (
      !modelRef.current ||
      !carRBRef?.current ||
      !zuoqianlunParent.current ||
      !youqianlunParent.current ||
      !carbodyParent.current
    )
      return;

    if (frozen || challenge.fatalHit.current) return;
    const activeKeys = getActiveKeys();
    const { theme, clock } = challenge;
    const slip = theme === "iceland" ? iceSlip(worldPos.current.z, wheelSpeedRef.current) : 0;

    // 帧率无关：以 60fps 为基准进行步长归一化，避免低帧机器车速变慢
    const dt = Math.min(delta, 1 / 30);
    const step = dt * 60;
    const isSpacePressed = Boolean(activeKeys.space);
    const justPressedSpace = isSpacePressed && !wasSpacePressedRef.current;

    // 多段跳（可空中叠加）：只有「按下瞬间」触发，长按不会重复触发
    wasSpacePressedRef.current = isSpacePressed;
    const height = worldPos.current.y - baseYRef.current;
    if ((enableSpaceJump && justPressedSpace) || height > 0) {
      const jump = jumpStep(height, verticalVelocityRef.current, enableSpaceJump && justPressedSpace, dt);
      worldPos.current.y = baseYRef.current + jump.height;
      verticalVelocityRef.current = jump.velocity;
    }

    // ---- 轮速更新 ----
    const acceleration = jiasudu * (1 - .28 * slip);
    if (activeKeys.w && !activeKeys.s) {
      const newSpeed = Math.min(
        wheelSpeedRef.current + acceleration * step,
        MAX_WHEEL_SPEED,
      );
      syncSpeed(newSpeed);
    } else if (activeKeys.s && !activeKeys.w) {
      const newSpeed = Math.max(
        wheelSpeedRef.current - acceleration * step,
        -MAX_WHEEL_SPEED,
      );
      syncSpeed(newSpeed);
    } else if (wheelSpeedRef.current !== 0) {
      syncSpeed(rollingSpeed(wheelSpeedRef.current, !!(activeKeys.s && activeKeys.w), slip, step));
    }

    const selectedGear = useInputStore.getState().gear;
    const touchSteer = runtimeVehicleState.steerInput;
    lights.update(activeKeys, wheelSpeedRef.current, lowBeam, delta, selectedGear, touchSteer);

    // ---- 旋转轮胎（纯视觉，改本地旋转完全没问题）----
    if (wheelSpeedRef.current !== 0) {
      for (const wheel of wheels) {
        if (wheel.current)
          wheel.current.rotation.z -= wheelSpeedRef.current * step;
      }
    }

    // ---- 转向（纯视觉，改前轮父级本地旋转）----
    if (touchSteer !== null) {
      // 移动端方向盘连续模拟输入：高响应平滑追踪目标转角，松手后交回自动回正逻辑
      const targetAngle = THREE.MathUtils.clamp(touchSteer, -1, 1) * MAX_TURN_ANGLE;
      const follow = 1 - Math.exp(-26 * dt);
      const nextAngle =
        zuoqianlunParent.current.rotation.y +
        (targetAngle - zuoqianlunParent.current.rotation.y) * follow;
      zuoqianlunParent.current.rotation.y = nextAngle;
      youqianlunParent.current.rotation.y = nextAngle;
    } else {
      if (activeKeys.a) {
        zuoqianlunParent.current.rotation.y = Math.min(
          zuoqianlunParent.current.rotation.y + TURN_ANGLE * step,
          MAX_TURN_ANGLE,
        );
        youqianlunParent.current.rotation.y = Math.min(
          youqianlunParent.current.rotation.y + TURN_ANGLE * step,
          MAX_TURN_ANGLE,
        );
      }
      if (activeKeys.d) {
        zuoqianlunParent.current.rotation.y = Math.max(
          zuoqianlunParent.current.rotation.y - TURN_ANGLE * step,
          -MAX_TURN_ANGLE,
        );
        youqianlunParent.current.rotation.y = Math.max(
          youqianlunParent.current.rotation.y - TURN_ANGLE * step,
          -MAX_TURN_ANGLE,
        );
      }
      if ((!activeKeys.a && !activeKeys.d) || (activeKeys.a && activeKeys.d)) {
        const steerReturnFactor = Math.pow(0.9, step);
        zuoqianlunParent.current.rotation.y *= steerReturnFactor;
        youqianlunParent.current.rotation.y *= steerReturnFactor;

        const newRotation = carbodyRotationx.current * Math.pow(0.95, step);
        carbodyRotationx.current =
          Math.abs(newRotation) < 0.002 ? 0 : newRotation;
      }
    }
    if (Math.abs(zuoqianlunParent.current.rotation.y) < 0.001) {
      zuoqianlunParent.current.rotation.y = 0;
      youqianlunParent.current.rotation.y = 0;
    }

    const cockpitWheelRad = steeringWheel.current?.update(
      zuoqianlunParent.current.rotation.y,
      MAX_TURN_ANGLE,
      delta,
    );
    // 与车内 3D 方向盘 1:1 实时同步转角（车内视角直接读取 3D 方向盘弧度，车外视角按相同 ±120° 锁止角映射）
    runtimeVehicleState.steerVisualDeg =
      typeof cockpitWheelRad === "number"
        ? -(cockpitWheelRad * 180) / Math.PI
        : -(zuoqianlunParent.current.rotation.y / MAX_TURN_ANGLE) * STEERING_LOCK_DEG;

    // Keep driver and interior on the same rigid frame. The exaggerated
    // suspension pose is for the exterior camera only.
    const moving = Math.abs(wheelSpeedRef.current) >= 0.01;
    if (moving) {
      update_xuangua(step, activeKeys);
      update_xuangua_zuoyou(step, activeKeys, touchSteer);
    } else {
      carbodyRotationz.current *= Math.pow(.95, step);
      carbodyRotationx.current *= Math.pow(.95, step);
    }
    const exterior = cameraMode !== "cockpit";
    carbodyParent.current.rotation.z = exterior ? carbodyRotationz.current : 0;
    carbodyParent.current.rotation.x = exterior ? carbodyRotationx.current : 0;

    // ---- 停车时不计算移动，直接返回 ----
    if (!moving) {
      lateral.current = 0;
      iceSteer.current = 0;
      lastValidPos.current.copy(worldPos.current); // 即使静止也更新有效位置
      lastValidRotY.current = worldRotY.current;
      carRBRef.current.setNextKinematicTranslation({
        x: worldPos.current.x,
        y: worldPos.current.y,
        z: worldPos.current.z,
      });
      carRBRef.current.setNextKinematicRotation({
        x: 0,
        y: Math.sin(worldRotY.current / 2),
        z: 0,
        w: Math.cos(worldRotY.current / 2),
      });
      return;
    }

    // 在计算新位置之前，记录当前有效位置
    contacts.beginStep(worldPos.current, wheelSpeedRef.current);
    lastValidPos.current.copy(worldPos.current);
    lastValidRotY.current = worldRotY.current;

    // ---- 核心移动逻辑：计算新位置写入 worldPos/worldRotY ----
    const zhuanxiangjiao = zuoqianlunParent.current.rotation.y;
    const zuoyoufangxiang = Math.sign(zhuanxiangjiao);

    // 基于自己追踪的 worldRotY 计算前进方向
    const forwardDir = tempVec3.current
      .set(Math.cos(worldRotY.current), 0, -Math.sin(worldRotY.current))
      .normalize();

    if (setChetoufangxiang) setChetoufangxiang(forwardDir.clone());

    if (theme === "iceland") {
      // Rotate the travel direction away from the nose without adding speed.
      const speed = wheelSpeedRef.current;
      const distance = speed * WHEEL_RADIUS * step;
      iceSteer.current = iceSteering(iceSteer.current, zhuanxiangjiao, slip, dt);
      const yawDelta = distance * Math.tan(iceSteer.current) / zhouju;
      lateral.current = lateralVelocity(lateral.current, speed, yawDelta, slip, dt);
      const heading = worldRotY.current + yawDelta/2 - Math.asin(lateral.current / speed);
      worldPos.current.x += distance * Math.cos(heading);
      worldPos.current.z -= distance * Math.sin(heading);
      worldRotY.current += yawDelta;
    } else if (Math.abs(zhuanxiangjiao) < 0.01) {
      // 直行
      const moveDistance = wheelSpeedRef.current * WHEEL_RADIUS * step;
      worldPos.current.add(forwardDir.multiplyScalar(moveDistance));
    } else {
      // 转弯（阿克曼转向公式，逻辑和原来完全一样）
      const moveDistance =
        zuoyoufangxiang * wheelSpeedRef.current * WHEEL_RADIUS * step;
      const turnRadius = zhouju / Math.tan(Math.abs(zhuanxiangjiao));
      const turnAngle = moveDistance / turnRadius;

      const side = sideVecRef.current
        .copy(forwardDir)
        .cross(upAxisRef.current)
        .multiplyScalar(zuoyoufangxiang || 1)
        .normalize();
      const turnCenter = turnCenterRef.current
        .copy(worldPos.current)
        .addScaledVector(side, turnRadius);
      const relativePos = relativePosRef.current
        .copy(worldPos.current)
        .sub(turnCenter);
      relativePos.applyAxisAngle(upAxisRef.current, -turnAngle);
      worldPos.current.copy(turnCenter).add(relativePos);
      worldRotY.current += turnAngle;
    }

    if (theme === "carrier") {
      worldPos.current.x += deckDrift(clock.current, wheelSpeedRef.current) * step;
    }

    // 预判使用即将提交给 Rapier 的车体底面，不能拿上一帧的刚体高度判断跳跃。
    const bottom = enableSpaceJump
      ? worldPos.current.y + (mergedHullGeometry?.boundingBox?.min.y ?? 0) * HULL_SCALE[1]
      : -Infinity;
    if (fixedZones && hitsBarrier(worldPos.current.x, worldPos.current.z,
      worldRotY.current, vehicle.footprint, fixedEdge, fixedZones, onBarrierHit && reportBarrier, bottom)) {
      stopAtObstacle({ type: "parking-structure", part: "wall" });
    } else if (garageRace?.pose && touchesRival({
      x: worldPos.current.x, z: worldPos.current.z, yaw: worldRotY.current,
    }, vehicle.footprint, garageRace.pose)) {
      stopAtObstacle({ type: "parking-structure", part: "lixiangbaimo" });
    } else if (coastTraffic && [coastTraffic.lead, coastTraffic.follow].some(car =>
      bottom <= car.height && touchesCoastCar({
        x: worldPos.current.x, z: worldPos.current.z, yaw: worldRotY.current,
      }, vehicle.footprint, car))) {
      stopAtObstacle({ type: "parking-structure", part: "lixiangbaimo" });
    } else {
      lastBarrier.current = -1;
    }

    // ✅ 通过物理 API 驱动 RigidBody，carParent 作为子级自动跟随
    // 碰到障碍物时，物理引擎会阻止 RigidBody 移动，worldPos 也就停在那里
    carRBRef.current.setNextKinematicTranslation({
      x: worldPos.current.x,
      y: worldPos.current.y,
      z: worldPos.current.z,
    });
    carRBRef.current.setNextKinematicRotation({
      x: 0,
      y: Math.sin(worldRotY.current / 2),
      z: 0,
      w: Math.cos(worldRotY.current / 2),
    });

  }, -0.5);

  return (
    // ✅ RigidBody 负责物理位置和碰撞
    // carParent 作为子级，本地坐标 (0,0,0) 不动，只做悬挂 rotation 动画
    <RigidBody
      ref={carRBRef}
      position={initialPos}
      rotation={[0, initialRotY, 0]}
      userData={{ type: "player-car" }}
      type="kinematicPosition"
      colliders={false} //禁用汽车自动生成的物理碰撞盒，用下方自定义的碰撞盒
      includeInvisible
      onCollisionEnter={handleCollision}
    >
      {/* 每个车型使用自己的低面数凸包，避免用展示网格计算物理碰撞。 */}
      <MeshCollider type="hull">
        <mesh
          geometry={mergedHullGeometry}
          scale={HULL_SCALE}
          visible={false}
          raycast={() => null}
        >
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </MeshCollider>
      {/* 车辆发光条（模拟霓虹灯/状态灯） */}
      {/* <mesh castShadow receiveShadow position={[0.15, 1, 0]}>
        <boxGeometry args={[0.03, 0.03, 0.5]} />
        <meshStandardMaterial
          color={getHealthColor()}
          emissive={getHealthColor()} // 发光颜色与健康值关联
          emissiveIntensity={1}
        />
      </mesh> */}
      {DEBUG_CAR_HULL && mergedHullGeometry && (
        <mesh
          geometry={mergedHullGeometry}
          scale={HULL_SCALE}
          raycast={() => null}
        >
          <meshBasicMaterial
            color="#00ff00"
            wireframe
            transparent
            opacity={0.35}
            depthTest
          />
        </mesh>
      )}
      {/* 视觉模型：位置由父级 RigidBody 驱动，本地 position 保持 (0,0,0) */}
      <group ref={carVisualRef}>
        <group ref={carParent}>
          <primitive object={scene} ref={modelRef} />
          <primitive object={lights.beams} />
          <mesh geometry={shadow} castShadow raycast={() => null}>
            <meshBasicMaterial depthWrite={false} colorWrite={false} shadowSide={THREE.DoubleSide} />
          </mesh>
        </group>
      </group>
    </RigidBody>
  );
};

export default GameCar;
