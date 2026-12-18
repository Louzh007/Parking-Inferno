import { useEffect, useRef, useState } from "react";
import { getVehicleConfig } from "../../config/vehicles";
import "../../style.css";

interface ZhuanchangVideoProps {
  currentModel: string;
}

export const ZhuanchangVideo = ({ currentModel }: ZhuanchangVideoProps) => {
  const [isShow, setIsShow] = useState(false);
  const prevModelRef = useRef(currentModel);
  const videoRef = useRef<HTMLVideoElement>(null);
  const source = getVehicleConfig(currentModel).transitionVideo;

  useEffect(() => {
    if (currentModel === prevModelRef.current) return;
    prevModelRef.current = currentModel;
    const video = videoRef.current;
    if (!video) return;
    setIsShow(true);
    video.currentTime = 0;
    let cancelled = false;
    void video.play().catch(() => {
      if (!cancelled) setIsShow(false);
    });
    return () => {
      cancelled = true;
      video.pause();
    };
  }, [currentModel]);

  return (
    <div
      id="guochang-video"
      className="guochang-video"
      style={{ display: isShow ? "flex" : "none" }}
    >
      <video
        key={source}
        ref={videoRef}
        className="fullscreen-video"
        src={source}
        preload="metadata"
        muted
        playsInline
        onEnded={() => setIsShow(false)}
        onError={() => setIsShow(false)}
      />
    </div>
  );
};
