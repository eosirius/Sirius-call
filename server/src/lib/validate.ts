const USERNAME_MAX = 24;
const ROOM_MAX = 32;
const LABEL_MAX = 32;

/** Tira caracteres de controle e espaços repetidos. */
function cleanText(input: string): string {
  return input
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Limpa o nome de exibição (usado por convidados): tira espaços extras e caracteres de controle. */
export function sanitizeUsername(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const cleaned = cleanText(input);
  if (cleaned.length < 1 || cleaned.length > USERNAME_MAX) return null;
  return cleaned;
}

/** Nome de grupo ou de canal: de 1 a 32 caracteres, texto livre (acentos e espaços valem). */
export function sanitizeLabel(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const cleaned = cleanText(input);
  if (cleaned.length < 1 || cleaned.length > LABEL_MAX) return null;
  return cleaned;
}

/** Transforma o nome da sala em um slug seguro (a-z, 0-9, hífen e underline). */
export function sanitizeRoomName(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const slug = input
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // remove acentos
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length < 1 || slug.length > ROOM_MAX) return null;
  return slug;
}

const ACCOUNT_USERNAME = /^[A-Za-z0-9_.-]{3,24}$/;
const NEW_ACCOUNT_USERNAME = /^[A-Za-z0-9_.-]{4,24}$/;

/** O menor nome que uma conta NOVA (ou uma troca de nome) aceita. Contas antigas com 3 letras continuam entrando. */
export const NEW_USERNAME_MIN = 4;

/**
 * Nome de usuário para ENTRAR ou procurar uma conta: 3 a 24 caracteres, só letras, números, ponto, hífen e sublinhado.
 * (Continua aceitando 3 para que as contas criadas antes da regra dos 4 não percam o acesso.)
 */
export function parseAccountUsername(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim();
  return ACCOUNT_USERNAME.test(value) ? value : null;
}

/** Nome de usuário para CRIAR conta ou TROCAR de nome: 4 a 24 caracteres, mesmos símbolos. */
export function parseNewAccountUsername(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim();
  return NEW_ACCOUNT_USERNAME.test(value) ? value : null;
}

export const NEW_USERNAME_RULE = `Nome de usuário: de ${NEW_USERNAME_MIN} a 24 caracteres, só letras, números, ponto, hífen ou sublinhado.`;

/** Senha: 8 a 128 caracteres. Não removemos espaços nem mexemos no que a pessoa digitou. */
export function parsePassword(input: unknown): string | null {
  if (typeof input !== "string") return null;
  return input.length >= 8 && input.length <= 128 ? input : null;
}
