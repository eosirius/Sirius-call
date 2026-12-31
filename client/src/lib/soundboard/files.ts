// Soundboard: sons gravados em arquivo (client/public/soundboard/<id>.mp3 ou .ogg). Este módulo é puro (sem DOM, sem Web Audio):
// diz onde procurar, confere o formato pelos bytes e mede a duração sem decodificar. O mesmo código serve ao motor de som
// (engine.ts), ao teste (routes37) e ao script `npm run check:soundboard`, e é a base dos sons personalizados do futuro.

/** Limites iguais aos dos sons de soundboard do Discord. */
export const SOUND_FILE_LIMITS = {
  /** Duração máxima de um som, em segundos. Mais comprido que isso é cortado na hora de tocar. */
  maxSeconds: 5.2,
  /** Tamanho máximo do arquivo. */
  maxBytes: 512 * 1024,
  /** Formatos aceitos (a extensão e os bytes têm de combinar). */
  kinds: ["mp3", "ogg"] as const,
} as const;

export type SoundFileKind = (typeof SOUND_FILE_LIMITS.kinds)[number];

/** Pasta pública onde ficam os arquivos dos sons embutidos. */
export const SOUND_FILE_DIR = "/soundboard/";

/** Onde procurar o arquivo do som embutido `id`: primeiro .mp3, depois .ogg. */
export function soundFileUrls(id: string): string[] {
  return SOUND_FILE_LIMITS.kinds.map((kind) => `${SOUND_FILE_DIR}${id}.${kind}`);
}

/** Reservado para os sons personalizados de uma constelação (ainda não existem no servidor): `c-` e 6 a 20 letras minúsculas ou dígitos. */
export const CUSTOM_SOUND_ID = /^c-[a-z0-9]{6,20}$/;

export function isCustomSoundId(value: unknown): value is string {
  return typeof value === "string" && CUSTOM_SOUND_ID.test(value);
}

/** Diz se os bytes são de um MP3 (ID3 ou quadro MPEG) ou de um OGG ("OggS"). Qualquer outra coisa, como uma página de erro em HTML, devolve null. */
export function sniffSoundFile(bytes: Uint8Array): SoundFileKind | null {
  if (bytes.length < 4) return null;
  if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) return "ogg";
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return "mp3";
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && ((bytes[1] >> 1) & 3) !== 0) return "mp3";
  return null;
}

// ---------- duração do MP3 (percorre os quadros; serve para CBR e VBR) ----------
const MP3_BITRATES: Record<string, number[]> = {
  "1-1": [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  "1-2": [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  "1-3": [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  "2-1": [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  "2-2": [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  "2-3": [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const MP3_RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** Duração, em segundos, de um MP3. Devolve null se não achar nenhum quadro válido. */
export function mp3Seconds(bytes: Uint8Array): number | null {
  let pos = 0;
  if (bytes.length >= 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const size = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
    pos = 10 + size + ((bytes[5] & 0x10) !== 0 ? 10 : 0);
  }
  let seconds = 0;
  let frames = 0;
  let skipped = 0;
  while (pos + 4 <= bytes.length) {
    const b1 = bytes[pos + 1];
    const b2 = bytes[pos + 2];
    let length = 0;
    if (bytes[pos] === 0xff && (b1 & 0xe0) === 0xe0) {
      const versionBits = (b1 >> 3) & 3;
      const layerBits = (b1 >> 1) & 3;
      const bitrateIndex = b2 >> 4;
      const rateIndex = (b2 >> 2) & 3;
      if (versionBits !== 1 && layerBits !== 0 && bitrateIndex !== 0 && bitrateIndex !== 15 && rateIndex !== 3) {
        const layer = 4 - layerBits;
        const mpeg1 = versionBits === 3;
        const kbps = MP3_BITRATES[`${mpeg1 ? 1 : 2}-${layer}`][bitrateIndex];
        const rate = MP3_RATES[versionBits][rateIndex];
        const padding = (b2 >> 1) & 1;
        const samples = layer === 1 ? 384 : layer === 2 || mpeg1 ? 1152 : 576;
        length = layer === 1 ? (Math.floor((12 * kbps * 1000) / rate) + padding) * 4 : Math.floor(((mpeg1 || layer === 2 ? 144 : 72) * kbps * 1000) / rate) + padding;
        if (length > 4 && pos + length <= bytes.length + 1) {
          seconds += samples / rate;
          frames++;
          pos += length;
          continue;
        }
      }
    }
    // Lixo entre quadros (tag ID3v1, enchimento): anda um byte, com teto para um arquivo estranho não travar a conferência.
    if (frames > 0 && ++skipped > 4096) break;
    pos++;
    if (frames === 0 && pos > 65536) return null;
  }
  return frames > 0 ? seconds : null;
}

// ---------- duração do OGG (Vorbis ou Opus: lê o último quadro de página) ----------
/** Duração, em segundos, de um OGG Vorbis ou Opus. Devolve null se não conseguir ler. */
export function oggSeconds(bytes: Uint8Array): number | null {
  if (bytes.length < 58 || sniffSoundFile(bytes) !== "ogg") return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const segments = bytes[26];
  const packet = 27 + segments;
  let rate = 0;
  let preSkip = 0;
  const tag = (offset: number, text: string): boolean => [...text].every((ch, i) => bytes[offset + i] === ch.charCodeAt(0));
  if (bytes[packet] === 0x01 && tag(packet + 1, "vorbis") && packet + 16 <= bytes.length) rate = view.getUint32(packet + 12, true);
  else if (tag(packet, "OpusHead") && packet + 16 <= bytes.length) {
    rate = 48000;
    preSkip = view.getUint16(packet + 10, true);
  }
  if (rate <= 0) return null;
  // O último "OggS" do arquivo traz o total de amostras (granule position, 64 bits).
  let last = -1;
  for (let i = bytes.length - 27; i >= 0; i--) {
    if (bytes[i] === 0x4f && bytes[i + 1] === 0x67 && bytes[i + 2] === 0x67 && bytes[i + 3] === 0x53) {
      last = i;
      break;
    }
  }
  if (last < 0) return null;
  const low = view.getUint32(last + 6, true);
  const high = view.getUint32(last + 10, true);
  if (low === 0xffffffff && high === 0xffffffff) return null;
  const samples = high * 4294967296 + low - preSkip;
  return samples > 0 ? samples / rate : null;
}

export type SoundFileCheck = { ok: true; kind: SoundFileKind; seconds: number } | { ok: false; reason: "empty" | "too-big" | "bad-type" | "unreadable" | "too-long"; seconds?: number };

/** Confere um arquivo de som inteiro: tamanho, formato pelos bytes (se `ext` vier, tem de combinar) e duração. */
export function checkSoundFile(bytes: Uint8Array, ext?: string): SoundFileCheck {
  if (bytes.length === 0) return { ok: false, reason: "empty" };
  if (bytes.length > SOUND_FILE_LIMITS.maxBytes) return { ok: false, reason: "too-big" };
  const kind = sniffSoundFile(bytes);
  if (!kind || (ext !== undefined && ext.toLowerCase().replace(/^\./, "") !== kind)) return { ok: false, reason: "bad-type" };
  const seconds = kind === "mp3" ? mp3Seconds(bytes) : oggSeconds(bytes);
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return { ok: false, reason: "unreadable" };
  if (seconds > SOUND_FILE_LIMITS.maxSeconds + 0.05) return { ok: false, reason: "too-long", seconds };
  return { ok: true, kind, seconds };
}

/** Quanto do som toca: a duração, no máximo o limite (um som comprido demais é cortado com um fade). */
export function playableSeconds(duration: number): number {
  return Math.min(Math.max(duration, 0), SOUND_FILE_LIMITS.maxSeconds);
}
