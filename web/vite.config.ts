import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
// 本地开发：先跑 `npm run dev`（wrangler dev，8787），再跑 `npm run dev:web`，接口转给 Worker
const worker = "http://127.0.0.1:8787";

export default defineConfig({
  root: here,
  plugins: [solid()],
  build: { outDir: fileURLToPath(new URL("../dist", import.meta.url)), emptyOutDir: true, target: "es2020", chunkSizeWarningLimit: 900,
    // three.js 单独一个文件，改界面时浏览器不用重新下它
    rollupOptions: { output: { manualChunks: { three: ["three"] } } } },
  server: { proxy: { "/api": worker, "/auth": worker, "/img": worker, "/debug": worker } },
});
