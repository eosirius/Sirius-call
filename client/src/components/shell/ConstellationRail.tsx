import { useState } from "react";
import type { Group } from "../../lib/api";
import CreateChannelDialog from "../groups/CreateChannelDialog";
import NicknameDialog from "../groups/NicknameDialog";
import RolesDialog from "../roles/RolesDialog";
import { moveInOrder, saveGroupOrder } from "../../lib/groups/order";
import ConstellationContextMenu, { type ConstellationMenuActions } from "./ConstellationContextMenu";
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
  /** Sem isto, o botão direito não abre o menu da constelação. */
  menu?: Pick<ConstellationMenuActions, "user" | "onInvite" | "onEdit" | "onManageMembers" | "onChanged">;
  className?: string;
}

/**
 * As constelações (os grupos de que participo, os meus e os dos amigos) sempre à vista, uma figura por grupo:
 * um clique troca a constelação vista, sem abrir menu. Um ponto marca onde há gente em chamada; o "+" cria uma
 * constelação ou entra numa com convite.
 */
export default function ConstellationRail({ groups, viewed, orientation, onView, onAddGroup, menu, className = "" }: ConstellationRailProps) {
  const [context, setContext] = useState<{ group: Group; x: number; y: number } | null>(null);
  const [nicknameFor, setNicknameFor] = useState<Group | null>(null);
  const [channelFor, setChannelFor] = useState<Group | null>(null);
  const [rolesFor, setRolesFor] = useState<string | null>(null);
  const rolesGroup = rolesFor ? groups?.find((g) => g.id === rolesFor) : undefined;
  const vertical = orientation === "vertical";
  const size = vertical ? "h-10 w-10" : "h-9 w-9";
  const button = `relative flex ${size} shrink-0 items-center justify-center rounded-xl outline-none transition focus-visible:ring-2 focus-visible:ring-accent`;

  return (
    <>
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
              onContextMenu={
                menu
                  ? (e) => {
                      // Botão direito (ou a tecla de menu / Shift+F10): abre o menu desta constelação, sem trocar de constelação.
                      e.preventDefault();
                      const keyboard = e.clientX === 0 && e.clientY === 0;
                      const rect = e.currentTarget.getBoundingClientRect();
                      setContext({ group, x: keyboard ? rect.right + 6 : e.clientX, y: keyboard ? rect.top : e.clientY });
                    }
                  : undefined
              }
              aria-haspopup={menu ? "menu" : undefined}
              aria-current={selected ? "true" : undefined}
              aria-label={`Constelação ${group.name}, ${status}${group.welcomePending ? ", boas-vindas pendentes" : ""}`}
              title={`${group.name} · ${status}`}
              className={`${button} ${
                selected
                  ? `${hasGroupImage(group.icon) ? "" : "bg-surface-600 "}text-accent-hover ring-2 ring-accent/70`
                  : `${hasGroupImage(group.icon) ? "opacity-80 hover:opacity-100" : "bg-surface-700/70 text-gray-300 hover:bg-surface-600 hover:text-ink"}`
              }`}
            >
              <GroupIcon groupId={group.id} icon={group.icon} glyphClassName="h-6 w-6" boxClassName="h-full w-full" />
              {online > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-speaking ring-2 ring-surface-800"
                />
              )}
              {group.welcomePending && (
                <span className="absolute -right-0.5 -top-0.5 rounded-full bg-accent px-1.5 py-px text-[9px] font-bold leading-none text-surface-900 ring-2 ring-surface-800">
                  Novo
                </span>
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
          className={`${button} border border-dashed border-surface-600 text-speaking hover:bg-surface-700 hover:text-ink`}
        >
          <PlusIcon className="h-5 w-5" />
        </button>
      </li>
    </ul>
    {menu && context && (
      <ConstellationContextMenu
        key={`${context.group.id}:${context.x}:${context.y}`}
        group={groups?.find((g) => g.id === context.group.id) ?? context.group}
        index={(groups ?? []).findIndex((g) => g.id === context.group.id)}
        total={(groups ?? []).length}
        onMove={(delta) => saveGroupOrder(moveInOrder((groups ?? []).map((g) => g.id), context.group.id, delta))}
        x={context.x}
        y={context.y}
        user={menu.user}
        onInvite={menu.onInvite}
        onEdit={menu.onEdit}
        onManageMembers={menu.onManageMembers}
        onNickname={setNicknameFor}
        onCreateChannel={setChannelFor}
        onRoles={(group) => setRolesFor(group.id)}
        onChanged={menu.onChanged}
        onClose={() => setContext(null)}
      />
    )}
    {menu && nicknameFor && <NicknameDialog group={nicknameFor} accountName={menu.user.displayName} onClose={() => setNicknameFor(null)} onSaved={menu.onChanged} />}
    {menu && rolesGroup && <RolesDialog group={rolesGroup} onClose={() => setRolesFor(null)} onChanged={menu.onChanged} />}
    {menu && channelFor && <CreateChannelDialog group={channelFor} onClose={() => setChannelFor(null)} onCreated={menu.onChanged} />}
    </>
  );
}
