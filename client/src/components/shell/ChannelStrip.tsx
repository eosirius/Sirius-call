import Presence from "../Presence";
import { Fragment, useEffect, useRef, useState, type MouseEvent } from "react";
import { useChat, useUnread } from "../../hooks/useChat";
import { createChannel, type Channel, type Group, type Participant } from "../../lib/api";
import { categorySections, isTextOnly, textRowTitle } from "../../lib/channels";
import { can } from "../../lib/roles";
import ChannelGlyph from "./ChannelGlyph";
import { useChannelMenu } from "./ChannelContextMenu";
import Avatar from "../Avatar";
import InlineCreateForm from "../groups/InlineCreateForm";
import { BoltIcon, ChatIcon, PlusIcon, SpeakerIcon, StageIcon, ThreadIcon } from "../icons";

interface ChannelStripProps {
  /** Constelação vista agora (null quando a pessoa ainda não tem nenhuma). */
  group: Group | null;
  /** Sala (LiveKit) da chamada em que estou, para destacar o canal. Ausente no lobby. */
  currentRoom?: string;
  /** Sala rápida em que estou (não pertence a nenhuma constelação). Só dentro da chamada. */
  quickRoom?: { name: string; participants: Participant[] };
  /** Desativa a entrada nos canais enquanto uma entrada está em andamento. */
  disabled: boolean;
  onJoinChannel: (channel: Channel) => void;
  /** Consulta a lista de grupos de novo (depois de criar um canal). */
  onChanged: () => Promise<void>;
  className?: string;
}

const MAX_FACES = 3;

/** Rostinhos sobrepostos de quem está no canal, com "+N" quando passa de três. */
export function Faces({ participants }: { participants: Participant[] }) {
  if (participants.length === 0) return null;
  const extra = participants.length - MAX_FACES;
  return (
    <span className="flex shrink-0 items-center">
      <span className="flex -space-x-1.5">
        {participants.slice(0, MAX_FACES).map((p) => (
          <Avatar key={p.identity} avatar={p.avatar} name={p.name} className="h-5 w-5 text-[10px] ring-2 ring-surface-800" />
        ))}
      </span>
      {extra > 0 && <span className="ml-1 text-xs opacity-80">+{extra}</span>}
    </span>
  );
}

/** Botão pequeno ao lado do canal: abre o chat de texto dele (com o número de mensagens novas). */
function ChatButton({ channelId, name, threads, onMenu }: { channelId: string; name: string; threads: number; onMenu: (e: MouseEvent<HTMLElement>) => void }) {
  const { openChannelId, openChat, closeChat } = useChat();
  const unread = useUnread(channelId);
  const open = openChannelId === channelId;
  return (
    <button
      type="button"
      onClick={() => (open ? closeChat() : openChat(channelId))}
      onContextMenu={onMenu}
      aria-haspopup="menu"
      aria-pressed={open}
      aria-label={`Chat de ${name}${unread > 0 ? ` (${unread} ${unread === 1 ? "nova" : "novas"})` : ""}${threads > 0 ? `, ${threads === 1 ? "1 tópico ativo" : `${threads} tópicos ativos`}` : ""}`}
      title={threads > 0 ? `Chat de ${name} · ${threads} ${threads === 1 ? "tópico ativo" : "tópicos ativos"}` : `Chat de ${name}`}
      className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full outline-none transition focus-visible:ring-2 focus-visible:ring-ink ${
        open ? "bg-accent text-surface-900" : "bg-surface-700/80 text-gray-300 hover:bg-surface-600 hover:text-ink"
      }`}
    >
      <ChatIcon className="h-4 w-4" />
      {threads > 0 && (
        <span aria-hidden="true" className="absolute -bottom-1 -right-1 flex items-center gap-px rounded-full bg-surface-900 px-1 py-0.5 text-[10px] font-bold leading-none text-accent">
          <ThreadIcon className="h-2.5 w-2.5" />
          {threads > 9 ? "9+" : threads}
        </span>
      )}
      {unread > 0 && (
        <span
          aria-hidden="true"
          className="absolute -right-1 -top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white"
        >
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </button>
  );
}

/** Canal só de texto na faixa do celular: não tem chamada, então a pílula abre o chat (cadeado = privado, elo = vinculado a uma voz). */
function TextPill({ group, channel, onMenu }: { group: Group; channel: Channel; onMenu: (e: MouseEvent<HTMLElement>) => void }) {
  const { openChannelId, openChat, closeChat } = useChat();
  const unread = useUnread(channel.id);
  const open = openChannelId === channel.id;
  return (
    <button
      type="button"
      onClick={() => (open ? closeChat() : openChat(channel.id))}
      onContextMenu={onMenu}
      aria-haspopup="menu"
      aria-pressed={open}
      aria-label={`Chat de ${channel.name}${channel.private ? " (canal privado)" : ""}${unread > 0 ? ` (${unread} ${unread === 1 ? "nova" : "novas"})` : ""}`}
      title={textRowTitle(group, channel)}
      className={`${pillBase} ${open ? pillCurrent : pillIdle}`}
    >
      <ChannelGlyph channel={channel} chat />
      <span className="max-w-[10rem] truncate font-medium">{channel.name}</span>
      {unread > 0 && (
        <span aria-hidden="true" className="flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </button>
  );
}

/** A dica da pílula: quem está no canal; num palco, o tópico vem na frente. */
function stripTitle(channel: Channel): string | undefined {
  const who = channel.participants.length > 0 ? channel.participants.map((p) => p.name).join(", ") : null;
  if (channel.type !== "stage") return who ?? undefined;
  return [channel.stage?.topic ?? "Canal de palco", who ? `No canal: ${who}` : null].filter((x): x is string => !!x).join("\n");
}

const pillBase =
  "flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ink";
const pillIdle = "bg-surface-700/80 text-gray-200 hover:bg-surface-600 aria-disabled:cursor-wait aria-disabled:opacity-60";
const pillCurrent = "bg-star-gradient pill-glow font-semibold text-white";

/**
 * A faixa de canais de voz, no alto: uma pílula por canal, com quem está dentro.
 * Rola para o lado quando há muitos canais. Só o dono da constelação vê o "+" para criar canal.
 */
export default function ChannelStrip({ group, currentRoom, quickRoom, disabled, onJoinChannel, onChanged, className = "" }: ChannelStripProps) {
  const [creating, setCreating] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const channelMenu = useChannelMenu(group, onChanged);

  // Na barra estreita do celular nem todos os canais cabem: o canal em que estou (ou o que acabou de entrar) rola para a vista.
  useEffect(() => {
    const current = listRef.current?.querySelector('[aria-current="true"]');
    if (current instanceof HTMLElement) current.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [currentRoom, group?.id]);

  // Sem constelação não há canais: a tela inicial já explica o que fazer, então a faixa some em vez de repetir o aviso.
  if (!group && !quickRoom) return null;

  return (
    <nav aria-label="Canais de voz" className={`flex min-w-0 items-center gap-2 ${className}`}>
      <ul ref={listRef} className="rail-scroll flex min-w-0 items-center gap-2 overflow-x-auto py-1">
        {quickRoom && (
          <li className="shrink-0">
            <span
              aria-current="true"
              title={quickRoom.participants.map((p) => p.name).join(", ")}
              className={`${pillBase} ${pillCurrent}`}
            >
              <BoltIcon className="h-4 w-4" />
              <span className="max-w-[10rem] truncate">{quickRoom.name}</span>
              <Faces participants={quickRoom.participants} />
            </span>
          </li>
        )}

        {group && categorySections(group, group.channels, false).map((section) => (
          <Fragment key={section.category?.id ?? "soltos"}>
            {section.category && (
              // No celular a categoria é só um rótulo na faixa (sem recolher): separa os grupos de canais.
              <li role="presentation" className="shrink-0 pl-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400" title={`Categoria ${section.category.name}`}>
                <span className="inline-block max-w-[7rem] truncate align-bottom">{section.category.name}</span>
              </li>
            )}
            {section.channels.map((channel) => {
          if (isTextOnly(channel)) {
            return (
              <li key={channel.id} className="shrink-0">
                <TextPill group={group} channel={channel} onMenu={(e) => channelMenu.open(e, channel)} />
              </li>
            );
          }
          const current = currentRoom !== undefined && channel.room === currentRoom;
          return (
            <li key={channel.id} className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                aria-disabled={disabled || current ? true : undefined}
                onClick={() => {
                  if (!disabled && !current) onJoinChannel(channel);
                }}
                onContextMenu={(e) => channelMenu.open(e, channel)}
                aria-haspopup="menu"
                aria-current={current ? "true" : undefined}
                aria-label={current ? `Você está em ${channel.name}` : `Entrar no canal ${channel.name}`}
                title={stripTitle(channel)}
                className={`${pillBase} ${current ? pillCurrent : pillIdle} aria-disabled:cursor-default`}
              >
                {channel.type === "stage" ? <StageIcon className="h-4 w-4 shrink-0" /> : <SpeakerIcon className="h-4 w-4 shrink-0 opacity-80" />}
                <span className="max-w-[10rem] truncate font-medium">{channel.name}</span>
                {channel.type === "stage" && (channel.stage?.topic || channel.stage?.closed) && (
                  <span className="max-w-[8rem] truncate text-xs font-normal opacity-80">{channel.stage?.closed ? "fechado" : channel.stage?.topic}</span>
                )}
                <Faces participants={channel.participants} />
              </button>
              <ChatButton channelId={channel.id} name={channel.name} threads={channel.activeThreads ?? 0} onMenu={(e) => channelMenu.open(e, channel)} />
            </li>
          );
            })}
          </Fragment>
        ))}
      </ul>

      {group && can(group, "channels.create") && (
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setCreating((open) => !open)}
            aria-label="Criar canal de voz"
            aria-expanded={creating}
            title="Criar canal de voz"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-surface-600 text-gray-300 outline-none transition hover:border-accent hover:text-accent-hover focus-visible:ring-2 focus-visible:ring-ink"
          >
            <PlusIcon className="h-4 w-4" />
          </button>

          <Presence show={creating}>
            <>
              <div className="fixed inset-0 z-30" onClick={() => setCreating(false)} aria-hidden="true" />
              <div className="ui-pop absolute right-0 top-full z-40 mt-2 w-64 origin-top-right rounded-2xl bg-surface-700 p-3 panel">
                <InlineCreateForm
                  autoFocus
                  label="Nome do novo canal"
                  placeholder="Novo canal"
                  buttonLabel="Criar"
                  onCreate={async (name) => {
                    await createChannel(group.id, name);
                    await onChanged();
                    setCreating(false);
                  }}
                />
              </div>
            </>
          </Presence>
        </div>
      )}
      {channelMenu.element}
    </nav>
  );
}
