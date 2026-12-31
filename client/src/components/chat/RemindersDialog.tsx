import { useState } from "react";
import { cancelReminder, type ReminderView } from "../../lib/api";
import { formatDue } from "../../lib/reminders";
import Modal from "../Modal";

/** "/lembrar lista": os seus lembretes ativos, cada um com Cancelar. A lista é só sua (o servidor só devolve os seus). */
export default function RemindersDialog({ reminders: initial, onClose }: { reminders: ReminderView[]; onClose: () => void }) {
  const [reminders, setReminders] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  async function cancel(id: string) {
    setError(null);
    try {
      await cancelReminder(id);
      setReminders((list) => list.filter((r) => r.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível cancelar o lembrete.");
    }
  }

  return (
    <Modal title="Seus lembretes" size="md" onClose={onClose}>
      <div className="p-4">
        {reminders.length === 0 ? (
          <p className="py-6 text-center text-sm text-gray-300">Você não tem lembretes ativos. Crie um com /lembrar 20min tirar a pizza.</p>
        ) : (
          <ul className="space-y-1.5" aria-label="Lembretes ativos">
            {reminders.map((r) => (
              <li key={r.id} className="flex items-center gap-3 rounded-xl bg-surface-800 px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-semibold text-ink">{r.text}</span>
                  <span className="block text-xs text-gray-400">
                    {formatDue(r.dueAt)} · código {r.id}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void cancel(r.id)}
                  aria-label={`Cancelar lembrete: ${r.text}`}
                  className="shrink-0 rounded px-2 py-1 text-xs text-gray-300 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Cancelar
                </button>
              </li>
            ))}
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
