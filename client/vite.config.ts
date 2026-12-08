import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // Em desenvolvimento, as chamadas /api vão para o backend
      "/api": "http://localhost:3001",
    },
  },
});
