// Fotos e vídeos nas mensagens: tipos aceitos, limites de tamanho e leitura do tipo pelos bytes.
//
// Os limites são configuráveis por variáveis de ambiente (veja DEPLOY.md) e o client os recebe em /api/config, então
// a conferência no navegador e a do servidor sempre usam os mesmos números. O servidor nunca confia no que o navegador
// diz (tipo ou tamanho): confere os primeiros bytes do arquivo e o tamanho que de fato chegou.

export type MediaKind = "image" | "video";

export type MediaMime = "image/jpeg" | "image/png" | "image/webp" | "image/gif" | "video/mp4" | "video/webm";

/** Uma foto ou vídeo preso a uma mensagem. O arquivo em si fica no armazenamento de mídia (mediaStore.ts). */
export interface MessageAttachment {
  /** Nome do arquivo no armazenamento (aleatório; o endereço público dele é a única "senha"). */
  key: string;
  kind: MediaKind;
  mime: MediaMime;
  size: number;
  /** Dimensões, se o navegador informou (só servem para reservar o espaço na tela). */
  width?: number;
  height?: number;
}

export interface MediaLimits {
  imageMaxBytes: number;
  videoMaxBytes: number;
  /** Teto da soma de todas as mídias guardadas (protege o disco/banco do plano grátis). */
  totalMaxBytes: number;
  /** Depois deste tempo a mídia é apagada (a mensagem fica, com um aviso). 0 = nunca. */
  retentionMs: number;
}

const MB = 1024 * 1024;

export const DEFAULT_MEDIA_LIMITS: MediaLimits = {
  imageMaxBytes: 8 * MB,
  videoMaxBytes: 25 * MB,
  totalMaxBytes: 300 * MB,
  retentionMs: 30 * 24 * 60 * 60 * 1000,
};

/** Lê um número positivo (MB) de uma variável de ambiente; valor ausente ou inválido volta ao padrão. */
function mb(value: string | undefined, fallbackBytes: number, allowZero = false): number {
  const n = Number(value?.trim().replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || (n === 0 && !allowZero)) return fallbackBytes;
  return Math.round(n * MB);
}

/** Limites a partir do ambiente: CHAT_IMAGE_MAX_MB, CHAT_VIDEO_MAX_MB, CHAT_MEDIA_TOTAL_MB e CHAT_MEDIA_RETENTION_DAYS. */
export function readMediaLimits(source: Record<string, string | undefined> = process.env): MediaLimits {
  const days = Number(source.CHAT_MEDIA_RETENTION_DAYS?.trim());
  return {
    imageMaxBytes: mb(source.CHAT_IMAGE_MAX_MB, DEFAULT_MEDIA_LIMITS.imageMaxBytes),
    videoMaxBytes: mb(source.CHAT_VIDEO_MAX_MB, DEFAULT_MEDIA_LIMITS.videoMaxBytes),
    totalMaxBytes: mb(source.CHAT_MEDIA_TOTAL_MB, DEFAULT_MEDIA_LIMITS.totalMaxBytes),
    retentionMs: Number.isFinite(days) && days >= 0 && source.CHAT_MEDIA_RETENTION_DAYS?.trim() ? Math.round(days * 86_400_000) : DEFAULT_MEDIA_LIMITS.retentionMs,
  };
}

export function maxBytesFor(kind: MediaKind, limits: MediaLimits): number {
  return kind === "video" ? limits.videoMaxBytes : limits.imageMaxBytes;
}

/** "8 MB", "2,5 MB": como o limite aparece nas mensagens de erro. */
export function formatMb(bytes: number): string {
  const value = bytes / MB;
  const text = Number.isInteger(value) ? String(value) : value.toFixed(1).replace(".", ",");
  return `${text} MB`;
}

// Marcas da caixa "ftyp" (MP4/MOV) que na verdade são imagens (HEIC, AVIF...): o navegador não mostra, então não aceitamos.
const IMAGE_BRANDS = new Set(["heic", "heix", "heim", "heis", "hevm", "hevs", "mif1", "msf1", "avif", "avis"]);

/**
 * Descobre o tipo pelos primeiros bytes. Só aceita JPEG, PNG, WebP, GIF, MP4/MOV (H.264) e WebM.
 * Nunca SVG nem HTML: um arquivo assim serviria para rodar código na página.
 */
export function detectMedia(data: Buffer): { kind: MediaKind; mime: MediaMime } | null {
  if (data.length < 12) return null;
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return { kind: "image", mime: "image/jpeg" };
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { kind: "image", mime: "image/png" };
  const head6 = data.toString("latin1", 0, 6);
  if (head6 === "GIF87a" || head6 === "GIF89a") return { kind: "image", mime: "image/gif" };
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") return { kind: "image", mime: "image/webp" };
  if (data.toString("latin1", 4, 8) === "ftyp") {
    const brand = data.toString("latin1", 8, 12).trim().toLowerCase();
    if (IMAGE_BRANDS.has(brand)) return null;
    // MOV H.264 (o formato de gravação de iPhones antigos) toca como MP4 nos navegadores.
    return { kind: "video", mime: "video/mp4" };
  }
  if (data[0] === 0x1a && data[1] === 0x45 && data[2] === 0xdf && data[3] === 0xa3) {
    // Matroska e WebM compartilham o cabeçalho; só o WebM toca no navegador.
    return data.toString("latin1", 0, Math.min(data.length, 64)).includes("webm") ? { kind: "video", mime: "video/webm" } : null;
  }
  return null;
}

/** Chave do arquivo de mídia: 32 letras/dígitos hexadecimais, geradas ao acaso. */
export const MEDIA_KEY = /^[a-f0-9]{32}$/;

export function isMediaKey(value: unknown): value is string {
  return typeof value === "string" && MEDIA_KEY.test(value);
}

/** Lê uma dimensão (pixels) vinda do navegador; fora do razoável vira "não informada". */
export function parseDimension(value: unknown): number | undefined {
  if (typeof value !== "string" || !/^\d{1,5}$/.test(value)) return undefined;
  const n = Number(value);
  return n >= 1 && n <= 20000 ? n : undefined;
}

/** Confere (ao ler do armazenamento) que um anexo guardado tem a forma esperada. */
export function isAttachment(value: unknown): value is MessageAttachment {
  if (!value || typeof value !== "object") return false;
  const a = value as Record<string, unknown>;
  return isMediaKey(a.key) && (a.kind === "image" || a.kind === "video") && typeof a.mime === "string" && typeof a.size === "number";
}
