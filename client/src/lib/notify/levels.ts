// Quanto a pessoa quer ser avisada: por constelação, por canal e nas conversas diretas. Os níveis ficam na conta (servidor),
// porque o aviso com o app fechado (push) também precisa respeitá-los.

export type NotifyLevel = "all" | "mentions" | "none";

export const NOTIFY_LEVELS: { id: NotifyLevel; label: string; hint: string }[] = [
  { id: "all", label: "Todas as mensagens", hint: "Som, contagem e aviso a cada mensagem nova." },
  { id: "mentions", label: "Só quando me mencionarem", hint: "Só avisa quando alguém escrever @seu-nome." },
  { id: "none", label: "Nada", hint: "Sem som, sem contagem e sem aviso. As mensagens continuam no canal." },
];

export interface NotifyPrefs {
  /** Nível das conversas diretas ("mentions" não existe nelas e vale como "all"). */
  dm: NotifyLevel;
  /** Por constelação (id da constelação). */
  groups: Record<string, NotifyLevel>;
  /** Por canal (id do canal); vale mais que o da constelação. */
  channels: Record<string, NotifyLevel>;
  /** Horário silencioso (ausente = desligado). Minutos desde a meia-noite, horário de Brasília (espelha o servidor). */
  quiet?: QuietHours;
}

export interface QuietHours {
  from: number;
  to: number;
}

export const DEFAULT_PREFS: NotifyPrefs = { dm: "all", groups: {}, channels: {} };

export function isLevel(value: unknown): value is NotifyLevel {
  return value === "all" || value === "mentions" || value === "none";
}

/** O nível que vale para um canal: o do canal, senão o da constelação, senão "all". `groupOfChannel` diz a qual constelação o canal pertence. */
export function levelFor(prefs: NotifyPrefs, channelId: string, direct: boolean, groupOfChannel: (channelId: string) => string | undefined): NotifyLevel {
  if (direct) return prefs.dm === "none" ? "none" : "all";
  const own = prefs.channels[channelId];
  if (own) return own;
  const group = groupOfChannel(channelId);
  return (group && prefs.groups[group]) || "all";
}

/** Esta mensagem deve avisar (som, contagem)? */
export function shouldNotify(level: NotifyLevel, mentioned: boolean): boolean {
  return level === "all" || (level === "mentions" && mentioned);
}
