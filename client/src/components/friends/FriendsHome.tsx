import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useFriends } from "../../hooks/useFriends";
import type { Channel, Friend, FriendPerson, Group, MessageRequest, Presence } from "../../lib/api";
import type { HomeView } from "../../lib/friends/home";
import Avatar from "../Avatar";
import Badge from "../Badge";
import CallButton from "../call/CallButton";
import ConfirmButton from "../groups/ConfirmButton";
import { ChatIcon, SearchIcon, UserPlusIcon, UsersIcon } from "../icons";
import SkeletonRows from "../Skeleton";
import DmList from "./DmList";
import StatusDot, { STATUS_LABEL } from "./StatusDot";

interface FriendsHomeProps {
  view: HomeView;
  onView: (view: HomeView) => void;
  /** Para achar o canal em que um amigo está em chamada (só os grupos de que eu também participo). */
  groups: Group[] | null;
  /** Uma entrada em sala está em andamento. */
  busy: boolean;
  onOpenDirect: (channelId: string) => void;
  onJoinChannel: (channel: Channel) => void;
}

type FriendsTab = "online" | "all" | "pending" | "blocked" | "add";

const ghostButton =
  "rounded-lg bg-surface-600 px-3 py-1.5 text-xs font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-wait disabled:opacity-60";
const primaryButton =
  "rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink disabled:cursor-not-allowed disabled:opacity-50";
const roundButton =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-800 text-gray-300 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent";

function Count({ n }: { n: number }) {
  return n > 0 ? (
    <span aria-hidden="true" className="ml-1.5 rounded-full bg-red-500 px-1.5 text-[10px] font-bold leading-4 text-white">
      {n > 99 ? "99+" : n}
    </span>
  ) : null;
}

/** O que o amigo está fazendo (o canal, se eu puder ver). */
function activityText(friend: Friend): string {
  if (friend.status !== "in-call") return STATUS_LABEL[friend.status];
  return friend.call?.kind === "channel" ? `Em chamada · # ${friend.call.channelName} (${friend.call.groupName})` : "Em chamada";
}

function SectionLabel({ children }: { children: ReactNode }) {
  return <h3 className="mb-1 mt-3 border-b border-surface-600/50 pb-2 text-xs font-semibold text-gray-400 first:mt-0">{children}</h3>;
}

function PersonLine({ person, children }: { person: FriendPerson; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-surface-700/60">
      <Avatar avatar={person.avatar} name={person.name} frame={person.frame} className="h-9 w-9 text-sm" />
      <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-semibold">
        <span className="truncate">{person.name}</span>
        <Badge badge={person.badge} compact />
      </span>
      <span className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">{children}</span>
    </li>
  );
}

/**
 * A tela inicial de Amigos, como a página inicial do Discord: no alto as abas Disponível, Todos, Pendente e Bloqueados
 * mais o botão "Adicionar amigo"; no meio a lista (avatar com status, o que a pessoa está fazendo, balão para conversar e
 * o menu ⋯); à direita "Ativo agora" (quem está em chamada). "Solicitações de mensagens" é a outra página, com Ignorar e
 * Aceitar DM. No celular, uma faixa no alto troca entre Amigos, Mensagens e Solicitações (no computador a lista de
 * mensagens diretas fica na barra lateral).
 */
export default function FriendsHome({ view, onView, groups, busy, onOpenDirect, onJoinChannel }: FriendsHomeProps) {
  const friends = useFriends();
  const { overview } = friends;
  const [tab, setTab] = useState<FriendsTab>("online");
  const [query, setQuery] = useState("");
  const [username, setUsername] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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
  const incoming = overview?.incoming ?? [];
  const outgoing = overview?.outgoing ?? [];
  const requests = overview?.messageRequests ?? [];
  const friendCount = overview?.friends.length ?? 0;
  const friendLimit = overview?.friendLimit ?? 100;
  const friendsFull = friendCount >= friendLimit;
  const fullText = `Você chegou ao limite de ${friendLimit} amigos. Remova alguém para adicionar outra pessoa.`;

  const needle = query.trim().toLocaleLowerCase("pt-BR");
  const shown = useMemo(() => {
    const list = (overview?.friends ?? []).filter((f) => (tab === "online" ? f.status !== "offline" : true));
    const filtered = needle ? list.filter((f) => f.name.toLocaleLowerCase("pt-BR").includes(needle)) : list;
    return [...filtered].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [overview, tab, needle]);
  const onlineCount = (overview?.friends ?? []).filter((f) => f.status !== "offline").length;
  const activeNow = (overview?.friends ?? []).filter((f) => f.status === "in-call");

  const tabs: { id: FriendsTab; label: string; badge?: number }[] = [
    { id: "online", label: "Disponível" },
    { id: "all", label: "Todos" },
    { id: "pending", label: "Pendente", badge: incoming.length },
    { id: "blocked", label: "Bloqueados" },
  ];

  const tabClass = (active: boolean) =>
    `flex items-center rounded-lg px-3 py-1.5 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
      active ? "bg-surface-600 font-semibold text-ink" : "text-gray-300 hover:bg-surface-700/70 hover:text-ink"
    }`;

  const header = (
    <header className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-2 border-b border-surface-600/50 px-4 py-2.5">
      {view === "requests" ? (
        <>
          <span className="flex items-center gap-2 text-sm font-semibold">
            <ChatIcon className="h-5 w-5 text-gray-300" />
            Solicitações de mensagens
          </span>
          <span aria-hidden="true" className="text-gray-500">
            ·
          </span>
          <span className="rounded-lg bg-surface-600 px-3 py-1.5 text-sm font-semibold">Pedidos{requests.length > 0 ? ` (${requests.length})` : ""}</span>
        </>
      ) : (
        <>
          <span className="flex items-center gap-2 text-sm font-semibold">
            <UsersIcon className="h-5 w-5 text-gray-300" />
            Amigos
          </span>
          <span aria-hidden="true" className="hidden text-gray-500 sm:inline">
            ·
          </span>
          <div role="tablist" aria-label="Seções de amigos" className="flex flex-wrap items-center gap-1">
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={tabClass(tab === t.id)}>
                {t.label}
                {t.badge ? <Count n={t.badge} /> : null}
              </button>
            ))}
            <button
              type="button"
              role="tab"
              aria-selected={tab === "add"}
              onClick={() => setTab("add")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-ink ${
                tab === "add" ? "bg-accent/20 text-accent" : "bg-accent text-surface-900 hover:bg-accent-hover"
              }`}
            >
              <UserPlusIcon className="h-4 w-4" />
              Adicionar amigo
            </button>
          </div>
          <div role="group" aria-label="Como você aparece para os amigos" className="ml-auto flex rounded-lg bg-surface-900/60 p-0.5 text-xs">
            {(["online", "invisible"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={presence === value}
                onClick={() => void guarded(() => friends.setPresence(value), "Não foi possível trocar o status.")}
                className={`rounded-md px-2 py-1 outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
                  presence === value ? "bg-surface-600 text-ink" : "text-gray-400 hover:text-ink"
                }`}
              >
                {value === "online" ? "Online" : "Invisível"}
              </button>
            ))}
          </div>
        </>
      )}
    </header>
  );

  // No celular a lateral não existe: esta faixa troca de página.
  const mobileSwitch = (
    <div role="tablist" aria-label="Páginas" className="flex shrink-0 gap-1 border-b border-surface-600/50 px-3 py-2 md:hidden">
      {(
        [
          ["friends", "Amigos", incoming.length],
          ["dms", "Mensagens", 0],
          ["requests", "Solicitações", requests.length],
        ] as const
      ).map(([id, label, n]) => (
        <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => onView(id)} className={tabClass(view === id)}>
          {label}
          <Count n={n} />
        </button>
      ))}
    </div>
  );

  function friendRow(friend: Friend) {
    const channel = channelOf(friend);
    return (
      <li key={friend.id} className="rounded-lg hover:bg-surface-700/60">
        <div className="flex items-center gap-3 px-2 py-2">
          <button
            type="button"
            onClick={() => onOpenDirect(friend.dm.channelId)}
            aria-label={`Conversar com ${friend.name} (${STATUS_LABEL[friend.status]}${friend.dm.unread > 0 ? `, ${friend.dm.unread} não lidas` : ""})`}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className="relative shrink-0">
              <Avatar avatar={friend.avatar} name={friend.name} frame={friend.frame} className="h-10 w-10 text-sm" />
              <StatusDot status={friend.status} className="!border-surface-800" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                <span className="truncate">{friend.name}</span>
                <Badge badge={friend.badge} compact />
              </span>
              <span className={`block truncate text-xs ${friend.status === "offline" ? "text-gray-500" : "text-gray-300"}`}>{activityText(friend)}</span>
            </span>
            {friend.dm.unread > 0 && (
              <span aria-hidden="true" className="flex h-5 min-w-[1.25rem] shrink-0 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold leading-none text-white">
                {friend.dm.unread > 99 ? "99+" : friend.dm.unread}
              </span>
            )}
          </button>
          {channel && (
            <button type="button" disabled={busy} onClick={() => onJoinChannel(channel)} className={primaryButton} title={`Entrar em # ${channel.name}`}>
              Entrar
            </button>
          )}
          <CallButton
            friendId={friend.id}
            friendName={friend.name}
            offline={friend.status === "offline"}
            onError={(message) => setNotice({ kind: "error", text: message })}
            className={roundButton}
          />
          <button type="button" onClick={() => onOpenDirect(friend.dm.channelId)} aria-label={`Mensagem para ${friend.name}`} title="Mensagem" className={roundButton}>
            <ChatIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-expanded={menuFor === friend.id}
            aria-label={`Mais opções de ${friend.name}`}
            title="Mais"
            onClick={() => setMenuFor(menuFor === friend.id ? null : friend.id)}
            className={`${roundButton} text-lg leading-none`}
          >
            ⋮
          </button>
        </div>
        {menuFor === friend.id && (
          <div className="flex justify-end gap-1.5 px-3 pb-2">
            <ConfirmButton label="Remover amigo" confirmLabel="Remover mesmo?" onConfirm={() => void guarded(() => friends.remove(friend.id), "Não foi possível remover.")} />
            <ConfirmButton label="Bloquear" confirmLabel="Bloquear mesmo?" onConfirm={() => void guarded(() => friends.block(friend.id), "Não foi possível bloquear.")} />
          </div>
        )}
      </li>
    );
  }

  const friendsBody = !overview ? (
    <div className="py-3">
      <SkeletonRows count={5} label="Carregando amigos..." />
    </div>
  ) : tab === "add" ? (
    <form onSubmit={(e) => void submit(e)} className="max-w-xl space-y-3 py-2">
      <div>
        <h2 className="text-base font-semibold">Adicionar amigo</h2>
        <p className="mt-1 text-sm text-gray-400">Você pode adicionar amigos pelo nome de usuário deles (o mesmo do login). Quem está numa constelação com você também pode ser chamado pelo cartão na lista de membros.</p>
      </div>
      <div className="flex items-center gap-2 rounded-xl bg-surface-900/70 p-1.5 pl-3 focus-within:ring-2 focus-within:ring-accent">
        <label htmlFor="friend-username" className="sr-only">
          Nome de usuário do amigo
        </label>
        <input
          id="friend-username"
          value={username}
          maxLength={24}
          autoComplete="off"
          placeholder="Você pode adicionar amigos pelo nome de usuário"
          onChange={(e) => {
            setUsername(e.target.value);
            if (notice) setNotice(null);
          }}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-gray-500"
        />
        <button type="submit" disabled={sending || friendsFull || username.trim().length === 0} className={`${primaryButton} !py-2`}>
          Enviar pedido de amizade
        </button>
      </div>
      {friendsFull && (
        <p role="status" className="text-xs text-red-400">
          {fullText}
        </p>
      )}
      {notice && (
        <p role={notice.kind === "error" ? "alert" : "status"} className={`text-sm ${notice.kind === "error" ? "text-red-400" : "text-speaking"}`}>
          {notice.text}
        </p>
      )}
      <p className="text-xs tabular-nums text-gray-500">
        {friendCount} de {friendLimit} amigos
      </p>
    </form>
  ) : tab === "pending" ? (
    <div>
      <SectionLabel>Recebidos — {incoming.length}</SectionLabel>
      {incoming.length === 0 ? (
        <p className="py-3 text-sm text-gray-400">Nenhum pedido esperando.</p>
      ) : (
        <ul>
          {incoming.map((p) => (
            <PersonLine key={p.id} person={p}>
              <button
                type="button"
                disabled={friendsFull}
                title={friendsFull ? fullText : undefined}
                className={primaryButton}
                onClick={() => void guarded(() => friends.accept(p.id), "Não foi possível aceitar.")}
              >
                Aceitar
              </button>
              <button type="button" className={ghostButton} onClick={() => void guarded(() => friends.remove(p.id), "Não foi possível recusar.")}>
                Recusar
              </button>
              <ConfirmButton label="Bloquear" confirmLabel="Bloquear?" onConfirm={() => void guarded(() => friends.block(p.id), "Não foi possível bloquear.")} />
            </PersonLine>
          ))}
        </ul>
      )}
      <SectionLabel>Enviados — {outgoing.length}</SectionLabel>
      {outgoing.length === 0 ? (
        <p className="py-3 text-sm text-gray-400">Você não tem pedidos pendentes.</p>
      ) : (
        <ul>
          {outgoing.map((p) => (
            <PersonLine key={p.id} person={p}>
              <span className="text-xs text-gray-400">Aguardando</span>
              <button type="button" className={ghostButton} onClick={() => void guarded(() => friends.remove(p.id), "Não foi possível cancelar.")}>
                Cancelar
              </button>
            </PersonLine>
          ))}
        </ul>
      )}
    </div>
  ) : tab === "blocked" ? (
    overview.blocked.length === 0 ? (
      <p className="py-6 text-center text-sm text-gray-400">Você não bloqueou ninguém. Quem você bloqueia não consegue pedir amizade nem mandar mensagem, e não é avisado.</p>
    ) : (
      <div>
        <SectionLabel>Bloqueados — {overview.blocked.length}</SectionLabel>
        <ul>
          {overview.blocked.map((p) => (
            <PersonLine key={p.id} person={p}>
              <button type="button" className={ghostButton} onClick={() => void guarded(() => friends.unblock(p.id), "Não foi possível desbloquear.")}>
                Desbloquear
              </button>
            </PersonLine>
          ))}
        </ul>
      </div>
    )
  ) : (
    <div>
      <label className="relative block pb-1 pt-1">
        <span className="sr-only">Buscar amigos</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar"
          className="w-full rounded-lg bg-surface-900/70 py-2 pl-9 pr-3 text-sm outline-none placeholder:text-gray-500 focus-visible:ring-2 focus-visible:ring-accent"
        />
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
      </label>
      <SectionLabel>{tab === "online" ? `Online — ${shown.length}` : `Todos os amigos — ${shown.length}`}</SectionLabel>
      {shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-gray-400">
          {needle
            ? "Nenhum amigo com esse nome."
            : tab === "online"
              ? friendCount === 0
                ? "Ainda sem amigos por aqui. Toque em Adicionar amigo e peça pelo nome de usuário."
                : "Ninguém online agora. Em Todos você vê todos os seus amigos."
              : "Ainda sem amigos por aqui. Toque em Adicionar amigo e peça pelo nome de usuário."}
        </p>
      ) : (
        <ul>{shown.map(friendRow)}</ul>
      )}
      {tab === "online" && !needle && friendCount > 0 && <p className="mt-3 text-xs text-gray-500">{onlineCount} de {friendCount} amigos disponíveis.</p>}
    </div>
  );

  const requestsBody = !overview ? (
    <div className="py-3">
      <SkeletonRows count={4} label="Carregando solicitações..." />
    </div>
  ) : requests.length === 0 ? (
    <div className="py-10 text-center">
      <ChatIcon className="mx-auto h-10 w-10 text-gray-500" />
      <p className="mt-3 text-sm font-semibold">Nenhuma solicitação por enquanto</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-gray-400">Quando alguém que não é seu amigo (mas está numa constelação com você) mandar uma mensagem, o pedido aparece aqui para você aceitar ou ignorar.</p>
    </div>
  ) : (
    <div>
      <SectionLabel>Pedidos pendentes — {requests.length}</SectionLabel>
      <ul>
        {requests.map((r: MessageRequest) => (
          <li key={r.id} className="rounded-lg px-2 py-2 hover:bg-surface-700/60">
            <div className="flex flex-wrap items-center gap-3">
              <Avatar avatar={r.avatar} name={r.name} frame={r.frame} className="h-10 w-10 text-sm" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  <span className="truncate">{r.name}</span>
                  <Badge badge={r.badge} compact />
                  {r.unread > 0 && <Count n={r.unread} />}
                </span>
                <span className="block truncate text-xs text-gray-400">{r.lastBody || "Quer te mandar mensagem"}</span>
              </span>
              <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                <button type="button" className={ghostButton} onClick={() => onOpenDirect(r.channelId)}>
                  Ver
                </button>
                <button type="button" className={ghostButton} onClick={() => void guarded(() => friends.answerMessageRequest(r.id, false), "Não foi possível ignorar.")}>
                  Ignorar
                </button>
                <button type="button" className={primaryButton} onClick={() => void guarded(() => friends.answerMessageRequest(r.id, true), "Não foi possível aceitar.")}>
                  Aceitar DM
                </button>
                <ConfirmButton label="Bloquear" confirmLabel="Bloquear?" onConfirm={() => void guarded(() => friends.block(r.id), "Não foi possível bloquear.")} />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <main aria-label={view === "requests" ? "Solicitações de mensagens" : "Amigos"} className="ui-fade flex min-h-0 flex-1 overflow-hidden rounded-2xl bg-surface-800/50 panel">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {mobileSwitch}
        {view === "dms" ? null : header}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-3">
          {actionError && (
            <p role="alert" className="mb-2 rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {actionError}
            </p>
          )}
          {view === "dms" ? (
            <div className="md:hidden">
              <h2 className="mb-2 text-xs font-semibold text-gray-400">Mensagens diretas</h2>
              <DmList overview={overview} openChannelId={null} onOpen={onOpenDirect} detailed />
            </div>
          ) : view === "requests" ? (
            requestsBody
          ) : (
            friendsBody
          )}
        </div>
      </div>

      {/* Ativo agora: quem está em chamada (só em telas largas, na página de Amigos) */}
      {view === "friends" && (
        <aside aria-label="Ativo agora" className="hidden w-72 shrink-0 flex-col border-l border-surface-600/50 p-4 xl:flex">
          <h2 className="text-base font-semibold">Ativo agora</h2>
          {activeNow.length === 0 ? (
            <div className="mt-4 text-center">
              <p className="text-sm font-semibold">Por enquanto, está quieto...</p>
              <p className="mt-1 text-xs text-gray-400">Quando um amigo entrar numa chamada, mostramos aqui e dá para entrar junto.</p>
            </div>
          ) : (
            <ul className="mt-3 space-y-2">
              {activeNow.map((f) => {
                const channel = channelOf(f);
                return (
                  <li key={f.id} className="rounded-xl bg-surface-700/70 p-3">
                    <div className="flex items-center gap-2.5">
                      <span className="relative shrink-0">
                        <Avatar avatar={f.avatar} name={f.name} frame={f.frame} className="h-9 w-9 text-sm" />
                        <StatusDot status={f.status} className="!border-surface-700" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{f.name}</span>
                        <span className="block truncate text-xs text-gray-300">{activityText(f)}</span>
                      </span>
                    </div>
                    {channel && (
                      <button type="button" disabled={busy} onClick={() => onJoinChannel(channel)} className={`${primaryButton} mt-2 w-full`}>
                        Entrar em # {channel.name}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      )}
    </main>
  );
}
