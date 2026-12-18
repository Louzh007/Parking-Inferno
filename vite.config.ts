import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Keep generated dependency chunks separate from the checked-in Vite cache.
  cacheDir: "node_modules/.cache/parking-vite",
  base: "./",
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Keep Rollup's shared CommonJS glue independent of React and R3F.
          // Otherwise the production bundles can depend on each other during React initialization.
          if (id.includes("commonjsHelpers.js")) return "vendor-commonjs";
          if (!id.includes("node_modules")) return;
          if (
            id.includes("@dimforge/rapier") ||
            id.includes("@react-three/rapier")
          ) {
            return "vendor-rapier";
          }
          if (
            id.includes("three-stdlib") ||
            id.includes("three-custom-shader-material") ||
            id.includes("/three/")
          ) {
            return "vendor-three";
          }
          if (
            id.includes("@react-three/fiber") ||
            id.includes("@react-three/drei") ||
            id.includes("@react-three/postprocessing") ||
            id.includes("/postprocessing/")
          ) {
            return "vendor-r3f";
          }
          if (
            id.includes("/react/") ||
            id.includes("/react-dom/") ||
            id.includes("/scheduler/") ||
            id.includes("/zustand/") ||
            id.includes("/motion") ||
            id.includes("framer-motion")
          ) {
            return "vendor-react";
          }
        },
      },
    },
  },
});
