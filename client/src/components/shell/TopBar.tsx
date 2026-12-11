import type { AuthUser, Channel, Group, Participant } from "../../lib/api";
import { SearchIcon, UsersIcon } from "../icons";
import { StarMark } from "../Logo";
import ChannelStrip from "./ChannelStrip";
import ConstellationMenu from "./ConstellationMenu";

interface TopBarProps {
  user: AuthUser;
  groups: Group[] | null;
  viewed: Group | null;
  currentRoom?: string;
  quickRoom?: { name: string; participants: Participant[] };
  busy: boolean;
  onView: (groupId: string) => void;
  onAddGroup: () => void;
  onQuickRoom: () => void;
  onInvite: (group: Group) => void;
  onEdit: (group: Group) => void;
  onManageMembers: (group: Group) => void;
  onChanged: () => Promise<void>;
  onJoinChannel: (channel: Channel) => void;
  onOpenPalette: () => void;
  onToggleMembers: () => void;
  membersOpen: boolean;
}

const iconButton =
  "flex h-9 w-9 items-center justify-center rounded-full text-gray-300 outline-none transition hover:bg-surface-700 hover:text-white focus-visible:ring-2 focus-visible:ring-white";

/**
 * O horizonte, no alto da tela (só no celular; no computador a barra lateral faz esse papel). Uma linha só, para sobrar
 * espaço à chamada e nada ficar empilhado: a estrela, o seletor da constelação (a figura; toque para trocar de
 * constelação ou gerir a atual), a faixa rolável de canais de voz e os atalhos de membros e busca.
 */
export default function TopBar(props: TopBarProps) {
  const { user, groups, viewed, currentRoom, quickRoom, busy } = props;
  return (
    <header className="relative z-20 mx-2 mt-2 shrink-0 rounded-2xl bg-surface-800/75 px-2 py-1 panel md:hidden">
      <div className="flex items-center gap-1.5">
        <span className="flex shrink-0 items-center px-1" title="Sirius-call">
          <StarMark className="h-6 w-6" />
          <span className="sr-only">Sirius-call</span>
        </span>

        <div className="shrink-0">
          <ConstellationMenu
            groups={groups}
            viewed={viewed}
            user={user}
            onView={props.onView}
            onAddGroup={props.onAddGroup}
            onQuickRoom={props.onQuickRoom}
            onInvite={props.onInvite}
            onEdit={props.onEdit}
            onManageMembers={props.onManageMembers}
            onChanged={props.onChanged}
            compact
          />
        </div>

        <ChannelStrip
          group={viewed}
          currentRoom={currentRoom}
          quickRoom={quickRoom}
          disabled={busy}
          onJoinChannel={props.onJoinChannel}
          onChanged={props.onChanged}
          className="min-w-0 flex-1"
        />

        <div className="ml-auto flex shrink-0 items-center">
          <button
            type="button"
            onClick={props.onToggleMembers}
            aria-label={props.membersOpen ? "Esconder lista de membros" : "Mostrar lista de membros"}
            aria-pressed={props.membersOpen}
            title={props.membersOpen ? "Esconder lista de membros" : "Mostrar lista de membros"}
            className={iconButton}
          >
            <UsersIcon className="h-5 w-5" />
          </button>
          <button type="button" onClick={props.onOpenPalette} aria-label="Buscar e comandos" title="Buscar e comandos" className={iconButton}>
            <SearchIcon className="h-5 w-5" />
          </button>
        </div>
      </div>
    </header>
  );
}
