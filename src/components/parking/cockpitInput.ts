import { Raycaster, Vector2, type Camera, type Mesh } from "three";
import { actionAt, screen, type ScreenAction, type ScreenMode } from "./cockpitState";

// Resolve the real, moving screen in car space. Do not traverse the rest of
// the scene or put fixed HTML hit targets over the game.
export function bindCockpitInput(canvas: HTMLCanvasElement, camera: Camera, panel: Mesh,
  state: { mode: ScreenMode; warning: boolean; hover?: ScreenAction }, activate: (action: ScreenAction) => void) {
  const ray = new Raycaster();
  const ndc = new Vector2();
  let press: { id: number; x: number; y: number; action: ScreenAction } | undefined;
  const cursor = canvas.style.cursor;
  function hit(e: PointerEvent) {
    if (!panel.visible || !panel.parent) return;
    const rect = canvas.getBoundingClientRect();
    ndc.set((e.clientX-rect.left)/rect.width*2-1, 1-(e.clientY-rect.top)/rect.height*2);
    ray.setFromCamera(ndc, camera);
    const uv = ray.intersectObject(panel, false)[0]?.uv;
    if (!uv) return;
    const y = (1-uv.y)*screen.height;
    if (state.warning && y >= 340) return;
    return actionAt(state.mode, uv.x*screen.width, y);
  }
  function hover(action?: ScreenAction) {
    state.hover = action;
    canvas.style.cursor = action ? "pointer" : cursor;
  }
  function down(e: PointerEvent) {
    if (!e.isPrimary || e.button || press) return;
    const action = hit(e);
    if (!action) return;
    // The look-around controller receives all other pointer downs.
    e.stopImmediatePropagation();
    e.preventDefault();
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, action };
    canvas.setPointerCapture(e.pointerId);
    hover(action);
  }
  function move(e: PointerEvent) {
    if (!e.isPrimary) return;
    if (e.buttons && !press) return hover();
    hover(hit(e));
  }
  function clear() {
    if (press && canvas.hasPointerCapture(press.id)) canvas.releasePointerCapture(press.id);
    press = undefined;
    hover();
  }
  function up(e: PointerEvent) {
    if (!press || press.id !== e.pointerId) return;
    const action = hit(e);
    const tapped = Math.hypot(e.clientX-press.x, e.clientY-press.y) < 12;
    const original = press.action;
    clear();
    if (action && action === original && tapped) activate(action);
  }
  canvas.addEventListener("pointerdown", down, true);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointerleave", clear);
  canvas.addEventListener("pointercancel", clear);
  canvas.addEventListener("lostpointercapture", clear);
  window.addEventListener("blur", clear);
  return () => {
    clear();
    canvas.removeEventListener("pointerdown", down, true);
    canvas.removeEventListener("pointermove", move);
    canvas.removeEventListener("pointerup", up);
    canvas.removeEventListener("pointerleave", clear);
    canvas.removeEventListener("pointercancel", clear);
    canvas.removeEventListener("lostpointercapture", clear);
    window.removeEventListener("blur", clear);
  };
}
