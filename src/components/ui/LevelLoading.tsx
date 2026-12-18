import { useEffect, useRef, useState } from "react";
import { loadingWheel, prepareIntroArt } from "./introArt";
import "./level-loading.css";

type Props = {
  mode: "entry" | "switch" | "intro";
  level: number | null;
  label: string;
  ready: boolean;
  onReady: () => void;
};

// Each session owns its timers. Only a rendered scene may dismiss the loader.
export function LevelLoading({ mode, label, level, ready, onReady }: Props) {
  const shownAt = useRef(0);
  const [visible, setVisible] = useState(mode === "entry");
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (mode === "intro") return;
    if (visible) {
      shownAt.current = performance.now();
      return;
    }
    const delay = window.setTimeout(() => setVisible(true), 160);
    return () => window.clearTimeout(delay);
  }, [mode, visible]);

  useEffect(() => {
    if (!ready || mode === "intro") return;
    if (!visible) {
      onReady();
      return;
    }
    let cancelled = false;
    let timer = 0;
    let frame = 0;
    const finish = async () => {
      if (mode === "entry") await prepareIntroArt();
      if (cancelled) return;
      const minimum = mode === "entry" ? 640 : 300;
      timer = window.setTimeout(() => {
        frame = requestAnimationFrame(() => {
          if (mode === "entry") onReady();
          else {
            setLeaving(true);
            timer = window.setTimeout(onReady, 180);
          }
        });
      }, Math.max(0, minimum - (performance.now() - shownAt.current)));
    };
    void finish();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [mode, visible, ready, onReady]);

  if (!visible) return null;
  return <div className="level-loading" data-leaving={leaving || mode === "intro"} role="status">
    <div className="ll-stage">
      <div className="ll-kicker">{level === null ? "自定义地图" : `LEVEL  ${String(level).padStart(2, "0")}`}</div>
      <div className="ll-name">{label}</div>
      <div className="ll-drive" aria-hidden="true">
        <div className="ll-wheel">
          <img src={loadingWheel} alt="" draggable={false} />
        </div>
      </div>
      <div className="ll-status">正在加载停车场<span aria-hidden="true">...</span></div>
    </div>
  </div>;
}
