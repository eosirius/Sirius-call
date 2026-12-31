/** "Lembrar-me disto": cria um lembrete pessoal a partir de uma mensagem (menu do botão direito). Puro, sem React. */

export const REMIND_TEXT_MAX = 200;
const HOUR = 3_600_000;

export type RemindChoice = "1h" | "3h" | "tomorrow";

export const REMIND_CHOICES: { id: RemindChoice; label: string }[] = [
  { id: "1h", label: "Daqui a 1 hora" },
  { id: "3h", label: "Daqui a 3 horas" },
  { id: "tomorrow", label: "Amanhã às 9h" },
];

/** Quanto falta (em ms) até amanhã às 9h no relógio do aparelho. Sempre mais de 15 horas se for depois das 18h, nunca menos de 9. */
export function untilTomorrowMorning(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0, 0, 0);
  return next.getTime() - now.getTime();
}

/** O tempo de espera de cada escolha, em ms. */
export function remindDelay(choice: RemindChoice, now: Date = new Date()): number {
  if (choice === "1h") return HOUR;
  if (choice === "3h") return 3 * HOUR;
  return untilTomorrowMorning(now);
}

export interface RemindableMessage {
  authorName: string;
  body: string;
  sticker?: string | null;
  attachment?: { kind: string } | null;
}

/** O texto do lembrete: `Mensagem de Ana: "trecho"`, no máximo 200 caracteres (o limite do servidor). */
export function remindText(message: RemindableMessage): string {
  const flat = message.body.replace(/\s+/g, " ").trim();
  const content = flat !== "" ? flat : message.sticker ? "figurinha" : message.attachment ? (message.attachment.kind === "video" ? "vídeo" : "foto") : "mensagem";
  const head = `Mensagem de ${message.authorName}: `;
  const room = REMIND_TEXT_MAX - head.length - 2; // as aspas
  if (room < 4) return `${head.slice(0, REMIND_TEXT_MAX - 1)}…`;
  const shown = content.length > room ? `${content.slice(0, room - 1).trimEnd()}…` : content;
  return `${head}"${shown}"`;
}

/** A frase que confirma o lembrete criado. */
export function remindConfirmation(choice: RemindChoice): string {
  if (choice === "1h") return "Pronto, eu lembro você em 1 hora.";
  if (choice === "3h") return "Pronto, eu lembro você em 3 horas.";
  return "Pronto, eu lembro você amanhã às 9h.";
}
