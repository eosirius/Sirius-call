import type { ServerConfig } from "../api";

// Fotos e vídeos nas mensagens: tipos aceitos, limites e preparo da foto antes do envio.
// Os limites verdadeiros vêm do servidor (/api/config); estes são os valores padrão dele, usados até a resposta chegar.

const MB = 1024 * 1024;

export interface MediaLimits {
  imageMaxBytes: number;
  videoMaxBytes: number;
}

export const DEFAULT_LIMITS: MediaLimits = { imageMaxBytes: 8 * MB, videoMaxBytes: 25 * MB };

export function limitsFromConfig(config: ServerConfig | null | undefined): MediaLimits {
  const c = config?.chatMedia;
  return c && c.imageMaxBytes > 0 && c.videoMaxBytes > 0 ? { imageMaxBytes: c.imageMaxBytes, videoMaxBytes: c.videoMaxBytes } : DEFAULT_LIMITS;
}

/** "8 MB", "2,5 MB", "340 KB": como os tamanhos aparecem para a pessoa. */
export function formatSize(bytes: number): string {
  if (bytes >= MB) {
    const value = bytes / MB;
    return `${Number.isInteger(value) ? value : value.toFixed(1).replace(".", ",")} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export type FileKind = "image" | "gif" | "video";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const EXTENSIONS: Record<string, FileKind> = { jpg: "image", jpeg: "image", png: "image", webp: "image", gif: "gif", mp4: "video", m4v: "video", mov: "video", webm: "video" };

/** O que o arquivo é, pelo tipo que o navegador informa (ou pela extensão, quando ele não informa). null = não aceito. */
export function classifyFile(file: File): FileKind | null {
  if (file.type === "image/gif") return "gif";
  if (IMAGE_TYPES.includes(file.type)) return "image";
  if (file.type === "video/mp4" || file.type === "video/webm" || file.type === "video/quicktime") return "video";
  if (!file.type) return EXTENSIONS[file.name.split(".").pop()?.toLowerCase() ?? ""] ?? null;
  return null;
}

export const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime";

export const UNSUPPORTED = "Formato não aceito. Envie fotos JPG, PNG, WebP ou GIF, ou vídeos MP4 ou WebM.";

/** A mensagem de erro quando o arquivo passa do limite (ou null se cabe). Igual à do servidor. */
export function sizeError(kind: FileKind, size: number, limits: MediaLimits): string | null {
  const max = kind === "video" ? limits.videoMaxBytes : limits.imageMaxBytes;
  if (size <= max) return null;
  return `${kind === "video" ? "O vídeo" : "A foto"} tem ${formatSize(size)} e o limite é ${formatSize(max)}.`;
}

/** O maior lado de uma foto enviada: acima disso o chat não ganha nada em nitidez e o arquivo só fica pesado. */
const MAX_SIDE = 2048;

export interface PreparedMedia {
  blob: Blob;
  kind: "image" | "video";
  width?: number;
  height?: number;
}

/**
 * Prepara uma foto (JPG, PNG ou WebP) para o envio: reduz para no máximo 2048 px e salva de novo. Isso deixa o arquivo
 * bem menor e, de quebra, tira do arquivo dados escondidos da câmera (como o local onde a foto foi tirada).
 * GIF (animado) segue como está. Se o navegador não conseguir ler a imagem, o arquivo original vai assim mesmo.
 */
export async function prepareImage(file: File): Promise<PreparedMedia> {
  const original: PreparedMedia = { blob: file, kind: "image" };
  if (typeof createImageBitmap !== "function") return original;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return { ...original, width: bitmap.width, height: bitmap.height };
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    // PNG e WebP podem ter transparência: ficam WebP. JPEG continua JPEG.
    const type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.86));
    // Safari não salva WebP e devolve PNG: nesse caso (ou se não ficou menor sem ter sido reduzida) vale o original.
    if (!blob || (blob.type !== type && type === "image/webp") || (scale === 1 && blob.size >= file.size && file.size <= 1.5 * MB)) {
      return { blob: file, kind: "image", width, height };
    }
    return { blob, kind: "image", width, height };
  } catch {
    return original;
  }
}

/** Largura e altura de um vídeo (lendo só os metadados). Sem resposta em 4 s, segue sem as medidas. */
export function readVideoSize(file: Blob): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const done = (value: { width: number; height: number } | null) => {
      window.clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = window.setTimeout(() => done(null), 4000);
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => done(video.videoWidth > 0 ? { width: video.videoWidth, height: video.videoHeight } : null);
    video.onerror = () => done(null);
    video.src = url;
  });
}
