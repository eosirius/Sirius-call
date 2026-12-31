// Escolhas do status personalizado (o servidor confere tudo de novo: groups/friends/customStatus.ts).
import type { CustomStatus } from "./api";

export const CUSTOM_STATUS_MAX = 60;

/** Emojis de atalho no seletor. */
export const CUSTOM_STATUS_EMOJIS = ["🎮", "🎧", "📚", "🍕", "💤", "🚗", "💻", "🔥"] as const;

/** Depois de quanto tempo o status some sozinho. `minutes` ausente = até eu mudar. */
export const CUSTOM_STATUS_DURATIONS: { minutes?: number; label: string }[] = [
  { label: "Não apagar" },
  { minutes: 30, label: "Apagar em 30 minutos" },
  { minutes: 60, label: "Apagar em 1 hora" },
  { minutes: 240, label: "Apagar em 4 horas" },
  { minutes: 1440, label: "Apagar em 24 horas" },
];

/** "🎮 Jogando Valorant" (ou só o texto, ou só o emoji). Vazio devolve "". */
export function formatCustomStatus(status: CustomStatus | null | undefined): string {
  if (!status) return "";
  return [status.emoji ?? "", status.text].filter((part) => part !== "").join(" ");
}
