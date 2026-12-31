import { useState, useSyncExternalStore } from "react";
import { useChat } from "../../hooks/useChat";
import { createReminder, type ReminderView } from "../../lib/api";
import { SNOOZE_MS } from "../../lib/reminders";

function Card({ reminder }: { reminder: ReminderView }) {
  const { store, openChat } = useChat();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function snooze() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await createReminder(reminder.channelId, reminder.text, SNOOZE_MS);
      store.dismissReminder(reminder.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível adiar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="alert" className="ui-drop rounded-2xl bg-surface-700 p-3 shadow-lg ring-1 ring-accent/60 panel">
      <p className="text-xs font-semibold text-accent">{reminder.kind === "event" ? "📅 Evento" : `⏰ Lembrete${reminder.late ? " (atrasado)" : ""}`}</p>
      <p className="mt-0.5 break-words text-sm font-semibold text-ink">{reminder.text}</p>
      {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => store.dismissReminder(reminder.id)}
          className="rounded bg-accent px-2.5 py-1 text-xs font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink"
        >
          OK
        </button>
        {reminder.kind !== "event" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void snooze()}
            className="rounded px-2 py-1 text-xs text-gray-200 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
          >
            Adiar 10 min
          </button>
        )}
        {reminder.channelId && (
          <button
            type="button"
            onClick={() => {
              openChat(reminder.channelId);
              store.dismissReminder(reminder.id);
            }}
            className="rounded px-2 py-1 text-xs text-gray-200 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
          >
            Abrir conversa
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Os lembretes que dispararam com o app aberto, como cartões no canto até a pessoa dar OK (um lembrete importante não some sozinho).
 * A fila vive no ChatStore (o evento pode chegar antes deste arquivo carregar). O som e o registro na Central saem no ChatProvider.
 */
export default function ReminderAlerts() {
  const { store } = useChat();
  const fired = useSyncExternalStore(store.subscribe, store.getFiredReminders);
  if (fired.length === 0) return null;
  return (
    <div role="region" aria-label="Lembretes" className="fixed right-3 top-14 z-[60] flex w-[min(22rem,calc(100vw-1.5rem))] flex-col gap-2">
      {fired.map((reminder) => (
        <Card key={`${reminder.id}:${reminder.dueAt}`} reminder={reminder} />
      ))}
    </div>
  );
}
