import { preloadLevel, preloadVehicle } from "./components/parking/levelAssets";
import DeckNotice from "./components/ui/DeckNotice";
import { BREACH_SECONDS } from "./config/coastBreach";
import { enterSceneWeather, useDrivingEnvironment } from "./config/drivingEnvironment";
import { Group } from "three";
import type { RapierRigidBody } from "@react-three/rapier";
import { Suspense, lazy, useRef, useState, useEffect, useLayoutEffect, useCallback, useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import type { DrivingCameraMode } from "./components/GameCamera";
import type { MirrorViewports } from "./components/CockpitMirrorViews";
import { Lights } from "./components/Lights";

// 导入拆分的UI组件
import Logo from "./components/ui/Logo";
import ControlButtons from "./components/ui/ControlButtons";
import GameSpeedMeter from "./components/ui/GameSpeedMeter";
import { ZhuanchangVideo } from "./components/ui/zhuanchangVideo";
import { DrivingResolution } from "./components/DrivingResolution";
import { BloomEffect } from "./components/BloomEffect";
import {
  runtimeVehicleState,
  useGameTimerStore,
  useInputStore,
} from "./components/state";
import Huangjing from "./components/huangjing";
import { LevelLoading } from "./components/ui/LevelLoading";
import { prepareIntroArt } from "./components/ui/introArt";
import { GameStartIntro } from "./components/ui/GameStartIntro";
import { GAME_LEVELS } from "./config/gameLevels";
import {
  loadLevelProgress,
  recordLevelWin,
  subscribeLevelProgress,
  type LevelProgressMap,
  type WinStarSummary,
} from "./config/levelProgress";
import { evaluateWin, updateCockpitPhase, type CockpitPhase } from "./config/gameScoring";
import { useMusicController } from "./audio/useMusicController";
import {
  customMapToGameLevel,
  type CustomMap,
} from "./config/customLevels";
import type { GameLevel } from "./config/gameLevels";
import GameToolbar from "./components/ui/GameToolbar";
import CockpitMirrorOverlay from "./components/ui/CockpitMirrorOverlay";
import { getVehicleConfig } from "./config/vehicles";

// 按需加载 2400+ 行关卡编辑器，避免拖慢游戏首屏
const loadLevelEditor = () => import("./components/LevelEditor");
const loadGamePhysicsScene = () => import("./components/GamePhysicsScene");
const loadGameHUD = () =>
  import("./components/ui/GameHUD").then((m) => ({ default: m.GameHUD }));

const LevelEditor = lazy(loadLevelEditor);
const GamePhysicsScene = lazy(loadGamePhysicsScene);
const GameHUD = lazy(loadGameHUD);

const preloadGameChunks = () => {
  void loadGamePhysicsScene();
  void loadGameHUD();
};

/**
 * 开发测试开关：设为 true 时，所有关卡从一开始就视为已解锁，
 * 可在结算弹窗里直接选择后续关卡（例如快速测试第 6 关）。
 * 正式流程请保持 false（仍按通关进度逐关解锁）。
 */
const UNLOCK_ALL_LEVELS_FOR_TEST = true;

const compactScreen = window.matchMedia(
  "(max-width: 740px), (max-height: 540px) and (max-width: 1100px), (pointer: coarse) and (max-width: 1100px)",
);

function App() {
  const [compact, setCompact] = useState(compactScreen.matches);
  useEffect(() => {
    const sync = () => setCompact(compactScreen.matches);
    compactScreen.addEventListener("change", sync);
    return () => compactScreen.removeEventListener("change", sync);
  }, []);


  // 1. 全局状态管理（对应原JS的全局变量）
  // 自定义地图没有预设车型时使用的默认车辆
  const [selectedModel, setSelectedModel] = useState("xiaomi su7-action3");
  const [levelModel, setLevelModel] = useState<string>();
  const [levelPaints, setLevelPaints] = useState<Record<string, string>>(() => {
    const initial = GAME_LEVELS[0].initialVehicle;
    return initial ? { [initial.modelId]: initial.paintId } : {};
  });

  const [drivingCameraMode, setDrivingCameraMode] = useState<DrivingCameraMode>("orbit");
  const drivingCameraModeRef = useRef<DrivingCameraMode>("orbit");
  const cockpitPhase = useRef<CockpitPhase>("starting");
  const [gameDprLimit, setGameDprLimit] = useState(1.5);
  const [readySession, setReadySession] = useState(-1);
  const [transition, setTransition] = useState<"entry" | "switch" | "intro" | null>("entry");
  const gameIntroActive = transition === "intro";
  const loadingLevel = transition === "entry" || transition === "switch";
  const finishLoading = useCallback(() => {
    setTransition(phase => phase === "entry" ? "intro" : null);
  }, []);
  const [isLevelEditorOpen, setIsLevelEditorOpen] = useState(false);
  const [editorBackDestination, setEditorBackDestination] = useState<
    "official-game" | "custom-game"
  >("official-game");
  const [customLevelConfig, setCustomLevelConfig] = useState<GameLevel | null>(
    null,
  );

  const gameCarRBRef = useRef<RapierRigidBody | null>(null); // 游戏版车辆的刚体引用（传递给 ParkingLevel 组件）
  const gameCarVisualRef = useRef<Group>(null);
  const leftMirrorViewport = useRef<HTMLDivElement>(null);
  const rightMirrorViewport = useRef<HTMLDivElement>(null);
  const mirrorViewports = useMemo<MirrorViewports>(() => [leftMirrorViewport, rightMirrorViewport], []);

  const wheelSpeedRef = useRef(0); // 车轮转速（同步给物理碰撞、码表、相机与音效，不触发 App 重渲染）

  const syncWheelSpeed = useCallback((speed: number) => {
    wheelSpeedRef.current = speed;
    runtimeVehicleState.wheelSpeed = speed;
  }, []);

  const [health, setHealth] = useState(100); // 车辆健康度

  // --- 游戏逻辑相关状态 ---
  const [levelProgress, setLevelProgress] = useState<LevelProgressMap>(() =>
    loadLevelProgress(),
  );
  const levelProgressRef = useRef<LevelProgressMap>(levelProgress);
  useEffect(() => subscribeLevelProgress(
    () => levelProgressRef.current,
    (nextMap) => {
      levelProgressRef.current = nextMap;
      setLevelProgress(nextMap);
    },
  ), []);
  const [levelIndex, setLevelIndex] = useState(0);
  const maxUnlockedLevelIndex = useMemo(() => {
    if (UNLOCK_ALL_LEVELS_FOR_TEST) return GAME_LEVELS.length - 1;
    let highestUnlocked = 0;
    for (let i = 0; i < GAME_LEVELS.length; i++) {
      if (levelProgress[GAME_LEVELS[i].id]?.passed) {
        highestUnlocked = Math.min(GAME_LEVELS.length - 1, i + 1);
      }
    }
    return highestUnlocked;
  }, [levelProgress]);
  const [wallet, setWallet] = useState(GAME_LEVELS[0].wallet);
  const [collisionCount, setCollisionCount] = useState(0);
  const collisionCountRef = useRef(0);
  const [bonusStarCollected, setBonusStarCollected] = useState(false);
  const bonusStarCollectedRef = useRef(false);
  const [winStarSummary, setWinStarSummary] = useState<WinStarSummary | null>(null);
  const levelIds = useMemo(() => GAME_LEVELS.map((l) => l.id), []);
  const [gameResult, setGameResult] = useState<"win" | "lose" | null>(null);
  const [fatalHit, setFatalHit] = useState<"flightImpact" | "flight" | "hoist" | "garageRace" | "crushed" | null>(null);
  // 只有战机撞击保留 600ms 接触画面，吊物碰撞立即显示结算。
  useEffect(() => {
    if (fatalHit !== "flightImpact") return;
    const timer = window.setTimeout(() => setFatalHit("flight"), 600);
    return () => window.clearTimeout(timer);
  }, [fatalHit]);
  const [notice, setNotice] = useState("");
  const [celebrating, setCelebrating] = useState(false);
  useEffect(() => {
    if (!celebrating) return;
    const finish = () => setCelebrating(false);
    const skip = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "Enter") finish(); };
    const timer = window.setTimeout(finish, BREACH_SECONDS * 1000);
    window.addEventListener("keydown", skip);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", skip);
    };
  }, [celebrating]);
  const [targetSpotId, setTargetSpotId] = useState("");
  const [resetKey, setResetKey] = useState(0); // 用于强制重置组件
  const gameEndedRef = useRef(false);
  // 第四关抢位失利后仍可驾驶，只在倒计时归零时结算。
  const rivalClaimedRef = useRef(false);

  const currentLevelConfig = customLevelConfig ?? GAME_LEVELS[levelIndex];
  const isCustomGame = customLevelConfig !== null;
  const preset = currentLevelConfig.initialVehicle;
  const currentModel = preset ? levelModel ?? preset.modelId : selectedModel;
  const levelPaint = preset ? levelPaints[currentModel] : undefined;
  const theme = currentLevelConfig.theme;
  useLayoutEffect(() => {
    if (theme === "coast") return enterSceneWeather("day");
    if (theme === "desert") {
      // 荒漠没有降雨选项：暂存原天气并强制无雨，离开时恢复。
      return enterSceneWeather(useDrivingEnvironment.getState().period);
    }
    if (theme === "roof" || theme === "carrier" || theme === "iceland" || theme === "garage") {
      return enterSceneWeather(theme === "carrier" ? "dusk" : "night");
    }
  }, [theme]);
  // 某些关卡进入后自动降雨；离开或重试时按关卡重新应用，玩家仍可在环境面板里手动关闭。
  useLayoutEffect(() => {
    if (!currentLevelConfig.arrivalRain) return;
    return enterSceneWeather(useDrivingEnvironment.getState().period, true);
  }, [currentLevelConfig, resetKey]);
  const sceneReady = readySession === resetKey;
  const playing = sceneReady && !transition && !gameResult;
  const showCockpitFeeds = playing && drivingCameraMode === "cockpit";
  const currentVehicle = getVehicleConfig(currentModel);

  // 切换关卡或重置时
  const resetGame = useCallback(
    (config: GameLevel, mode: "entry" | "switch" = "switch") => {
      preloadLevel(config);
      const initial = config.initialVehicle;
      setLevelModel(undefined);
      setLevelPaints(initial ? { [initial.modelId]: initial.paintId } : {});
      setTransition(mode);
      setTargetSpotId("");
      setWallet(config.wallet);
      setCollisionCount(0);
      collisionCountRef.current = 0;
      bonusStarCollectedRef.current = false;
      setBonusStarCollected(false);
      setWinStarSummary(null);
      cockpitPhase.current = "starting";
      setGameResult(null);
      setNotice("");
      setFatalHit(null);
      setCelebrating(false);
      useGameTimerStore.getState().setRemainingTime(config.timeLimitSec);
      useInputStore.getState().resetKeys();
      wheelSpeedRef.current = 0;
      runtimeVehicleState.wheelSpeed = 0;
      gameEndedRef.current = false;
      rivalClaimedRef.current = false;
      setHealth(100);
      setResetKey((prev) => prev + 1); // 增加 key 触发重新挂载
    },
    [],
  );

  useEffect(() => {
    if (!playing || gameEndedRef.current) return;

    const timer = window.setInterval(() => {
      useGameTimerStore.getState().setRemainingTime((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          if (!gameEndedRef.current) {
            gameEndedRef.current = true;
            if (rivalClaimedRef.current) setFatalHit("garageRace");
            setGameResult("lose");
          }
          return 0;
        }

        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [playing, resetKey]);

  // 处理下一关
  const handleNextLevel = () => {
    if (customLevelConfig) {
      resetGame(customLevelConfig);
      return;
    }
    if (levelIndex < GAME_LEVELS.length - 1) {
      const nextIdx = levelIndex + 1;
      setLevelIndex(nextIdx);
      resetGame(GAME_LEVELS[nextIdx]);
    } else {
      // 最后一关成功后，回到第一关
      setLevelIndex(0);
      resetGame(GAME_LEVELS[0]);
    }
  };

  const handleSceneReady = useCallback(async () => {
    // The HUD is a separate lazy bundle outside the 3D Suspense boundary.
    await loadGameHUD();
    setReadySession(previous => Math.max(previous, resetKey));
  }, [resetKey]);

  const prepareGame = useCallback(() => {
    preloadGameChunks();
    void prepareIntroArt();
  }, []);

  // 首屏直接进入第一关。
  useEffect(() => {
    preloadLevel(GAME_LEVELS[0]);
    prepareGame();
  }, [prepareGame]);

  // 创建父级 Group 的 Ref（用于后续手动控制父级位置）
  const parentGroupRef = useRef<Group>(null);

  const recordContact = useCallback(() => {
    if (gameEndedRef.current) return;
    collisionCountRef.current += 1;
    setCollisionCount(collisionCountRef.current);
  }, []);

  const handleCollision = (damage: number, fatal: boolean | "crushed" = false) => {
    if (gameEndedRef.current || gameResult) return;
    if (rivalClaimedRef.current && wallet <= 0) return;

    if (damage > 0) {
      setHealth((prev) => Math.max(0, prev - damage));
    }

    recordContact();
    if (fatal) {
      setFatalHit(fatal === "crushed" ? "crushed" : theme === "roof" ? "hoist" : "flightImpact");
      gameEndedRef.current = true;
      setGameResult("lose");
      return;
    }
    const penalty = currentLevelConfig.penaltyPerHit;
    setWallet((w) => {
      const next = Math.max(0, w - penalty);
      if (next <= 0 && !gameEndedRef.current && !rivalClaimedRef.current) {
        gameEndedRef.current = true;
        setGameResult("lose");
      }
      return next;
    });
  };

  const handleScrape = () => handleCollision(0, false);

  const handleRaceLost = () => {
    if (!gameEndedRef.current) rivalClaimedRef.current = true;
  };

  const handleCollectBonusStar = useCallback(() => {
    if (gameEndedRef.current || bonusStarCollectedRef.current) return;
    bonusStarCollectedRef.current = true;
    setBonusStarCollected(true);
  }, []);

  const handleParked = useCallback(
    (parkedLevelIdx: number) => {
      // 关键修复：确保只有当前活跃关卡的成功回调才有效
      // 避免旧关卡组件在卸载前的最后一帧触发成功回调
      if (parkedLevelIdx !== levelIndex || gameEndedRef.current || rivalClaimedRef.current || gameResult)
        return;

      gameEndedRef.current = true;
      const runFlags = evaluateWin({
        collisionCount: collisionCountRef.current,
        hasBonusStar: Boolean(currentLevelConfig.bonusStarPos),
        collected: bonusStarCollectedRef.current,
        inCockpit: drivingCameraModeRef.current === "cockpit",
        cockpitPhase: cockpitPhase.current,
      });

      if (!customLevelConfig) {
        const levelId = GAME_LEVELS[parkedLevelIdx].id;
        const { nextMap, summary } = recordLevelWin(
          levelProgressRef.current,
          levelId,
          runFlags,
        );
        levelProgressRef.current = nextMap;
        setLevelProgress(nextMap);
        setWinStarSummary(summary);
      } else {
        setWinStarSummary({
          merged: { passed: true, ...runFlags },
          achievedThisRun: runFlags,
          newlyLit: { noHit: false, bonusStar: false, cockpit: false },
        });
      }
      if (theme === "coast") setCelebrating(true);
      setGameResult("win");
    },
    [customLevelConfig, currentLevelConfig.bonusStarPos, levelIndex, gameResult, theme],
  );

  const handleSelectLevel = useCallback(
    (nextLevelIndex: number) => {
      const safeIndex = Math.max(
        0,
        Math.min(nextLevelIndex, maxUnlockedLevelIndex, GAME_LEVELS.length - 1),
      );
      setCustomLevelConfig(null);
      setLevelIndex(safeIndex);
      resetGame(GAME_LEVELS[safeIndex]);
    },
    [maxUnlockedLevelIndex, resetGame],
  );

  const isSpaceJumpEnabled = Boolean(currentLevelConfig.enableSpaceJump);

  const handleStartCustomMap = useCallback((map: CustomMap) => {
    preloadGameChunks();
    const level = customMapToGameLevel(map);
    preloadVehicle(getVehicleConfig(selectedModel));
    resetGame(level, "entry");
    setCustomLevelConfig(level);
    setEditorBackDestination("custom-game");
    setIsLevelEditorOpen(false);
  }, [selectedModel, resetGame]);

  const handleExitGame = useCallback(() => {
    setTransition(null);
    if (customLevelConfig) {
      setEditorBackDestination("custom-game");
      setIsLevelEditorOpen(true);
    }
  }, [customLevelConfig]);

  const handleExitEditor = useCallback(() => {
    setIsLevelEditorOpen(false);
    if (editorBackDestination === "official-game") {
      setCustomLevelConfig(null);
      resetGame(GAME_LEVELS[levelIndex]);
    } else if (customLevelConfig) {
      resetGame(customLevelConfig);
    }
  }, [customLevelConfig, editorBackDestination, levelIndex, resetGame]);

  const toggleDrivingCamera = useCallback(() => {
    const nextMode: DrivingCameraMode =
      drivingCameraModeRef.current === "orbit" ? "cockpit" : "orbit";
    drivingCameraModeRef.current = nextMode;
    setDrivingCameraMode(nextMode);

    cockpitPhase.current = updateCockpitPhase(cockpitPhase.current, nextMode === "cockpit", false);
  }, []);

  useEffect(() => {
    if (!playing || isLevelEditorOpen) return;
    const switchView = (event: KeyboardEvent) => {
      const target = event.target;
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (target instanceof HTMLElement && (target.isContentEditable || target.closest("input:not([type=radio]), textarea, select")))) return;
      if (event.code === "KeyV") {
        event.preventDefault();
        toggleDrivingCamera();
      }
    };
    window.addEventListener("keydown", switchView);
    return () => window.removeEventListener("keydown", switchView);
  }, [playing, isLevelEditorOpen, toggleDrivingCamera, drivingCameraMode]);

  useMusicController({
    wheelSpeedRef,
    gameResult: celebrating ? null : gameResult,
    loadingLevel,
    gameSessionKey: resetKey,
    model: currentModel,
    carRef: gameCarVisualRef,
    editor: isLevelEditorOpen,
    cockpit: drivingCameraMode === "cockpit",
    gameIntroActive,
    theme: currentLevelConfig.theme,
  });

  if (isLevelEditorOpen) {
    return (
      <Suspense
        fallback={
          <div
            style={{
              width: "100vw",
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "#16191d",
              color: "#d8dee6",
              fontSize: 15,
            }}
          >
            正在加载关卡编辑器…
          </div>
        }
      >
        <LevelEditor
          onBack={handleExitEditor}
          onPlay={handleStartCustomMap}
          backLabel="返回游戏"
        />
      </Suspense>
    );
  }

  return (
    <div
      data-compact={compact || undefined}
      data-cockpit={showCockpitFeeds || undefined}
      className="game-mode"
      style={{
        width: "100vw",
        height: "100%",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <Canvas
        dpr={[1, gameDprLimit]}
        shadows
      >
        <color
          attach="background"
          args={["#1D1919"]}
        />

        <Suspense fallback={null}>
          <GamePhysicsScene
            key={resetKey}
            running={playing}
            celebrating={celebrating}
            onNotice={setNotice}
            currentModel={currentModel}
            paintId={levelPaint}
            currentVehicle={currentVehicle}
            drivingCameraMode={drivingCameraMode}
            cockpitPhase={cockpitPhase}
            bonusStarCollected={bonusStarCollected}
            isSpaceJumpEnabled={isSpaceJumpEnabled}
            health={health}
            resetKey={resetKey}
            levelIndex={levelIndex}
            currentLevelConfig={currentLevelConfig}
            customLevelConfig={customLevelConfig}
            isCustomGame={isCustomGame}
            showCockpitFeeds={showCockpitFeeds}
            targetSpotId={targetSpotId}
            gameCarRBRef={gameCarRBRef}
            gameCarVisualRef={gameCarVisualRef}
            wheelSpeedRef={wheelSpeedRef}
            mirrorViewports={mirrorViewports}
            onSceneReady={handleSceneReady}
            onCollision={handleCollision}
            onScrape={handleScrape}
            onRaceLost={handleRaceLost}
            onSyncWheelSpeed={syncWheelSpeed}
            onExitGame={handleExitGame}
            onParked={handleParked}
            onInitTarget={(id) => setTargetSpotId(id)}
            onCollectBonusStar={handleCollectBonusStar}
          />
        </Suspense>

        <group ref={parentGroupRef} />
        <Lights theme={theme} />
        <BloomEffect />
        {playing &&
          <DrivingResolution onLimit={setGameDprLimit} />}
        <Huangjing theme={theme ?? (currentLevelConfig.districtLot ? "city" : undefined)} />
      </Canvas>
      {showCockpitFeeds && <CockpitMirrorOverlay viewports={mirrorViewports} />}

      {/* 游戏 UI - 移到 Canvas 外部，不受相机影响 */}
      {!gameResult && notice && (
        theme === "carrier" ? <DeckNotice notice={notice} />
          : <div role="status" className="challenge-notice">{notice}</div>
      )}
      {celebrating && <button className="coast-skip" onClick={() => setCelebrating(false)}>跳过演出 · Esc</button>}
      {!celebrating && fatalHit !== "flightImpact" && (
        <Suspense fallback={null}>
          <GameHUD
            wallet={wallet}
            collisionCount={collisionCount}
            maxCollisions={
              currentLevelConfig.penaltyPerHit > 0
                ? Math.ceil(currentLevelConfig.wallet / currentLevelConfig.penaltyPerHit)
                : undefined
            }
            difficultyStars={currentLevelConfig.difficultyStars}
            winText={currentLevelConfig.winText}
            loseText={currentLevelConfig.loseText}
            loseCause={fatalHit === "garageRace" ? "对方先进入通道" :
              fatalHit === "crushed" ? "被落下的墙体砸中" :
              fatalHit === "hoist" ? "与吊物相撞" : fatalHit === "flight" ? "与战机相撞" : undefined}
            winSubText={currentLevelConfig.winSubText}
            loseSubText={currentLevelConfig.loseSubText}
            timeLimitSec={currentLevelConfig.timeLimitSec}
            currentLevelIndex={levelIndex}
            maxUnlockedLevelIndex={maxUnlockedLevelIndex}
            currentLevel={isCustomGame ? 1 : levelIndex + 1}
            totalLevels={isCustomGame ? 1 : GAME_LEVELS.length}
            gameResult={gameResult}
            onRetry={() => resetGame(currentLevelConfig)}
            onNextLevel={handleNextLevel}
            onExit={handleExitGame}
            onSelectLevel={handleSelectLevel}
            isLastLevel={isCustomGame || levelIndex === GAME_LEVELS.length - 1}
            isCustomLevel={isCustomGame}
            hasBonusStar={Boolean(currentLevelConfig.bonusStarPos)}
            bonusStarCollected={bonusStarCollected}
            winStarSummary={winStarSummary}
            levelProgress={levelProgress}
            levelIds={levelIds}
          />
        </Suspense>
      )}

      {!celebrating && <>
      {!compact && <Logo />}
      {playing && (
        <ControlButtons
          key={compact ? "touch" : "desktop"}
          compact={compact}
          enableSpaceJump={isSpaceJumpEnabled}
        />
      )}
      {!gameResult && (
        <GameToolbar
          key={`toolbar-${resetKey}`}
          currentModel={currentModel}
          paintId={levelPaint}
          onSelectPaint={preset ? (id) => setLevelPaints(paints => ({ ...paints, [currentModel]: id })) : undefined}
          onSelectModel={(model) => {
            preloadVehicle(getVehicleConfig(model));
            if (preset) setLevelModel(model);
            else setSelectedModel(model);
          }}
          levelPicker={isCustomGame ? undefined : { levelIndex, maxUnlockedLevelIndex, levelProgress, onSelect: handleSelectLevel }}
          cameraMode={drivingCameraMode}
          onToggleCamera={toggleDrivingCamera}
          onExit={isCustomGame ? handleExitGame : undefined}
          exitLabel="返回编辑器"
          onOpenEditor={isCustomGame ? undefined : () => {
            setEditorBackDestination("official-game");
            setIsLevelEditorOpen(true);
          }}
        />
      )}
      {/* 自动切关由加载动画接管，只有手动换车播放车型转场。 */}
      <ZhuanchangVideo key={`video-${resetKey}`} currentModel={currentModel} />
      <GameSpeedMeter
        wheelSpeedRef={wheelSpeedRef}
        maxWheelSpeed={0.79}
        maxDisplaySpeed={120}
        style={{ zIndex: 1003 }}
      />
      </>}

      {transition && (
        <LevelLoading
          key={`loading-${resetKey}`}
          mode={transition}
          label={currentLevelConfig.label}
          level={isCustomGame ? null : levelIndex + 1}
          ready={sceneReady}
          onReady={finishLoading}
        />
      )}
      <GameStartIntro active={gameIntroActive} onComplete={() => setTransition(null)} />
    </div>
  );
}

export default App;
