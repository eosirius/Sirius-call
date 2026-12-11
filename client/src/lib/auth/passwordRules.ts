/**
 * Regras da senha nova. São as mesmas do servidor (server/src/auth/passwordRules.ts): aqui só servem para avisar
 * antes de enviar; quem decide é o servidor. Devolve a mensagem de erro, ou null se está tudo certo.
 */
export function checkNewPassword(input: { password: string; confirm: string; username: string; current?: string }): string | null {
  if (input.password !== input.confirm) return "A confirmação não é igual à nova senha.";
  if (input.password.length < 8 || input.password.length > 128) return "A nova senha precisa ter de 8 a 128 caracteres.";
  if (input.password.toLowerCase() === input.username.toLowerCase()) return "A senha não pode ser igual ao nome de usuário.";
  if (/^(.)\1+$/u.test(input.password)) return "Escolha uma senha menos óbvia (não só o mesmo caractere repetido).";
  if (input.current !== undefined && input.password === input.current) return "A nova senha precisa ser diferente da atual.";
  return null;
}
