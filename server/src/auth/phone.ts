/**
 * Valida e normaliza um celular para o formato internacional "+<país><número>" (E.164).
 * Aceita "+55 (11) 98888-7777", "11 98888-7777" (sem "+": assume Brasil) e "5511988887777".
 * Devolve null se não parece um telefone.
 */
export function parsePhone(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const text = input.trim();
  if (text.length === 0 || text.length > 30 || !/^\+?[\d\s().-]+$/.test(text)) return null;
  const digits = text.replace(/\D/g, "");

  if (text.startsWith("+")) {
    // Internacional: 8 a 15 dígitos, sem começar por 0.
    return digits.length >= 8 && digits.length <= 15 && digits[0] !== "0" ? `+${digits}` : null;
  }
  // Brasil sem "+": DDD + número (10 ou 11 dígitos), ou já com o 55 na frente (12 ou 13).
  if ((digits.length === 10 || digits.length === 11) && digits[0] !== "0") return `+55${digits}`;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) return `+${digits}`;
  return null;
}

/** "+5511988887777" -> "+55 ••••• 7777": mostra para onde foi o código sem entregar o número. */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const last = digits.slice(-4);
  const country = phone.startsWith("+55") ? "+55 " : "";
  return `${country}••••• ${last}`;
}

/** Texto que parece um telefone (e não um nome de usuário): começa com "+" ou tem 8 dígitos ou mais e só símbolos de telefone. */
export function looksLikePhone(text: string): boolean {
  const t = text.trim();
  return /^\+?[\d\s().-]+$/.test(t) && t.replace(/\D/g, "").length >= 8;
}
