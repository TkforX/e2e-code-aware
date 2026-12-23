import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  optimizeDeps: {
    // pnpm 隔离安装时，预构建经常写不出 vue.js。Vue 本身是 ESM，直接读包即可。
    exclude: ["vue"],
  },
  server: {
    host: "127.0.0.1",
    port: 4178,
    proxy: {
      "/api": "http://127.0.0.1:4177",
    },
  },
});
