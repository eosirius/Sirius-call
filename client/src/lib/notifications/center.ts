// Central de notificações: o histórico do que avisou a pessoa (mensagens de quem ela segue, menções, mensagens diretas,
// pedidos de amizade e conquistas). Fica só neste navegador, por conta, num anel de no máximo MAX itens. Nada vai ao servidor.
// É um registro SILENCIOSO: "Não perturbar" corta som e aviso do sistema, mas as notificações continuam aparecendo aqui.

export type NotificationKind = "mention" | "dm" | "message" | "friend" | "request" | "achievement" | "reminder";

export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  at: number;
  read: boolean;
  /** Para onde levar ao clicar (canal de texto ou conversa direta). */
  channelId?: string;
  groupId?: string;
  /** Conquista (abre a Coleção). */
  achievementId?: string;
}

export const MAX_NOTIFICATIONS = 50;

const PREFIX = "discord-lite:notification-center:";

let owner: string | null = null;
let items: readonly NotificationItem[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of [...listeners]) listener();
}

function save(): void {
  if (!owner) return;
  try {
    localStorage.setItem(PREFIX + owner, JSON.stringify(items));
  } catch {
    // Sem armazenamento: o histórico vale até fechar o app.
  }
}

function isItem(value: unknown): value is NotificationItem {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === "string" && typeof v.kind === "string" && typeof v.title === "string" && typeof v.body === "string" && typeof v.at === "number" && typeof v.read === "boolean";
}

/** Troca de quem está logado: carrega o histórico daquela conta (ou limpa, com null). */
export function setNotificationOwner(userId: string | null): void {
  owner = userId;
  items = [];
  if (userId) {
    try {
      const raw = localStorage.getItem(PREFIX + userId);
      const data: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(data)) items = data.filter(isItem).slice(0, MAX_NOTIFICATIONS);
    } catch {
      items = [];
    }
  }
  emit();
}

export function getNotifications(): readonly NotificationItem[] {
  return items;
}

export function getUnreadCount(): number {
  let n = 0;
  for (const item of items) if (!item.read) n++;
  return n;
}

export function subscribeNotifications(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let counter = 0;

/** Acrescenta no topo. Dedupe: a mesma conquista (ou o mesmo pedido de amizade) não entra duas vezes. */
export function addNotification(input: Omit<NotificationItem, "id" | "at" | "read"> & { at?: number; dedupeKey?: string }): void {
  if (!owner) return;
  const { dedupeKey, at, ...rest } = input;
  const key = dedupeKey ?? (rest.kind === "achievement" ? `achievement:${rest.achievementId}` : null);
  if (key && items.some((i) => i.id.startsWith(`${key}#`))) return;
  const id = `${key ?? rest.kind}#${Date.now().toString(36)}${(counter++).toString(36)}`;
  const item: NotificationItem = { ...rest, id, at: at ?? Date.now(), read: false };
  items = [item, ...items].slice(0, MAX_NOTIFICATIONS);
  save();
  emit();
}

export function markAllNotificationsRead(): void {
  if (!items.some((i) => !i.read)) return;
  items = items.map((i) => (i.read ? i : { ...i, read: true }));
  save();
  emit();
}

export function markNotificationRead(id: string): void {
  if (!items.some((i) => i.id === id && !i.read)) return;
  items = items.map((i) => (i.id === id ? { ...i, read: true } : i));
  save();
  emit();
}

export function removeNotification(id: string): void {
  if (!items.some((i) => i.id === id)) return;
  items = items.filter((i) => i.id !== id);
  save();
  emit();
}

export function clearNotifications(): void {
  if (items.length === 0) return;
  items = [];
  save();
  emit();
}
