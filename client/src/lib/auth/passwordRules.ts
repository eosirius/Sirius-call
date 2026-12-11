/**
 * Regras da senha nova. São as mesmas do servidor (server/src/auth/passwordRules.ts): aqui só servem para avisar
 * antes de enviar; quem decide é o servidor. Devolve a mensagem de erro, ou null se está tudo certo.
 */
/** A regra do formato, em uma frase (a mesma do servidor). */
export const PASSWORD_RULE = "A senha precisa ter de 8 a 128 caracteres e pelo menos 1 número.";

/** Só o formato: 8 a 128 caracteres e pelo menos 1 número. null = está certo. */
export function passwordFormatProblem(password: string): string | null {
  return password.length >= 8 && password.length <= 128 && /[0-9]/.test(password) ? null : PASSWORD_RULE;
}

export function checkNewPassword(input: { password: string; confirm: string; username: string; current?: string }): string | null {
  if (input.password !== input.confirm) return "A confirmação não é igual à nova senha.";
  if (passwordFormatProblem(input.password)) return "A nova senha precisa ter de 8 a 128 caracteres e pelo menos 1 número.";
  if (input.password.toLowerCase() === input.username.toLowerCase()) return "A senha não pode ser igual ao nome de usuário.";
  if (/^(.)\1+$/u.test(input.password)) return "Escolha uma senha menos óbvia (não só o mesmo caractere repetido).";
  if (input.current !== undefined && input.password === input.current) return "A nova senha precisa ser diferente da atual.";
  return null;
}
