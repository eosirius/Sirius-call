/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL do backend em produção (em desenvolvimento o Vite faz proxy de /api). */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
