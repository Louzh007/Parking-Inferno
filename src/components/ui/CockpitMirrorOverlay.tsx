import type { MirrorViewports } from "../CockpitMirrorViews";
import "./cockpit-mirror-overlay.css";

interface CockpitMirrorOverlayProps {
  viewports: MirrorViewports;
}

export default function CockpitMirrorOverlay({ viewports }: CockpitMirrorOverlayProps) {
  return (
    <div className="cockpit-mirrors">
      <div className="cockpit-mirror cockpit-mirror--left">
        <div ref={viewports[0]} className="cockpit-mirror__view" role="img" aria-label="左后视镜实时画面" />
        <span className="cockpit-mirror__label" aria-hidden="true">左后视镜</span>
      </div>
      <div className="cockpit-mirror cockpit-mirror--right">
        <div ref={viewports[1]} className="cockpit-mirror__view" role="img" aria-label="右后视镜实时画面" />
        <span className="cockpit-mirror__label" aria-hidden="true">右后视镜</span>
      </div>
    </div>
  );
}
