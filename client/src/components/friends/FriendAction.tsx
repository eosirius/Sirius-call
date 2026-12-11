import { useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { useFriends } from "../../hooks/useFriends";

/** O id da conta dentro da identidade do LiveKit ("usr_...<sufixo>"); convidados (gst_) não têm conta. */
export function accountIdOf(identity: string): string | null {
  const id = identity.split(".")[0];
  return id.startsWith("usr_") ? id : null;
}

/** Botão do cartão de alguém da tripulação: pedir amizade, aceitar o pedido dele, ou mostrar em que pé está. */
export default function FriendAction({ userId }: { userId: string }) {
  const { state } = useAuth();
  const friends = useFriends();
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  if (!friends.enabled || !friends.overview || state.status !== "authenticated" || state.user.id === userId) return null;
  const { overview } = friends;

  const base = "mt-1 w-full rounded-lg px-3 py-1.5 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-accent";
  if (overview.friends.some((f) => f.id === userId)) return <p className="mt-1 text-center text-xs text-gray-400">Vocês são amigos</p>;
  if (overview.outgoing.some((p) => p.id === userId)) return <p className="mt-1 text-center text-xs text-gray-400">Pedido de amizade enviado</p>;
  if (overview.blocked.some((p) => p.id === userId)) return <p className="mt-1 text-center text-xs text-gray-400">Você bloqueou esta pessoa</p>;
  const incoming = overview.incoming.some((p) => p.id === userId);
  if (overview.friends.length >= overview.friendLimit) {
    return <p className="mt-1 text-center text-xs text-red-400">Você chegou ao limite de {overview.friendLimit} amigos.</p>;
  }

  async function act() {
    setSending(true);
    setError(null);
    try {
      if (incoming) await friends.accept(userId);
      else await friends.request({ userId });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar o pedido.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button type="button" disabled={sending} onClick={() => void act()} className={`${base} bg-accent text-surface-900 hover:bg-accent-hover disabled:cursor-wait disabled:opacity-60`}>
        {incoming ? "Aceitar pedido de amizade" : "Adicionar amigo"}
      </button>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-400">
          {error}
        </p>
      )}
    </>
  );
}
