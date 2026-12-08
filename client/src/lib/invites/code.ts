// Tudo o que é só texto/número sobre convites: ler o que a pessoa colou, formatar o código, montar o link.

/**
 * Entende o que a pessoa colou ou digitou: "k7qm-3xpd", "K7QM 3XPD" ou o link inteiro (".../?convite=K7QM3XPD").
 * Devolve o código limpo (8 letras e números), ou null se não tem o formato certo.
 * (O servidor faz a mesma limpeza: o convite nunca é "confiado" só porque o app já limpou.)
 */
export function normalizeInviteInput(input: string): string | null {
  const text = input.slice(0, 300);
  const fromLink = /[?&]convite=([^&#\s]+)/i.exec(text);
  const code = (fromLink ? fromLink[1] : text).toUpperCase().replace(/[^A-Z0-9]/g, "");
  return code.length === 8 ? code : null;
}

/** "K7QM3XPD" vira "K7QM-3XPD", mais fácil de ler e ditar. */
export function formatInviteCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/** O link que a pessoa manda para os amigos. Abre o site no mesmo endereço em que ela está. */
export function inviteLink(code: string, origin: string = window.location.origin): string {
  return `${origin}/?convite=${code}`;
}

export function describeExpiry(expiresAt: number | null, now: number = Date.now()): string {
  if (expiresAt === null) return "Não expira";
  const remaining = expiresAt - now;
  if (remaining <= 0) return "Expirado";

  const minutes = Math.ceil(remaining / 60_000);
  if (minutes < 60) return `Expira em ${minutes} min`;

  const hours = Math.floor(remaining / 3_600_000);
  if (hours < 24) return `Expira em ${hours} h`;

  const days = Math.floor(remaining / 86_400_000);
  return `Expira em ${days} ${days === 1 ? "dia" : "dias"}`;
}

export function describeUses(uses: number, maxUses: number | null): string {
  if (maxUses === null) return `${uses} ${uses === 1 ? "uso" : "usos"}`;
  return `${uses} de ${maxUses} ${maxUses === 1 ? "uso" : "usos"}`;
}

export type InviteExpiry = "1h" | "1d" | "7d" | "never";

export const EXPIRY_OPTIONS: { value: InviteExpiry; label: string }[] = [
  { value: "1h", label: "1 hora" },
  { value: "1d", label: "1 dia" },
  { value: "7d", label: "7 dias" },
  { value: "never", label: "Sem validade" },
];

/** "" significa sem limite. */
export const USES_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "Ilimitados" },
  { value: "1", label: "1 uso" },
  { value: "5", label: "5 usos" },
  { value: "10", label: "10 usos" },
];
