import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { isPhotoKey } from "./photoKey.js";

/** O avatar já chega reduzido (cerca de 160 px). Este teto só barra quem tentar mandar outra coisa. */
export const PHOTO_MAX_BYTES = 64 * 1024;
/** O banner é uma faixa larga (reduzida a ~640 px de largura): um teto maior, mas ainda pequeno. */
export const BANNER_PHOTO_MAX_BYTES = 160 * 1024;

export type PhotoKind = "avatar" | "banner";

export function photoMaxBytes(kind: PhotoKind): number {
  return kind === "banner" ? BANNER_PHOTO_MAX_BYTES : PHOTO_MAX_BYTES;
}

export type PhotoType = "image/jpeg" | "image/webp";

/** Descobre o tipo olhando os primeiros bytes (não confiamos no que o navegador diz). Só JPEG e WebP. */
export function detectPhotoType(data: Buffer): PhotoType | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  if (
    data.length >= 12 &&
    data.toString("latin1", 0, 4) === "RIFF" &&
    data.toString("latin1", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export interface PhotoStore {
  /** Guarda a foto e devolve a chave (nome do arquivo). Devolve null se o arquivo não é uma imagem aceita (o limite de tamanho depende do tipo). */
  save(data: Buffer, kind?: PhotoKind): Promise<string | null>;
  read(key: string): Promise<{ data: Buffer; type: PhotoType } | null>;
  remove(key: string): Promise<void>;
  /** Apaga fotos que nenhuma conta usa mais (sobras de falhas). Ignora arquivos recentes, que podem estar sendo gravados. */
  removeUnused(inUse: Set<string>, olderThanMs: number, now?: number): Promise<number>;
}

/** Fotos de perfil ficam como arquivos soltos em `<dataDir>/avatars/<chave>.img`. */
export async function openPhotoStore(dataDir: string): Promise<PhotoStore> {
  const dir = path.join(dataDir, "avatars");
  await mkdir(dir, { recursive: true });

  const fileOf = (key: string) => path.join(dir, `${key}.img`);

  return {
    async save(data, kind = "avatar") {
      if (data.length === 0 || data.length > photoMaxBytes(kind) || !detectPhotoType(data)) return null;
      const key = randomBytes(12).toString("hex");
      // Grava num arquivo temporário e renomeia: nunca fica uma foto pela metade.
      const temp = `${fileOf(key)}.tmp`;
      await writeFile(temp, data);
      await rename(temp, fileOf(key));
      return key;
    },

    async read(key) {
      if (!isPhotoKey(key)) return null;
      try {
        const data = await readFile(fileOf(key));
        const type = detectPhotoType(data);
        return type ? { data, type } : null;
      } catch {
        return null;
      }
    },

    async remove(key) {
      if (!isPhotoKey(key)) return;
      await rm(fileOf(key), { force: true });
    },

    async removeUnused(inUse, olderThanMs, now = Date.now()) {
      let removed = 0;
      for (const name of await readdir(dir)) {
        const match = /^([a-f0-9]{24})\.(img|img\.tmp)$/.exec(name);
        if (!match || inUse.has(match[1])) continue;
        const info = await stat(path.join(dir, name)).catch(() => null);
        if (!info || now - info.mtimeMs < olderThanMs) continue;
        await rm(path.join(dir, name), { force: true });
        removed += 1;
      }
      return removed;
    },
  };
}

let instance: PhotoStore | null = null;

export async function initPhotoStore(dataDir: string): Promise<PhotoStore> {
  instance = await openPhotoStore(dataDir);
  return instance;
}

/** Usa um armazenamento já pronto (o do Postgres, quando há `DATABASE_URL`). */
export function setPhotoStore(store: PhotoStore): PhotoStore {
  instance = store;
  return store;
}

export function getPhotoStore(): PhotoStore {
  if (!instance) throw new Error("O armazenamento de fotos ainda não foi iniciado.");
  return instance;
}
