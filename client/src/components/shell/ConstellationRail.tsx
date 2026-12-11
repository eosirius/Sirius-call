import type { Group } from "../../lib/api";
import { PlusIcon } from "../icons";
import GroupIcon, { hasGroupImage } from "../groups/GroupIcon";

/** Quantas pessoas estão em chamada, somando os canais de voz da constelação. */
export function peopleInCall(group: Group): number {
  return group.channels.reduce((sum, c) => sum + c.participants.length, 0);
}

interface ConstellationRailProps {
  /** null enquanto carrega. */
  groups: Group[] | null;
  /** Constelação vista agora. */
  viewed: Group | null;
  /** "vertical": coluna da barra lateral (computador). "horizontal": faixa rolável no alto (celular). */
  orientation: "vertical" | "horizontal";
  onView: (groupId: string) => void;
  onAddGroup: () => void;
  className?: string;
}

/**
 * As constelações (os grupos de que participo, os meus e os dos amigos) sempre à vista, uma figura por grupo:
 * um clique troca a constelação vista, sem abrir menu. Um ponto marca onde há gente em chamada; o "+" cria uma
 * constelação ou entra numa com convite.
 */
export default function ConstellationRail({ groups, viewed, orientation, onView, onAddGroup, className = "" }: ConstellationRailProps) {
  const vertical = orientation === "vertical";
  const size = vertical ? "h-10 w-10" : "h-9 w-9";
  const button = `relative flex ${size} shrink-0 items-center justify-center rounded-xl outline-none transition focus-visible:ring-2 focus-visible:ring-accent`;

  return (
    <ul
      aria-label="Constelações"
      className={`rail-scroll flex items-center ${
        vertical ? "min-h-0 w-full flex-1 flex-col gap-1.5 overflow-y-auto py-1" : "gap-2 overflow-x-auto py-1"
      } ${className}`}
    >
      {(groups ?? []).map((group) => {
        const selected = group.id === viewed?.id;
        const online = peopleInCall(group);
        const members = group.memberCount === 1 ? "1 tripulante" : `${group.memberCount} tripulantes`;
        const status = online > 0 ? `${online} em chamada` : members;
        return (
          <li key={group.id} className={vertical ? "relative flex w-full shrink-0 justify-center" : "shrink-0"}>
            {vertical && selected && (
              <span aria-hidden="true" className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-accent" />
            )}
            <button
              type="button"
              onClick={() => onView(group.id)}
              aria-current={selected ? "true" : undefined}
              aria-label={`Constelação ${group.name}, ${status}`}
              title={`${group.name} · ${status}`}
              className={`${button} ${
                selected
                  ? `${hasGroupImage(group.icon) ? "" : "bg-surface-600 "}text-accent-hover ring-2 ring-accent/70`
                  : `${hasGroupImage(group.icon) ? "opacity-80 hover:opacity-100" : "bg-surface-700/70 text-gray-300 hover:bg-surface-600 hover:text-white"}`
              }`}
            >
              <GroupIcon groupId={group.id} icon={group.icon} glyphClassName="h-6 w-6" boxClassName="h-full w-full" />
              {online > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-speaking ring-2 ring-surface-800"
                />
              )}
            </button>
          </li>
        );
      })}

      <li className={vertical ? "flex w-full shrink-0 justify-center" : "shrink-0"}>
        <button
          type="button"
          onClick={onAddGroup}
          aria-label="Nova constelação ou convite"
          title="Nova constelação ou convite"
          className={`${button} border border-dashed border-surface-600 text-speaking hover:bg-surface-700 hover:text-white`}
        >
          <PlusIcon className="h-5 w-5" />
        </button>
      </li>
    </ul>
  );
}
