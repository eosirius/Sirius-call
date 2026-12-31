import { parseCallPing, type CallPing } from "../call/pings";
import { ApiError, openChatStream, type AchievementUnlock, type ChatMessage, type ChatReaction, type DirectCallEnd, type DirectCallEvent, type DirectCallView, type EventView, type PollView, type ReminderView } from "../api";
import { createSseParser, type SseEvent } from "./sse";

export type ChatEvent =
  | { type: "ready" }
  | { type: "message"; message: ChatMessage }
  | { type: "removed"; channelId: string; id: number; threadId: number | null }
  | { type: "reaction"; channelId: string; id: number; reactions: ChatReaction[]; threadId: number | null }
  | { type: "updated"; message: ChatMessage }
  | { type: "typing"; channelId: string; userId: string; name: string }
  | { type: "friends" }
  | { type: "call"; event: DirectCallEvent }
  | { type: "unlock"; unlock: AchievementUnlock }
  | { type: "poll"; channelId: string; messageId: number; poll: PollView }
  | { type: "event"; channelId: string; messageId: number; event: EventView }
  | { type: "reminder"; reminder: ReminderView }
  | { type: "call-ping"; ping: CallPing };

function isPoll(value: unknown): value is PollView {
  if (typeof value !== "object" || value === null) return false;
  const p = value as Record<string, unknown>;
  return typeof p.question === "string" && Array.isArray(p.options) && typeof p.closed === "boolean" && typeof p.anonymous === "boolean" && typeof p.multiple === "boolean";
}

function isEvent(value: unknown): value is EventView {
  if (typeof value !== "object" || value === null) return false;
  const e = value as Record<string, unknown>;
  return typeof e.title === "string" && typeof e.startsAt === "number" && typeof e.status === "string" && typeof e.counts === "object" && e.counts !== null && typeof e.people === "object" && e.people !== null;
}

function isReminder(value: unknown): value is ReminderView {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  return typeof r.id === "string" && typeof r.text === "string" && typeof r.dueAt === "number" && typeof r.channelId === "string";
}

function isMessage(value: unknown): value is ChatMessage {
  if (typeof value !== "object" || value === null) return false;
  const m = value as Record<string, unknown>;
  return (
    typeof m.id === "number" &&
    typeof m.channelId === "string" &&
    typeof m.authorId === "string" &&
    typeof m.authorName === "string" &&
    typeof m.body === "string" &&
    typeof m.createdAt === "number"
  );
}

/** Transforma um evento cru do servidor em algo que o app entende. Qualquer coisa estranha vira null (é ignorada). */
export function parseChatEvent(event: SseEvent): ChatEvent | null {
  let data: unknown;
  try {
    data = JSON.parse(event.data);
  } catch {
    return null;
  }
  if (event.event === "ready") return { type: "ready" };
  if (event.event === "friends") return { type: "friends" };
  if (event.event === "achievement_unlocked") {
    const d = data as { achievementId?: unknown; name?: unknown; description?: unknown; rewards?: unknown } | null;
    if (typeof d?.achievementId !== "string" || typeof d.name !== "string" || typeof d.description !== "string") return null;
    const rewards = Array.isArray(d.rewards)
      ? d.rewards.filter((r): r is { type: "banner" | "frame" | "badge" | "sound"; id: string } => !!r && typeof (r as { id?: unknown }).id === "string" && ["banner", "frame", "badge", "sound"].includes((r as { type?: string }).type ?? ""))
      : [];
    return { type: "unlock", unlock: { achievementId: d.achievementId.slice(0, 60), name: d.name.slice(0, 80), description: d.description.slice(0, 200), rewards } };
  }
  if (event.event === "call") {
    const d = data as { type?: unknown; call?: unknown; id?: unknown; reason?: unknown; peerName?: unknown } | null;
    if (d?.type === "update" && typeof d.call === "object" && d.call !== null && typeof (d.call as DirectCallView).id === "string") {
      return { type: "call", event: { type: "update", call: d.call as DirectCallView } };
    }
    const reasons: DirectCallEnd[] = ["declined", "canceled", "missed", "hangup", "expired"];
    if (d?.type === "ended" && typeof d.id === "string" && reasons.includes(d.reason as DirectCallEnd)) {
      return { type: "call", event: { type: "ended", id: d.id, reason: d.reason as DirectCallEnd, peerName: typeof d.peerName === "string" ? d.peerName : "Alguém" } };
    }
    return null;
  }
  if (event.event === "poll") {
    const d = data as { channelId?: unknown; messageId?: unknown; poll?: unknown } | null;
    return typeof d?.channelId === "string" && typeof d.messageId === "number" && isPoll(d.poll) ? { type: "poll", channelId: d.channelId, messageId: d.messageId, poll: d.poll } : null;
  }
  if (event.event === "event") {
    const d = data as { channelId?: unknown; messageId?: unknown; event?: unknown } | null;
    return typeof d?.channelId === "string" && typeof d.messageId === "number" && isEvent(d.event) ? { type: "event", channelId: d.channelId, messageId: d.messageId, event: d.event } : null;
  }
  if (event.event === "call-ping") {
    const ping = parseCallPing(data);
    return ping ? { type: "call-ping", ping } : null;
  }
  if (event.event === "reminder") {
    const reminder = (data as { reminder?: unknown } | null)?.reminder;
    return isReminder(reminder) ? { type: "reminder", reminder: { ...reminder, text: reminder.text.slice(0, 300) } } : null;
  }
  if (event.event === "updated") {
    const message = (data as { message?: unknown } | null)?.message;
    return isMessage(message) ? { type: "updated", message } : null;
  }
  if (event.event === "typing") {
    const d = data as { channelId?: unknown; userId?: unknown; name?: unknown } | null;
    return typeof d?.channelId === "string" && typeof d.userId === "string" && typeof d.name === "string"
      ? { type: "typing", channelId: d.channelId, userId: d.userId, name: d.name.slice(0, 40) }
      : null;
  }
  if (event.event === "message") {
    const message = (data as { message?: unknown } | null)?.message;
    return isMessage(message) ? { type: "message", message } : null;
  }
  if (event.event === "removed") {
    const d = data as { channelId?: unknown; id?: unknown; threadId?: unknown } | null;
    return typeof d?.channelId === "string" && typeof d.id === "number" ? { type: "removed", channelId: d.channelId, id: d.id, threadId: typeof d.threadId === "number" ? d.threadId : null } : null;
  }
  if (event.event === "reaction") {
    const d = data as { channelId?: unknown; id?: unknown; reactions?: unknown; threadId?: unknown } | null;
    if (typeof d?.channelId !== "string" || typeof d.id !== "number" || !Array.isArray(d.reactions)) return null;
    const reactions = d.reactions.filter(
      (r): r is ChatReaction => !!r && typeof (r as ChatReaction).emoji === "string" && Array.isArray((r as ChatReaction).users)
    );
    return { type: "reaction", channelId: d.channelId, id: d.id, reactions, threadId: typeof d.threadId === "number" ? d.threadId : null };
  }
  return null;
}

/** Espera entre tentativas de reconectar: 1 s, 2 s, 4 s... no máximo 15 s. */
export function backoffDelay(attempt: number): number {
  return Math.min(15_000, 1000 * 2 ** Math.min(attempt, 4));
}

/** Sem receber nada (nem o "ping" do servidor, que vem a cada 20 s) por este tempo, a conexão é considerada morta. */
const SILENCE_LIMIT_MS = 60_000;

export interface StreamHandlers {
  onReady: () => void;
  onMessage: (message: ChatMessage) => void;
  /** `threadId`: a mensagem apagada era resposta desse tópico (null = do canal). */
  onRemoved: (channelId: string, id: number, threadId: number | null) => void;
  /** Uma mensagem foi editada ou fixada/desafixada. */
  onUpdated: (message: ChatMessage) => void;
  /** Alguém está escrevendo num canal. */
  onTyping: (channelId: string, userId: string, name: string) => void;
  onReaction: (channelId: string, id: number, reactions: ChatReaction[], threadId: number | null) => void;
  /** Algo mudou na lista de amigos (pedido, amizade, status): o app consulta de novo. */
  onFriends: () => void;
  /** Uma ligação direta tocou, foi atendida ou acabou. */
  onCall: (event: DirectCallEvent) => void;
  /** Você acabou de ganhar uma conquista. */
  onUnlock: (unlock: AchievementUnlock) => void;
  /** Os votos de uma enquete mudaram (ou ela foi encerrada). O `poll` do evento não traz as suas escolhas. */
  onPoll: (channelId: string, messageId: number, poll: PollView) => void;
  /** Alguém respondeu a um evento, ou ele foi cancelado. */
  onEvent: (channelId: string, messageId: number, event: EventView) => void;
  /** Um lembrete seu venceu. */
  onReminder: (reminder: ReminderView) => void;
  /** Alguém te chamou para uma chamada. */
  onCallPing: (ping: CallPing) => void;
  onDisconnected: () => void;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}

/** Mantém a conexão de tempo real aberta, reconectando sozinha, até `signal` ser cancelado. */
export async function runChatStream(handlers: StreamHandlers, signal: AbortSignal): Promise<void> {
  let attempt = 0;
  while (!signal.aborted) {
    // Esta tentativa tem o próprio controle, para o vigia de silêncio poder derrubá-la sem cancelar tudo.
    const inner = new AbortController();
    const onOuterAbort = () => inner.abort();
    signal.addEventListener("abort", onOuterAbort, { once: true });
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    const kick = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => inner.abort(), SILENCE_LIMIT_MS);
    };

    try {
      kick();
      const res = await openChatStream(inner.signal);
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      const parse = createSseParser((raw) => {
        const event = parseChatEvent(raw);
        if (!event) return;
        if (event.type === "ready") {
          attempt = 0;
          handlers.onReady();
        } else if (event.type === "message") handlers.onMessage(event.message);
        else if (event.type === "updated") handlers.onUpdated(event.message);
        else if (event.type === "typing") handlers.onTyping(event.channelId, event.userId, event.name);
        else if (event.type === "friends") handlers.onFriends();
        else if (event.type === "call") handlers.onCall(event.event);
        else if (event.type === "unlock") handlers.onUnlock(event.unlock);
        else if (event.type === "poll") handlers.onPoll(event.channelId, event.messageId, event.poll);
        else if (event.type === "event") handlers.onEvent(event.channelId, event.messageId, event.event);
        else if (event.type === "reminder") handlers.onReminder(event.reminder);
        else if (event.type === "call-ping") handlers.onCallPing(event.ping);
        else if (event.type === "reaction") handlers.onReaction(event.channelId, event.id, event.reactions, event.threadId);
        else handlers.onRemoved(event.channelId, event.id, event.threadId);
      });
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        kick();
        parse(decoder.decode(value, { stream: true }));
      }
    } catch (err) {
      // Sessão recusada: o app já voltou para a tela de entrada, não adianta tentar de novo.
      if (err instanceof ApiError && err.status === 401) return;
    } finally {
      clearTimeout(watchdog);
      signal.removeEventListener("abort", onOuterAbort);
    }

    if (signal.aborted) return;
    handlers.onDisconnected();
    await sleep(backoffDelay(attempt++), signal);
  }
}
