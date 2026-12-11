import { parsePassword } from "../lib/validate.js";

/**
 * Regras da senha nova (o client repete as mesmas para avisar antes de enviar; quem vale é este servidor):
 * 8 a 128 caracteres, diferente do nome de usuário e da senha atual, e não só um caractere repetido.
 * Devolve a mensagem de erro, ou null se está tudo certo.
 */
export function checkNewPassword(input: { password: unknown; confirm: unknown; username: string; current?: string }): string | null {
  if (typeof input.password !== "string" || typeof input.confirm !== "string") return "Digite a nova senha e a confirmação.";
  if (input.password !== input.confirm) return "A confirmação não é igual à nova senha.";
  if (!parsePassword(input.password)) return "A nova senha precisa ter de 8 a 128 caracteres.";
  if (input.password.toLowerCase() === input.username.toLowerCase()) return "A senha não pode ser igual ao nome de usuário.";
  if (/^(.)\1+$/u.test(input.password)) return "Escolha uma senha menos óbvia (não só o mesmo caractere repetido).";
  if (input.current !== undefined && input.password === input.current) return "A nova senha precisa ser diferente da atual.";
  return null;
}
