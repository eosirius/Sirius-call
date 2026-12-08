import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    // Todos os navegadores atuais (e o Electron do app desktop) entendem isso: código menor, sem adaptações antigas.
    target: "es2022",
    // O LiveKit é grande de propósito (só carrega ao entrar numa chamada); o aviso de tamanho só atrapalha.
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Bibliotecas que quase nunca mudam ficam em arquivos próprios: um deploy novo não obriga a baixar tudo de novo.
        manualChunks(id) {
          if (!id.includes("node_modules") || /\.css(\?|$)/.test(id)) return undefined;
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return "vendor-react";
          if (id.includes("livekit") || id.includes("@livekit")) return "vendor-livekit";
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      // Em desenvolvimento, as chamadas /api vão para o backend
      "/api": "http://localhost:3001",
    },
  },
});
