import SkeletonRows from "../Skeleton";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useFriends } from "../../hooks/useFriends";
import type { Channel, Friend, FriendPerson, Group, Presence } from "../../lib/api";
import Avatar from "../Avatar";
import Badge from "../Badge";
import ConfirmButton from "../groups/ConfirmButton";
import { UserPlusIcon } from "../icons";
import StatusDot, { STATUS_LABEL } from "./StatusDot";

interface FriendsPanelProps {
  /** Para achar o canal em que um amigo está em chamada (só os grupos que eu também participo). */
  groups: Group[] | null;
  onClose: () => void;
  /** Abre a conversa direta com um amigo. */
  onOpenDirect: (friend: Friend) => void;
  /** Abre uma conversa direta pela id (solicitações de mensagem e conversas com quem não é amigo). */
  onOpenChannel: (channelId: string) => void;
  /** Entra na chamada do canal onde o amigo está. */
  onJoinChannel: (channel: Channel) => void;
  /** Uma entrada em sala está em andamento. */
  busy: boolean;
}

type Tab = "friends" | "requests" | "blocked";

const buttonClass =
  "rounded-lg bg-surface-600 px-2.5 py-1 text-xs font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-wait disabled:opacity-60";
const primaryClass =
  "rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-white disabled:cursor-wait disabled:opacity-60";

function Count({ n }: { n: number }) {
  return n > 0 ? (
    <span className="ml-1 rounded-full bg-red-500 px-1.5 text-[10px] font-bold leading-4 text-white">{n > 99 ? "99+" : n}</span>
  ) : null;
}

function PersonRow({ person, children }: { person: FriendPerson; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2 rounded-lg px-1 py-1">
      <Avatar avatar={person.avatar} name={person.name} frame={person.frame} className="h-8 w-8 text-xs" />
      <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">
        <span className="truncate">{person.name}</span>
        <Badge badge={person.badge} compact />
      </span>
      <span className="flex shrink-0 items-center gap-1">{children}</span>
    </li>
  );
}

/** Texto do que o amigo está fazendo (o canal, se eu puder ver). */
function activityText(friend: Friend): string {
  if (friend.status !== "in-call") return STATUS_LABEL[friend.status];
  return friend.call?.kind === "channel" ? `Em chamada · # ${friend.call.channelName} (${friend.call.groupName})` : "Em chamada";
}

/**
 * Amigos, num painel flutuante (como a tripulação): quem está online ou em chamada, pedidos, bloqueados e a caixa para
 * adicionar alguém. Clicar num amigo abre a conversa direta.
 */
export default function FriendsPanel({ groups, onClose, onOpenDirect, onOpenChannel, onJoinChannel, busy }: FriendsPanelProps) {
  const friends = useFriends();
  const { overview } = friends;
  const [tab, setTab] = useState<Tab>("friends");
  const [username, setUsername] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  async function guarded(action: () => Promise<unknown>, fallback: string) {
    setActionError(null);
    try {
      await action();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : fallback);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const name = username.trim();
    if (!name || sending) return;
    setSending(true);
    setNotice(null);
    try {
      const state = await friends.request({ username: name });
      setNotice({ kind: "ok", text: state === "accepted" ? `Você e ${name} agora são amigos!` : `Pedido enviado para ${name}.` });
      setUsername("");
    } catch (err) {
      setNotice({ kind: "error", text: err instanceof Error ? err.message : "Não foi possível enviar o pedido." });
    } finally {
      setSending(false);
    }
  }

  function channelOf(friend: Friend): Channel | null {
    if (friend.call?.kind !== "channel") return null;
    const { groupId, channelId } = friend.call;
    return groups?.find((g) => g.id === groupId)?.channels.find((c) => c.id === channelId) ?? null;
  }

  const presence: Presence = overview?.presence ?? "online";
  const requestCount = (overview?.incoming.length ?? 0) + (overview?.messageRequests.length ?? 0);
  // Limite de amigos: ao chegar nele, pedir e aceitar ficam bloqueados (o servidor também confere).
  const friendCount = overview?.friends.length ?? 0;
  const friendLimit = overview?.friendLimit ?? 100;
  const friendsFull = friendCount >= friendLimit;
  const fullText = `Você chegou ao limite de ${friendLimit} amigos. Remova alguém para adicionar outra pessoa.`;

  return (
    <aside
      aria-label="Amigos"
      className="ui-pop absolute inset-x-2 top-24 z-30 flex max-h-[70vh] origin-top-right flex-col overflow-hidden rounded-2xl bg-surface-700 panel md:inset-x-auto md:right-3 md:top-3 md:w-96"
    >
      <header className="flex items-center gap-3 border-b border-surface-600/60 px-4 py-3">
        <h2 className="min-w-0 flex-1 truncate font-semibold">Amigos</h2>
        <div role="group" aria-label="Como você aparece para os amigos" className="flex rounded-lg bg-surface-800 p-0.5 text-xs">
          {(["online", "invisible"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={presence === value}
              onClick={() => void guarded(() => friends.setPresence(value), "Não foi possível trocar o status.")}
              className={`rounded-md px-2 py-1 outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
                presence === value ? "bg-surface-600 text-white" : "text-gray-400 hover:text-white"
              }`}
            >
              {value === "online" ? "Online" : "Invisível"}
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar amigos" className="rounded px-2 text-2xl leading-none text-gray-400 transition hover:text-white">
          ×
        </button>
      </header>

      <form onSubmit={(e) => void submit(e)} className="space-y-1.5 border-b border-surface-600/60 px-4 py-3">
        <label htmlFor="friend-username" className="sr-only">
          Nome de usuário do amigo
        </label>
        <div className="flex gap-2">
          <input
            id="friend-username"
            value={username}
            maxLength={24}
            autoComplete="off"
            placeholder="Adicionar por nome de usuário"
            onChange={(e) => {
              setUsername(e.target.value);
              if (notice) setNotice(null);
            }}
            className="min-w-0 flex-1 rounded-lg bg-surface-800 px-3 py-1.5 text-sm outline-none placeholder:text-gray-500 focus-visible:ring-2 focus-visible:ring-accent"
          />
          <button
            type="submit"
            disabled={sending || friendsFull || username.trim().length === 0}
            className="flex shrink-0 items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <UserPlusIcon className="h-4 w-4" />
            Pedir
          </button>
        </div>
        {friendsFull && (
          <p role="status" className="text-xs text-red-400">
            {fullText}
          </p>
        )}
        {notice && (
          <p role={notice.kind === "error" ? "alert" : "status"} className={`text-xs ${notice.kind === "error" ? "text-red-400" : "text-speaking"}`}>
            {notice.text}
          </p>
        )}
      </form>

      <div role="tablist" aria-label="Seções" className="flex gap-1 px-3 pt-2 text-sm">
        {(
          [
            ["friends", "Amigos"],
            ["requests", "Pedidos"],
            ["blocked", "Bloqueados"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`rounded-lg px-2.5 py-1 outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
              tab === id ? "bg-surface-600 text-white" : "text-gray-400 hover:text-white"
            }`}
          >
            {label}
            {id === "friends" && overview && (
              <span className={`ml-1 text-xs tabular-nums ${friendsFull ? "text-red-400" : "text-gray-500"}`}>
                {friendCount}/{friendLimit}
              </span>
            )}
            {id === "requests" && <Count n={requestCount} />}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 pt-2">
        {actionError && (
          <p role="alert" className="mb-2 rounded bg-red-500/10 px-2 py-1 text-xs text-red-400">
            {actionError}
          </p>
        )}

        {!overview ? (
          <div className="py-3">
            <SkeletonRows count={5} label="Carregando amigos..." />
          </div>
        ) : tab === "friends" ? (
          <>
          {overview.friends.length === 0 ? (
            <p className="py-4 text-center text-sm text-gray-400">
              Ainda sem amigos por aqui. Peça pelo nome de usuário acima, ou pelo cartão de alguém na tripulação.
            </p>
          ) : (
            <ul className="space-y-0.5">
              {overview.friends.map((friend) => {
                const channel = channelOf(friend);
                const here = friend.dm.lastBody !== null;
                return (
                  <li key={friend.id} className="rounded-lg hover:bg-surface-600/40">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenDirect(friend)}
                        aria-label={`Conversar com ${friend.name} (${STATUS_LABEL[friend.status]}${friend.dm.unread > 0 ? `, ${friend.dm.unread} não lidas` : ""})`}
                        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <span className="relative shrink-0">
                          <Avatar avatar={friend.avatar} name={friend.name} frame={friend.frame} className="h-9 w-9 text-sm" />
                          <StatusDot status={friend.status} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5 text-sm">
                            <span className="truncate font-medium">{friend.name}</span>
                            <Badge badge={friend.badge} compact />
                          </span>
                          <span className={`block truncate text-xs ${friend.status === "offline" ? "text-gray-500" : "text-gray-300"}`}>{activityText(friend)}</span>
                          {here && (
                            <span className="block truncate text-xs text-gray-400">
                              {friend.dm.lastAuthorId === friend.id ? "" : "Você: "}
                              {friend.dm.lastBody}
                            </span>
                          )}
                        </span>
                        {friend.dm.unread > 0 && (
                          <span aria-hidden="true" className="flex h-5 min-w-[1.25rem] shrink-0 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold leading-none text-white">
                            {friend.dm.unread > 99 ? "99+" : friend.dm.unread}
                          </span>
                        )}
                      </button>
                      {channel && (
                        <button type="button" disabled={busy} onClick={() => onJoinChannel(channel)} className={primaryClass} title={`Entrar em # ${channel.name}`}>
                          Entrar
                        </button>
                      )}
                      <button
                        type="button"
                        aria-expanded={menuFor === friend.id}
                        aria-label={`Mais opções de ${friend.name}`}
                        onClick={() => setMenuFor(menuFor === friend.id ? null : friend.id)}
                        className="rounded px-1.5 text-lg leading-none text-gray-400 outline-none transition hover:text-white focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        ⋯
                      </button>
                    </div>
                    {menuFor === friend.id && (
                      <div className="flex justify-end gap-1 px-2 pb-1.5">
                        <ConfirmButton label="Remover amigo" confirmLabel="Remover mesmo?" onConfirm={() => void guarded(() => friends.remove(friend.id), "Não foi possível remover.")} />
                        <ConfirmButton label="Bloquear" confirmLabel="Bloquear mesmo?" onConfirm={() => void guarded(() => friends.block(friend.id), "Não foi possível bloquear.")} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {overview.conversations.length > 0 && (
            <section aria-label="Conversas com quem não é amigo" className="mt-3">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-400">Outras conversas · {overview.conversations.length}</h3>
              <ul className="space-y-0.5">
                {overview.conversations.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => onOpenChannel(c.channelId)}
                      aria-label={`Conversar com ${c.name}${c.state === "sent" ? " (solicitação enviada)" : ""}${c.unread > 0 ? `, ${c.unread} não lidas` : ""}`}
                      className="flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left outline-none hover:bg-surface-600/40 focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <Avatar avatar={c.avatar} name={c.name} frame={c.frame} className="h-9 w-9 text-sm" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm">
                          <span className="truncate font-medium">{c.name}</span>
                          <Badge badge={c.badge} compact />
                        </span>
                        <span className="block truncate text-xs text-gray-400">
                          {c.state === "sent" ? "Solicitação enviada · " : ""}
                          {c.lastBody ? `${c.lastAuthorId === c.id ? "" : "Você: "}${c.lastBody}` : "Sem mensagens"}
                        </span>
                      </span>
                      {c.unread > 0 && (
                        <span aria-hidden="true" className="flex h-5 min-w-[1.25rem] shrink-0 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold leading-none text-white">
                          {c.unread > 99 ? "99+" : c.unread}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          </>
        ) : tab === "requests" ? (
          <div className="space-y-3">
            <section aria-label="Solicitações de mensagem">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-400">Solicitações de mensagem · {overview.messageRequests.length}</h3>
              {overview.messageRequests.length === 0 ? (
                <p className="text-sm text-gray-400">Ninguém que não é seu amigo escreveu para você.</p>
              ) : (
                <ul>
                  {overview.messageRequests.map((r) => (
                    <li key={r.id} className="rounded-lg px-1 py-1">
                      <div className="flex items-center gap-2">
                        <Avatar avatar={r.avatar} name={r.name} frame={r.frame} className="h-8 w-8 text-xs" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5 text-sm">
                            <span className="truncate">{r.name}</span>
                            <Badge badge={r.badge} compact />
                            {r.unread > 0 && <Count n={r.unread} />}
                          </span>
                          <span className="block truncate text-xs text-gray-400">{r.lastBody || "Quer te mandar mensagem"}</span>
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap justify-end gap-1">
                        <button type="button" className={buttonClass} onClick={() => onOpenChannel(r.channelId)}>
                          Ver
                        </button>
                        <button type="button" className={primaryClass} onClick={() => void guarded(() => friends.answerMessageRequest(r.id, true), "Não foi possível aceitar.")}>
                          Aceitar
                        </button>
                        <button type="button" className={buttonClass} onClick={() => void guarded(() => friends.answerMessageRequest(r.id, false), "Não foi possível recusar.")}>
                          Recusar
                        </button>
                        <ConfirmButton label="Bloquear" confirmLabel="Bloquear?" onConfirm={() => void guarded(() => friends.block(r.id), "Não foi possível bloquear.")} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section aria-label="Pedidos recebidos">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-400">Recebidos · {overview.incoming.length}</h3>
              {overview.incoming.length === 0 ? (
                <p className="text-sm text-gray-400">Nenhum pedido esperando.</p>
              ) : (
                <ul>
                  {overview.incoming.map((p) => (
                    <PersonRow key={p.id} person={p}>
                      <button
                        type="button"
                        disabled={friendsFull}
                        title={friendsFull ? fullText : undefined}
                        className={`${primaryClass} disabled:cursor-not-allowed disabled:opacity-50`}
                        onClick={() => void guarded(() => friends.accept(p.id), "Não foi possível aceitar.")}
                      >
                        Aceitar
                      </button>
                      <button type="button" className={buttonClass} onClick={() => void guarded(() => friends.remove(p.id), "Não foi possível recusar.")}>
                        Recusar
                      </button>
                      <ConfirmButton label="Bloquear" confirmLabel="Bloquear?" onConfirm={() => void guarded(() => friends.block(p.id), "Não foi possível bloquear.")} />
                    </PersonRow>
                  ))}
                </ul>
              )}
            </section>
            <section aria-label="Pedidos enviados">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-400">Enviados · {overview.outgoing.length}</h3>
              {overview.outgoing.length === 0 ? (
                <p className="text-sm text-gray-400">Você não tem pedidos pendentes.</p>
              ) : (
                <ul>
                  {overview.outgoing.map((p) => (
                    <PersonRow key={p.id} person={p}>
                      <span className="text-xs text-gray-400">Aguardando</span>
                      <button type="button" className={buttonClass} onClick={() => void guarded(() => friends.remove(p.id), "Não foi possível cancelar.")}>
                        Cancelar
                      </button>
                    </PersonRow>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : overview.blocked.length === 0 ? (
          <p className="py-4 text-center text-sm text-gray-400">Você não bloqueou ninguém. Quem você bloqueia não consegue pedir amizade nem mandar mensagem, e não é avisado.</p>
        ) : (
          <ul>
            {overview.blocked.map((p) => (
              <PersonRow key={p.id} person={p}>
                <button type="button" className={buttonClass} onClick={() => void guarded(() => friends.unblock(p.id), "Não foi possível desbloquear.")}>
                  Desbloquear
                </button>
              </PersonRow>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
