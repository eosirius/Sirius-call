import type { AuthUser, Channel, Group, Participant } from "../../lib/api";
import { SearchIcon, UsersIcon } from "../icons";
import { StarMark } from "../Logo";
import ChannelStrip from "./ChannelStrip";
import ConstellationMenu from "./ConstellationMenu";
import ConstellationRail from "./ConstellationRail";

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
  "flex h-9 items-center justify-center gap-2 rounded-full px-2.5 text-gray-300 outline-none transition hover:bg-surface-700 hover:text-white focus-visible:ring-2 focus-visible:ring-white";

/**
 * O horizonte, no alto da tela (só no celular; no computador a barra lateral faz esse papel): a estrela do Sirius-call, o menu da
 * constelação atual, os atalhos (tripulação e busca), a faixa de constelações e, por último, a faixa de canais de voz.
 */
export default function TopBar(props: TopBarProps) {
  const { user, groups, viewed, currentRoom, quickRoom, busy } = props;
  return (
    <header className="relative z-20 mx-2 mt-2 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-surface-800/75 px-3 py-2 panel md:hidden">
      <span className="flex shrink-0 items-center" title="Sirius-call">
        <StarMark className="h-7 w-7" />
        <span className="sr-only">Sirius-call</span>
      </span>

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
        manageOnly
      />

      {/* as constelações à vista, numa faixa rolável: um toque troca (sem abrir o menu) */}
      <ConstellationRail
        groups={groups}
        viewed={viewed}
        orientation="horizontal"
        onView={props.onView}
        onAddGroup={props.onAddGroup}
        className="order-5 basis-full"
      />

      <ChannelStrip
        group={viewed}
        currentRoom={currentRoom}
        quickRoom={quickRoom}
        disabled={busy}
        onJoinChannel={props.onJoinChannel}
        onChanged={props.onChanged}
        className="order-last basis-full md:order-none md:basis-0 md:flex-1"
      />

      <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-0">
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
        <button type="button" onClick={props.onOpenPalette} aria-label="Buscar e comandos" title="Buscar e comandos (Ctrl K)" className={iconButton}>
          <SearchIcon className="h-5 w-5" />
          <kbd className="hidden rounded bg-surface-900 px-1.5 py-0.5 font-sans text-[11px] text-gray-400 lg:inline">Ctrl K</kbd>
        </button>
      </div>
    </header>
  );
}
