import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// 测试在 Node 里跑：D1 用 node:sqlite 模拟，Durable Object 基类换成一个空壳
export default defineConfig({
  resolve: {
    alias: { "cloudflare:workers": fileURLToPath(new URL("./test/stub-workers.ts", import.meta.url)) },
  },
  test: { include: ["test/**/*.test.ts"], environment: "node" },
});
