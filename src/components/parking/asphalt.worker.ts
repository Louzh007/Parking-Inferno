import { bakeAsphalt } from "./asphaltPixels";

const pixels = bakeAsphalt();
self.postMessage(pixels, { transfer: Object.values(pixels).map(channel => channel.buffer) });
