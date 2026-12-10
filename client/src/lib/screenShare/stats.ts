// Leitura e interpretação das estatísticas do codificador de vídeo (WebRTC getStats).
// Só funções puras, sem React: dá para reaproveitar no app desktop depois.

export type QualityLimitation = "none" | "cpu" | "bandwidth" | "other";
export type EncoderKind = "software" | "hardware" | "unknown";

export interface EncoderStats {
  width: number;
  height: number;
  fps: number;
  /** null enquanto não há duas leituras para comparar. */
  bitrateKbps: number | null;
  codec: string | null;
  /** Nome da implementação do codificador, como o Chrome reporta (ex.: "libvpx"). */
  encoder: string | null;
  limitation: QualityLimitation;
  /** Tempo médio que o codificador levou por quadro desde a leitura anterior (ms). null = ainda sem dados. */
  encodeMs: number | null;
  /** O Chrome diz que o codificador é eficiente em energia (= acelerado por hardware). null = não informado. */
  powerEfficient: boolean | null;
}

export interface StatsSample {
  bytesSent: number;
  timestamp: number;
  framesEncoded: number;
  totalEncodeTime: number;
}

interface OutboundRtp {
  type: string;
  kind?: string;
  mediaType?: string;
  timestamp: number;
  frameWidth?: number;
  frameHeight?: number;
  framesPerSecond?: number;
  bytesSent?: number;
  codecId?: string;
  encoderImplementation?: string;
  qualityLimitationReason?: string;
  framesEncoded?: number;
  /** Segundos acumulados gastos codificando. */
  totalEncodeTime?: number;
  powerEfficientEncoder?: boolean;
}

function toLimitation(reason: string | undefined): QualityLimitation {
  if (!reason || reason === "none") return "none";
  if (reason === "cpu") return "cpu";
  if (reason === "bandwidth") return "bandwidth";
  return "other";
}

/** Lê as estatísticas do vídeo enviado. Devolve null se ainda não há vídeo sendo enviado. */
export async function readEncoderStats(
  sender: RTCRtpSender,
  previous: StatsSample | null
): Promise<{ stats: EncoderStats; sample: StatsSample } | null> {
  const report = await sender.getStats();

  // Pode haver mais de uma camada de vídeo; ficamos com a de maior resolução.
  let best: OutboundRtp | null = null;
  for (const entry of report.values()) {
    const candidate = entry as OutboundRtp;
    if (candidate.type !== "outbound-rtp") continue;
    if ((candidate.kind ?? candidate.mediaType) !== "video") continue;
    if (!best || (candidate.frameWidth ?? 0) > (best.frameWidth ?? 0)) best = candidate;
  }
  if (!best) return null;

  const bytesSent = best.bytesSent ?? 0;
  let bitrateKbps: number | null = null;
  if (previous && best.timestamp > previous.timestamp && bytesSent >= previous.bytesSent) {
    // bits enviados por milissegundo equivalem a kbit/s
    bitrateKbps = ((bytesSent - previous.bytesSent) * 8) / (best.timestamp - previous.timestamp);
  }

  const framesEncoded = best.framesEncoded ?? 0;
  const totalEncodeTime = best.totalEncodeTime ?? 0;
  let encodeMs: number | null = null;
  if (previous && framesEncoded > previous.framesEncoded && totalEncodeTime >= previous.totalEncodeTime) {
    encodeMs = ((totalEncodeTime - previous.totalEncodeTime) * 1000) / (framesEncoded - previous.framesEncoded);
  }

  const codecEntry = best.codecId ? (report.get(best.codecId) as { mimeType?: string } | undefined) : undefined;

  return {
    sample: { bytesSent, timestamp: best.timestamp, framesEncoded, totalEncodeTime },
    stats: {
      width: best.frameWidth ?? 0,
      height: best.frameHeight ?? 0,
      fps: best.framesPerSecond ?? 0,
      bitrateKbps,
      codec: codecEntry?.mimeType?.replace(/^video\//i, "") ?? null,
      encoder: best.encoderImplementation ?? null,
      limitation: toLimitation(best.qualityLimitationReason),
      encodeMs,
      powerEfficient: typeof best.powerEfficientEncoder === "boolean" ? best.powerEfficientEncoder : null,
    },
  };
}

/** Palpite educado a partir do nome do codificador. Nomes variam por navegador e sistema. */
export function classifyEncoder(encoder: string | null): EncoderKind {
  if (!encoder) return "unknown";
  if (/libvpx|openh264|ffmpeg|software|libaom|dav1d/i.test(encoder)) return "software";
  if (/mediafoundation|nvenc|vaapi|videotoolbox|externalencoder|hardware|accelerator|d3d11|amf|qsv/i.test(encoder)) {
    return "hardware";
  }
  return "unknown";
}

/** Hardware ou software: usa a informação direta do Chrome quando existe e, senão, o palpite pelo nome. */
export function encoderKindOf(stats: EncoderStats): EncoderKind {
  if (stats.powerEfficient === true) return "hardware";
  return classifyEncoder(stats.encoder);
}

/** O Chrome está limitando a qualidade por CPU ou rede? */
export function isLimited(stats: EncoderStats): boolean {
  return stats.limitation === "cpu" || stats.limitation === "bandwidth";
}

/** O codificador passou da parte do tempo de cada quadro que ele pode usar sem atrapalhar o jogo? */
export function isEncoderBusy(stats: EncoderStats): boolean {
  if (stats.encodeMs === null || stats.fps <= 0) return false;
  return stats.encodeMs > (1000 / stats.fps) * 0.7;
}

/** Dicas em português com base no que o Chrome está reportando. */
export function buildHints(stats: EncoderStats): string[] {
  const hints: string[] = [];
  const kind = encoderKindOf(stats);
  const isH264 = stats.codec?.toLowerCase() === "h264";

  if (stats.limitation === "cpu") {
    hints.push("O Chrome está reduzindo a qualidade porque a CPU não dá conta. Use um preset mais leve ou teste o H.264.");
  }
  if (stats.limitation === "bandwidth") {
    hints.push("O upload da sua internet está limitando a transmissão. Use um preset mais leve.");
  }
  if (kind === "software" && !isH264) {
    hints.push("A codificação está em software (usa CPU). O H.264 pode usar a placa de vídeo.");
  }
  if (kind === "software" && isH264) {
    hints.push("Mesmo com H.264 a codificação está em software: o navegador não está usando a placa de vídeo aqui.");
  }
  if (isEncoderBusy(stats) && stats.encodeMs !== null) {
    hints.push(
      `Cada quadro leva ${stats.encodeMs.toFixed(1)} ms para codificar (o limite para ${Math.round(stats.fps)} fps é ${Math.round(1000 / stats.fps)} ms). A máquina está no limite: baixe o preset ou use H.264 com placa de vídeo.`
    );
  }
  if (hints.length === 0) {
    hints.push("Nenhuma limitação detectada pelo Chrome.");
  }
  return hints;
}
