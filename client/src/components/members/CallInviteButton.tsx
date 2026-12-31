import { useEffect, useRef, useState } from "react";
import { inviteToCall, type CallInviteDelivery } from "../../lib/api";
import { PhoneIcon } from "../icons";

/** O texto que a pessoa lê depois de chamar: se o aviso chegou ou por que não foi possível. */
export function inviteResultText(name: string, delivered: CallInviteDelivery): string {
  if (delivered === "live") return `${name} foi chamada.`;
  if (delivered === "push") return `${name} está com o app fechado: o aviso foi pelo celular.`;
  return `Não deu para avisar ${name} agora (offline, sem aviso ligado ou em Não perturbar).`;
}

interface CallInviteButtonProps {
  groupId: string;
  channel: { id: string; name: string };
  person: { id: string; name: string };
  className?: string;
}

/** "Chamar para #canal": avisa a pessoa para entrar na chamada em que estou. Mostra o resultado logo abaixo do botão. */
export default function CallInviteButton({ groupId, channel, person, className = "" }: CallInviteButtonProps) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function call() {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const result = await inviteToCall(groupId, channel.id, person.id);
      setNote({ text: inviteResultText(person.name, result.delivered), error: result.delivered === "none" });
    } catch (err) {
      setNote({ text: err instanceof Error ? err.message : "Não foi possível chamar.", error: true });
    } finally {
      setBusy(false);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setNote(null), 6000);
    }
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => void call()}
        disabled={busy}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink disabled:opacity-60"
      >
        <PhoneIcon className="h-4 w-4" />
        {busy ? "Chamando..." : `Chamar para #${channel.name}`}
      </button>
      {note && (
        <p role="status" className={`mt-1 text-xs ${note.error ? "text-red-400" : "text-gray-300"}`}>
          {note.text}
        </p>
      )}
    </div>
  );
}
