import type { Group } from "../../lib/api";
import GroupIcon from "../groups/GroupIcon";
import { MenuIcon, SearchIcon, UsersIcon } from "../icons";

interface TopBarProps {
  viewed: Group | null;
  /** Quantas mensagens e avisos esperam (a bolinha do botão da gaveta). */
  attention: number;
  onOpenDrawer: () => void;
  onOpenPalette: () => void;
  onToggleMembers: () => void;
  membersOpen: boolean;
}

const iconButton =
  "relative flex h-10 w-10 items-center justify-center rounded-full text-gray-300 outline-none transition hover:bg-surface-700 hover:text-ink focus-visible:ring-2 focus-visible:ring-ink";

/**
 * O cabeçalho do celular (no computador a barra lateral faz esse papel). Como no Discord mobile, as constelações e os canais
 * (salas de voz e de texto) NÃO ficam aqui: moram na gaveta que abre pelo botão da esquerda ou deslizando da borda. Aqui só
 * há o botão da gaveta, a constelação atual e os atalhos de membros e busca.
 */
export default function TopBar(props: TopBarProps) {
  const { viewed, attention } = props;
  return (
    <header className="relative z-20 mx-2 mt-2 flex shrink-0 items-center gap-1 rounded-2xl bg-surface-800/75 px-1.5 py-1 panel md:hidden">
      <button type="button" onClick={props.onOpenDrawer} aria-label="Abrir constelações e canais" title="Constelações e canais" className={iconButton}>
        <MenuIcon className="h-5 w-5" />
        {attention > 0 && (
          <span aria-hidden="true" className="absolute right-1 top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
            {attention > 99 ? "99+" : attention}
          </span>
        )}
        {attention > 0 && <span className="sr-only">{attention === 1 ? "1 novidade" : `${attention} novidades`}</span>}
      </button>

      <button type="button" onClick={props.onOpenDrawer} aria-label="Trocar de constelação ou canal" className="flex min-w-0 flex-1 items-center gap-2 rounded-xl px-1.5 py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ink">
        {viewed ? <GroupIcon groupId={viewed.id} icon={viewed.icon} glyphClassName="h-5 w-5" boxClassName="h-7 w-7" /> : null}
        <span className="min-w-0 truncate text-sm font-semibold text-ink">{viewed ? viewed.name : "Sirius-call"}</span>
      </button>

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
    </header>
  );
}
