import { useEffect, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { useFriends } from "../../hooks/useFriends";
import type { Group } from "../../lib/api";
import Avatar from "../Avatar";
import ProfileCard from "../profile/ProfileCard";
import ConstellationGlyph from "./ConstellationGlyph";

/** O id da conta dentro da identidade do LiveKit ("usr_...<sufixo>"); convidados (gst_) não têm conta. */
function accountIdOf(identity: string): string | null {
  const id = identity.split(".")[0];
  return id.startsWith("usr_") ? id : null;
}

/** Botão do cartão de alguém da tripulação: pedir amizade, aceitar o pedido dele, ou mostrar em que pé está. */
function FriendAction({ userId }: { userId: string }) {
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

interface MembersPanelProps {
  /** Constelação vista agora. */
  group: Group | null;
  onClose: () => void;
}

/**
 * A tripulação, num painel flutuante que abre pelo botão do topo (não é uma coluna fixa).
 * Por enquanto mostra quem está em chamada em cada canal; a lista completa de membros e os perfis vêm depois.
 */
export default function MembersPanel({ group, onClose }: MembersPanelProps) {
  // Quem está com o cartão de perfil aberto (clique no nome).
  const [openIdentity, setOpenIdentity] = useState<string | null>(null);
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const withPeople = group?.channels.filter((c) => c.participants.length > 0) ?? [];
  const total = withPeople.reduce((sum, c) => sum + c.participants.length, 0);

  return (
    <aside
      aria-label="Tripulação"
      className="absolute inset-x-2 top-24 z-30 max-h-[60vh] overflow-y-auto rounded-2xl bg-surface-700 p-4 panel md:inset-x-auto md:right-3 md:top-20 md:w-80"
    >
      <header className="mb-3 flex items-center gap-3">
        {group && <ConstellationGlyph seed={group.id} className="h-8 w-8 shrink-0 text-accent-hover" />}
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">Tripulação{group ? ` de ${group.name}` : ""}</h2>
          {group && <p className="text-xs text-gray-400">{group.memberCount === 1 ? "1 tripulante" : `${group.memberCount} tripulantes`}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar tripulação"
          className="rounded px-2 text-2xl leading-none text-gray-400 transition hover:text-white"
        >
          ×
        </button>
      </header>

      {!group ? (
        <p className="text-sm text-gray-400">Escolha uma constelação para ver a tripulação.</p>
      ) : total === 0 ? (
        <p className="text-sm text-gray-400">Ninguém em chamada agora. Entre num canal para chamar o pessoal.</p>
      ) : (
        <>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Em chamada agora · {total}</h3>
          <ul className="space-y-3">
            {withPeople.map((channel) => (
              <li key={channel.id}>
                <p className="mb-1 truncate text-xs text-gray-400"># {channel.name}</p>
                <ul className="space-y-1">
                  {channel.participants.map((p) => (
                    <li key={p.identity}>
                      <button
                        type="button"
                        aria-expanded={openIdentity === p.identity}
                        onClick={() => setOpenIdentity(openIdentity === p.identity ? null : p.identity)}
                        className="flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left text-sm outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <Avatar avatar={p.avatar} name={p.name} frame={p.frame} animateFrame className="h-7 w-7 text-xs" />
                        <span className="truncate">{p.name}</span>
                      </button>
                      {openIdentity === p.identity && (
                        <div className="mt-1">
                          <ProfileCard name={p.name} avatar={p.avatar} banner={p.banner} frame={p.frame} badge={p.badge} subtitle={`em # ${channel.name}`} />
                          {accountIdOf(p.identity) && <FriendAction userId={accountIdOf(p.identity)!} />}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}
