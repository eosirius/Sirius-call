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
  "flex h-9 w-9 items-center justify-center rounded-full text-gray-300 outline-none transition hover:bg-surface-700 hover:text-white focus-visible:ring-2 focus-visible:ring-white";

/**
 * O horizonte, no alto da tela (só no celular; no computador a barra lateral faz esse papel). Duas linhas, para sobrar
 * espaço à chamada: 1) a estrela, as constelações à vista (faixa rolável) e os atalhos de membros e busca;
 * 2) o menu da constelação atual e a faixa de canais de voz.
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

        {/* as constelações à vista, numa faixa rolável: um toque troca (sem abrir o menu) */}
        <ConstellationRail
          groups={groups}
          viewed={viewed}
          orientation="horizontal"
          onView={props.onView}
          onAddGroup={props.onAddGroup}
          className="min-w-0 flex-1"
        />

        <div className="flex shrink-0 items-center">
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

      <div className="flex items-center gap-2 pb-0.5">
        <div className="max-w-[45%] shrink-0">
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
      </div>
    </header>
  );
}
