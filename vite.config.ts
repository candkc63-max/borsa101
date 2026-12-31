import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { handleApi } from "./server/api.ts";

function apiPlugin(): Plugin {
  return {
    name: "borsa101-api",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void handleApi(req, res, next);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        void handleApi(req, res, next);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), apiPlugin()],
  server: { port: 5173, host: true },
  preview: { port: 4173, host: true },
});
