import type { StageRole } from "./api";

/** Os textos de cada papel no palco (a tela e o leitor de tela). */
export const STAGE_ROLE_LABEL: Record<StageRole, string> = {
  moderator: "Moderador do palco",
  speaker: "Speaker",
  audience: "Plateia",
};

/** As opções de promoção automática da fila (os mesmos minutos do servidor, groups/stage.ts). */
export const AUTO_PROMOTE_CHOICES: readonly { min: number; label: string }[] = [
  { min: 0, label: "Desligada (só os moderadores chamam)" },
  { min: 1, label: "Depois de 1 minuto na fila" },
  { min: 2, label: "Depois de 2 minutos" },
  { min: 5, label: "Depois de 5 minutos" },
  { min: 10, label: "Depois de 10 minutos" },
  { min: 15, label: "Depois de 15 minutos" },
  { min: 30, label: "Depois de 30 minutos" },
];

export const STAGE_TOPIC_MAX = 80;
export const STAGE_DESCRIPTION_MAX = 300;

/** "agora", "há 3 min", "há 1 h": há quanto tempo a mão está levantada. */
export function waitingLabel(at: number, now: number): string {
  const min = Math.floor(Math.max(0, now - at) / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  return `há ${Math.floor(min / 60)} h`;
}
