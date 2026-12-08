import type { Channel } from "../../lib/api";
import Avatar from "../Avatar";
import { SpeakerIcon } from "../icons";
import ConfirmButton from "./ConfirmButton";

interface ChannelRowProps {
  channel: Channel;
  /** É o canal da chamada em que estou agora. */
  current?: boolean;
  disabled?: boolean;
  onJoin: (channel: Channel) => void;
  /** Se informado, mostra o botão de apagar (só para o dono do grupo). */
  onDelete?: (channel: Channel) => void;
  /** Quando false, não deixa apagar (é o único canal do grupo). */
  canDelete?: boolean;
}

/** Um canal de voz: nome, quem está conectado e o botão para entrar. */
export default function ChannelRow({ channel, current = false, disabled = false, onJoin, onDelete, canDelete = true }: ChannelRowProps) {
  return (
    <li className={`group rounded ${current ? "bg-surface-600" : ""}`}>
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={disabled || current}
          onClick={() => onJoin(channel)}
          aria-label={current ? `Você está em ${channel.name}` : `Entrar no canal ${channel.name}`}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded px-3 py-2 text-left transition hover:bg-surface-600 disabled:cursor-default disabled:hover:bg-transparent"
        >
          <span className="flex min-w-0 items-center gap-2">
            <SpeakerIcon className="h-4 w-4 shrink-0 text-gray-400" />
            <span className="truncate font-medium">{channel.name}</span>
          </span>
          {channel.participants.length > 0 && (
            <span className="shrink-0 text-xs text-gray-400">{channel.participants.length}</span>
          )}
        </button>
        {onDelete && canDelete && (
          <ConfirmButton label="Apagar" confirmLabel="Apagar?" onConfirm={() => onDelete(channel)} className="mr-1 shrink-0 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100" />
        )}
      </div>

      {channel.participants.length > 0 && (
        <ul className="mb-2 space-y-1 pl-6 pr-3 text-sm text-gray-300">
          {channel.participants.map((p) => (
            <li key={p.identity} className="flex items-center gap-2 truncate">
              <Avatar avatar={p.avatar} name={p.name} className="h-5 w-5 text-[10px]" />
              <span className="truncate">{p.name}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
