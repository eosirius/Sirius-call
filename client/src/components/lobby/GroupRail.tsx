import type { Group } from "../../lib/api";
import { groupInitials } from "../../lib/groups/initials";
import { BoltIcon, PlusIcon } from "../icons";
import { StarMark } from "../Logo";
import RailButton from "./RailButton";

interface GroupRailProps {
  /** null enquanto carrega. */
  groups: Group[] | null;
  selectedId: string | null;
  onSelect: (groupId: string) => void;
  /** Abre a janela "Adicionar grupo" (criar um ou entrar com convite). */
  onAddGroup: () => void;
  onOpenQuickRoom: () => void;
}

/** Faixa estreita da esquerda: um círculo com as iniciais de cada grupo, "+" para criar ou entrar por convite e a sala rápida lá embaixo. */
export default function GroupRail({ groups, selectedId, onSelect, onAddGroup, onOpenQuickRoom }: GroupRailProps) {
  return (
    <nav aria-label="Grupos" className="flex w-[72px] shrink-0 flex-col items-center gap-2 overflow-y-auto bg-surface-900 px-3 py-3 md:rounded-2xl md:bg-surface-900/70 md:panel">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center" title="Sirius-call">
        <StarMark className="h-8 w-8" />
      </div>
      <div className="h-0.5 w-8 shrink-0 rounded bg-surface-700" aria-hidden="true" />

      {(groups ?? []).map((group) => (
        <RailButton
          key={group.id}
          label={group.name}
          selected={group.id === selectedId}
          online={group.channels.some((c) => c.participants.length > 0)}
          onClick={() => onSelect(group.id)}
        >
          {groupInitials(group.name)}
        </RailButton>
      ))}

      {groups !== null && groups.length > 0 && <div className="h-0.5 w-8 shrink-0 rounded bg-surface-700" aria-hidden="true" />}

      <RailButton label="Adicionar grupo" tone="action" onClick={onAddGroup}>
        <PlusIcon className="h-6 w-6" />
      </RailButton>

      <div className="mt-auto pt-2">
        <RailButton label="Sala rápida" tone="muted" onClick={onOpenQuickRoom}>
          <BoltIcon className="h-5 w-5" />
        </RailButton>
      </div>
    </nav>
  );
}
