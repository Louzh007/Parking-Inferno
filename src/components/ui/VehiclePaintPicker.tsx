import { getVehicleConfig, getVehiclePaint } from "../../config/vehicles";
import { useApp } from "../state";
import "./VehiclePaintPicker.css";

export interface VehiclePaintProps {
  currentModel: string;
  paintId?: string;
  onSelectPaint?: (id: string) => void;
}

export function VehiclePaintPicker({ currentModel, paintId, onSelectPaint, compact = false }: VehiclePaintProps & { compact?: boolean }) {
  const vehicle = getVehicleConfig(currentModel);
  const paint = useApp((state) => getVehiclePaint(vehicle.id, paintId ?? state.paintByVehicle[vehicle.id]));
  const setVehiclePaint = useApp((state) => state.setVehiclePaint);

  return (
    <div className={`vehicle-paint-picker${compact ? " vehicle-paint-picker--compact" : ""}`} role="group" aria-label={`${vehicle.label}车漆`}>
      <div className="vehicle-paint-options">
        {vehicle.paints.map((option) => (
          <button
            key={option.id}
            type="button"
            className="vehicle-paint-option"
            aria-label={option.label}
            aria-pressed={paint.id === option.id}
            title={option.label}
            onClick={() => onSelectPaint ? onSelectPaint(option.id) : setVehiclePaint(vehicle.id, option.id)}
          >
            <span aria-hidden="true" style={{
              background: `radial-gradient(circle at 28% 20%, ${option.flake}, ${option.color} 48%, ${option.perl})`,
            }} />
          </button>
        ))}
      </div>
      <span className="vehicle-paint-label" aria-live="polite">{vehicle.label} · {paint.label}</span>
    </div>
  );
}
