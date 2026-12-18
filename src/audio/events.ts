// Physics and animation can emit transient sounds without updating the React tree.
export type VehicleEvent =
  | { type: "scene"; cue: "warning" | "wallDrop" | "wind" | "horn" | "spool" | "flyby" | "breach" | "splash" | "star" }
  | { type: "console" }
  | { type: "contact"; speed: number; surface?: string }
  | { type: "part"; part: string; open: boolean; delay: number }
  | { type: "proximity"; distance: number; side: number };

const listeners = new Set<(event: VehicleEvent) => void>();
export function soundEvent(event: VehicleEvent) {
  for (const listener of listeners) listener(event);
}
export function listenToVehicle(listener: (event: VehicleEvent) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
