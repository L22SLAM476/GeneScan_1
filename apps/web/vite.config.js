import { defineConfig } from "vite";
import path from "node:path";
export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  envDir: path.resolve(import.meta.dirname, "../.."),
  envPrefix: "EXPO_PUBLIC_",
  server: {
    host: "0.0.0.0",
    fs: { allow: [path.resolve(import.meta.dirname, "../..")] },
  },
});
