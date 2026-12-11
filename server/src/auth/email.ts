const FORBIDDEN = /[\s<>()[\],;:\\"]/;

/**
 * Valida e normaliza um e-mail: tira espaços, põe em minúsculas e confere o formato (um "@", domínio com ponto,
 * sem espaços nem caracteres que serviriam para injetar cabeçalhos). Devolve null se não serve.
 */
export function parseEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  if (email.length < 6 || email.length > 254) return null;

  const at = email.indexOf("@");
  if (at < 1 || at !== email.lastIndexOf("@")) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length > 64 || FORBIDDEN.test(local) || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;

  const labels = domain.split(".");
  if (labels.length < 2) return null;
  if (labels[labels.length - 1].length < 2) return null;
  for (const label of labels) {
    if (!/^[a-z0-9-]{1,63}$/.test(label) || label.startsWith("-") || label.endsWith("-")) return null;
  }
  return email;
}

/** "sirius@gmail.com" -> "s*****@gmail.com": mostra para onde foi o código sem entregar o endereço inteiro. */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at < 1) return "***";
  return `${email[0]}${"*".repeat(Math.min(Math.max(at - 1, 3), 8))}${email.slice(at)}`;
}

/** Quem digita um "@" está informando um e-mail (nomes de usuário não têm "@"). */
export function looksLikeEmail(text: string): boolean {
  return text.includes("@");
}
