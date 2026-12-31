import { useEffect, useMemo, useState } from "react";
import { useChat } from "../../hooks/useChat";
import { answerChatEvent, cancelChatEvent, type ChatMessage, type EventView, type RsvpAnswer } from "../../lib/api";
import { downloadIcs, formatStart, namesLine, statusLabel, statusNow } from "../../lib/events";
import ConfirmButton from "../groups/ConfirmButton";

interface EventMessageProps {
  message: ChatMessage;
  event: EventView;
  selfId: string;
  /** Quem criou o evento ou quem modera o canal pode cancelar (o servidor confere de novo). */
  canCancel: boolean;
  /** Pode responder (cargo permite; o servidor confere de novo). */
  canAnswer: boolean;
}

const ANSWERS: { id: RsvpAnswer; label: string; mark: string }[] = [
  { id: "yes", label: "Vou", mark: "✓" },
  { id: "maybe", label: "Talvez", mark: "?" },
  { id: "no", label: "Não vou", mark: "✕" },
];

/** Um relógio calmo para o cartão: a cada 30 s (o estado "começou" aparece sem recarregar, sem redesenhar a cada segundo). */
function useCoarseNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * O evento dentro do chat: nome, horário no relógio de quem olha, descrição e três botões (Vou / Talvez / Não vou; clicar de novo
 * na escolha tira a resposta). Quem vai aparece ao vivo. Vale para qualquer pessoa da constelação; "Cancelar" é de quem criou ou modera.
 */
export default function EventMessage({ message, event, selfId, canCancel, canAnswer }: EventMessageProps) {
  const { store } = useChat();
  const now = useCoarseNow();
  const [busy, setBusy] = useState<RsvpAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const status = statusNow(event, now);
  const closed = status === "cancelled" || status === "ended";
  const mine: RsvpAnswer | null = useMemo(() => (["yes", "maybe", "no"] as const).find((a) => event.people[a].some((p) => p.id === selfId)) ?? null, [event, selfId]);
  const locked = closed || !canAnswer;

  async function answer(next: RsvpAnswer) {
    if (busy || locked) return;
    setBusy(next);
    setError(null);
    try {
      const updated = await answerChatEvent(message.channelId, message.id, mine === next ? null : next);
      store.setEvent(message.channelId, message.id, updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível responder.");
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    setError(null);
    try {
      store.setEvent(message.channelId, message.id, await cancelChatEvent(message.channelId, message.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível cancelar o evento.");
    }
  }

  const going = namesLine(event.people.yes, event.counts.yes);
  const maybe = namesLine(event.people.maybe, event.counts.maybe);
  const summary = `${event.title}, ${formatStart(event.startsAt, now)}. ${event.counts.yes} vão, ${event.counts.maybe} talvez, ${event.counts.no} não vão. ${statusLabel(event, now)}.`;

  return (
    <section aria-label={`Evento: ${event.title}`} className="w-[min(22rem,85vw)] max-w-full rounded-2xl bg-surface-700 p-3 ring-1 ring-surface-600">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-accent">
        <span aria-hidden="true">📅</span>
        <span>{statusLabel(event, now)}</span>
      </p>
      <h3 className={`mt-0.5 break-words text-sm font-semibold ${status === "cancelled" ? "text-gray-400 line-through" : "text-ink"}`}>{event.title}</h3>
      <p className="text-xs text-gray-300">{formatStart(event.startsAt, now)}</p>
      {event.description && <p className="mt-1.5 whitespace-pre-wrap break-words text-xs text-gray-200">{event.description}</p>}

      <div role="group" aria-label="Sua resposta" className="mt-2.5 grid grid-cols-3 gap-1.5">
        {ANSWERS.map((a) => {
          const selected = mine === a.id;
          return (
            <button
              key={a.id}
              type="button"
              aria-pressed={selected}
              aria-disabled={locked}
              onClick={() => void answer(a.id)}
              className={`rounded-lg px-2 py-1.5 text-xs outline-none ring-1 transition focus-visible:ring-2 focus-visible:ring-accent ${
                selected ? "bg-accent font-semibold text-surface-900 ring-accent" : "bg-surface-800 text-gray-200 ring-surface-600"
              } ${locked ? "cursor-default opacity-70" : "hover:ring-accent/70"}`}
            >
              <span aria-hidden="true">{a.mark} </span>
              {a.label}
              <span className="ml-1 tabular-nums opacity-80">{event.counts[a.id]}</span>
            </button>
          );
        })}
      </div>

      {(going || maybe) && (
        <ul className="mt-2 space-y-0.5 text-[11px] text-gray-400">
          {going && (
            <li className="truncate">
              <span className="font-semibold text-gray-300">Vão:</span> {going}
            </li>
          )}
          {maybe && (
            <li className="truncate">
              <span className="font-semibold text-gray-300">Talvez:</span> {maybe}
            </li>
          )}
        </ul>
      )}

      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-400">
        <span>Criado por {event.createdByName}</span>
        {!closed && (
          <button
            type="button"
            onClick={() => downloadIcs(event, `${message.channelId}-${message.id}`)}
            className="rounded underline outline-none transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
          >
            Adicionar à agenda
          </button>
        )}
        {!closed && canCancel && <ConfirmButton label="Cancelar evento" confirmLabel="Cancelar mesmo?" onConfirm={() => void cancel()} />}
      </p>
      <p aria-live="polite" className="sr-only">
        {summary}
      </p>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}
