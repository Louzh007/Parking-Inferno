export const loadingWheel = "./image/loading-wheel.webp";
export const introLeft = encodeURI("./image/Start animation - Left.png");
export const introRight = encodeURI("./image/Start animation - Right.png");

let decoded: Promise<void> | undefined;

// Keep the two halves ready for the very first frame of the slide.
export function prepareIntroArt() {
  if (!decoded) {
    // Warm up the loader at startup without blocking the intro on it.
    const wheel = new Image();
    wheel.src = loadingWheel;
    void wheel.decode().catch(() => undefined);
  }
  return decoded ??= Promise.all([introLeft, introRight].map(src => {
    const image = new Image();
    image.src = src;
    return image.decode();
  })).then(() => undefined).catch(() => {
    // A missing decorative image should never prevent entering the level.
    decoded = undefined;
  });
}
