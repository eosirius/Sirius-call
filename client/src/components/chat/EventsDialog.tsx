import { useState } from "react";
import { answerChatEvent, type RsvpAnswer, type UpcomingEvent } from "../../lib/api";
import { formatStart, statusLabel } from "../../lib/events";
import { useChat } from "../../hooks/useChat";
import Modal from "../Modal";

/** "/eventos": os próximos eventos das suas constelações, com Vou / Talvez e atalho para o canal. */
export default function EventsDialog({ events: initial, selfId, onClose }: { events: UpcomingEvent[]; selfId: string; onClose: () => void }) {
  const { store, openChat } = useChat();
  const [events, setEvents] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  async function answer(item: UpcomingEvent, next: RsvpAnswer | null) {
    setError(null);
    try {
      const updated = await answerChatEvent(item.channelId, item.messageId, next);
      store.setEvent(item.channelId, item.messageId, updated);
      setEvents((list) => list.map((e) => (e.channelId === item.channelId && e.messageId === item.messageId ? { ...e, event: updated } : e)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível responder.");
    }
  }

  return (
    <Modal title="Próximos eventos" size="md" onClose={onClose}>
      <div className="p-4">
        {events.length === 0 ? (
          <p className="py-6 text-center text-sm text-gray-300">Nenhum evento marcado. Crie um com /evento sexta 20h Noite de jogos.</p>
        ) : (
          <ul className="space-y-2" aria-label="Próximos eventos">
            {events.map((item) => {
              const mine = (["yes", "maybe", "no"] as const).find((a) => item.event.people[a].some((p) => p.id === selfId)) ?? null;
              return (
                <li key={`${item.channelId}:${item.messageId}`} className="rounded-xl bg-surface-800 px-3 py-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-accent">{statusLabel(item.event)}</p>
                  <p className="break-words text-sm font-semibold text-ink">{item.event.title}</p>
                  <p className="text-xs text-gray-400">
                    {formatStart(item.event.startsAt)} · {item.groupName} · #{item.channelName} · {item.event.counts.yes} {item.event.counts.yes === 1 ? "vai" : "vão"}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {(
                      [
                        ["yes", "Vou"],
                        ["maybe", "Talvez"],
                        ["no", "Não vou"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={mine === id}
                        onClick={() => void answer(item, mine === id ? null : id)}
                        className={`rounded px-2 py-1 text-xs outline-none ring-1 transition focus-visible:ring-2 focus-visible:ring-accent ${mine === id ? "bg-accent font-semibold text-surface-900 ring-accent" : "bg-surface-700 text-gray-200 ring-surface-600 hover:ring-accent/70"}`}
                      >
                        {label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        openChat(item.channelId);
                        onClose();
                      }}
                      className="rounded px-2 py-1 text-xs text-gray-300 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      Abrir canal
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {error && (
          <p role="alert" className="mt-2 text-xs text-red-400">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
