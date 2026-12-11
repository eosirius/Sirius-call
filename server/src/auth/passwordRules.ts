import { parsePassword } from "../lib/validate.js";

export const PASSWORD_RULE = "A senha precisa ter de 8 a 128 caracteres e pelo menos 1 número.";

/** O formato da senha (de uma conta nova ou de uma troca): 8 a 128 caracteres e pelo menos 1 número. null = está certo. */
export function passwordFormatProblem(password: unknown): string | null {
  if (typeof password !== "string") return PASSWORD_RULE;
  if (!parsePassword(password) || !/[0-9]/.test(password)) return PASSWORD_RULE;
  return null;
}

/**
 * Regras da senha nova (o client repete as mesmas para avisar antes de enviar; quem vale é este servidor):
 * 8 a 128 caracteres com pelo menos 1 número, diferente do nome de usuário e da senha atual, e não só um caractere repetido.
 * Devolve a mensagem de erro, ou null se está tudo certo.
 */
export function checkNewPassword(input: { password: unknown; confirm: unknown; username: string; current?: string }): string | null {
  if (typeof input.password !== "string" || typeof input.confirm !== "string") return "Digite a nova senha e a confirmação.";
  if (input.password !== input.confirm) return "A confirmação não é igual à nova senha.";
  if (passwordFormatProblem(input.password)) return "A nova senha precisa ter de 8 a 128 caracteres e pelo menos 1 número.";
  if (input.password.toLowerCase() === input.username.toLowerCase()) return "A senha não pode ser igual ao nome de usuário.";
  if (/^(.)\1+$/u.test(input.password)) return "Escolha uma senha menos óbvia (não só o mesmo caractere repetido).";
  if (input.current !== undefined && input.password === input.current) return "A nova senha precisa ser diferente da atual.";
  return null;
}
