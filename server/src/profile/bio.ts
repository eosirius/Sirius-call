// "Sobre mim": um texto curto no perfil (até 190 caracteres), visível a quem divide uma constelação com a pessoa (cartão do membro).
// Só texto: o app nunca o desenha como HTML. Só contas têm; convidado não.
import type { DbStore } from "../storage/database.js";

export const BIO_MAX = 190;

/** Texto do "Sobre mim": quebras de linha ficam (no máximo 4 seguidas viram 2), controles saem; vazio apaga (null). */
export function parseBio(value: unknown): { ok: true; bio: string | null } | { ok: false; error: string } {
  if (value === null || value === undefined) return { ok: true, bio: null };
  if (typeof value !== "string") return { ok: false, error: "O texto precisa ser um texto." };
  // eslint-disable-next-line no-control-regex
  const bio = value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (bio.length === 0) return { ok: true, bio: null };
  if ([...bio].length > BIO_MAX) return { ok: false, error: `O "Sobre mim" pode ter até ${BIO_MAX} caracteres.` };
  return { ok: true, bio };
}

export function getBio(db: DbStore, subjectId: string): string | null {
  return db.get().users.find((u) => u.id === subjectId)?.bio ?? null;
}

/** Grava (ou apaga, com null) o "Sobre mim" da conta. Devolve false se a conta não existe. */
export async function setBio(db: DbStore, subjectId: string, bio: string | null): Promise<boolean> {
  return db.update((data) => {
    const user = data.users.find((u) => u.id === subjectId);
    if (!user) return false;
    if (bio === null) delete user.bio;
    else user.bio = bio;
    return true;
  });
}
