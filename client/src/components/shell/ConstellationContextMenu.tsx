import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useClosing } from "../../hooks/useClosing";
import { useChat } from "../../hooks/useChat";
import { useMutedGroups } from "../../hooks/useMutedGroups";
import { deleteGroup, leaveGroup, type AuthUser, type Group } from "../../lib/api";
import { MUTE_OPTIONS, muteLabel, setMuted } from "../../lib/groups/mute";
import { can } from "../../lib/roles";
import { CheckIcon, ChevronDownIcon, CrownIcon, PencilIcon, PlusIcon, UsersIcon } from "../icons";

export interface ConstellationMenuActions {
  user: AuthUser;
  onInvite: (group: Group) => void;
  onEdit: (group: Group) => void;
  onManageMembers: (group: Group) => void;
  /** Abre o diálogo de apelido nesta constelação. */
  onNickname: (group: Group) => void;
  /** Abre o diálogo de criar canal de voz nesta constelação. */
  onCreateChannel: (group: Group) => void;
  /** Abre o editor de cargos desta constelação (só o Comandante). */
  onRoles: (group: Group) => void;
  onChanged: () => Promise<void>;
}

interface Props extends ConstellationMenuActions {
  group: Group;
  /** Lugar da constelação na coluna (0 = primeira) e quantas há; `onMove` troca de lugar (-1 sobe, +1 desce). */
  index: number;
  total: number;
  onMove: (delta: number) => void;
  /** Onde abrir (posição do clique, em pixels da janela). */
  x: number;
  y: number;
  onClose: () => void;
}

const WIDTH = 256;
const base =
  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-45";
const normal = `${base} text-gray-100 hover:bg-surface-600 focus-visible:bg-surface-600`;
const danger = `${base} text-red-400 hover:bg-red-500/15 focus-visible:bg-red-500/15`;

function Separator() {
  return <div role="separator" className="my-1 h-px bg-surface-600" />;
}

function Item({
  icon,
  children,
  onClick,
  disabled,
  expanded,
  tone = "normal",
}: {
  icon?: ReactNode;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  /** Definido = abre um submenu (true = aberto). */
  expanded?: boolean;
  tone?: "normal" | "danger";
}) {
  return (
    <button type="button" role="menuitem" disabled={disabled} aria-haspopup={expanded !== undefined ? "menu" : undefined} aria-expanded={expanded} onClick={onClick} className={tone === "danger" ? danger : normal}>
      {icon && <span className="flex h-4 w-4 shrink-0 items-center justify-center">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {expanded !== undefined && <ChevronDownIcon className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${expanded ? "rotate-180" : ""}`} />}
    </button>
  );
}

/**
 * O menu que abre com o botão direito numa constelação (como o de servidor do Discord). O que aparece depende do seu cargo
 * ali: quem manda vê convidar, editar, membros e criar canal; quem só participa vê apelido e sair. As ações perigosas pedem
 * um segundo clique. Fecha com Esc, clicando fora ou ao escolher; as setas percorrem os itens.
 */
export default function ConstellationContextMenu({ group, index, total, onMove, x, y, user, onInvite, onEdit, onManageMembers, onNickname, onCreateChannel, onRoles, onChanged, onClose }: Props) {
  const { store } = useChat();
  const muted = useMutedGroups();
  const mutedUntil = group.id in muted ? muted[group.id] : null;
  const { close, state } = useClosing(onClose);
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [muteOpen, setMuteOpen] = useState(false);
  const [armed, setArmed] = useState<"delete" | "leave" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const unread = group.channels.reduce((sum, c) => sum + store.getUnread(c.id), 0);
  const isOwner = group.role === "owner";
  const guest = user.kind === "guest";

  // Dentro da janela: se não cabe embaixo/à direita do clique, abre para cima/para a esquerda.
  useLayoutEffect(() => {
    const el = box.current;
    const h = el?.offsetHeight ?? 320;
    const left = x + WIDTH + 8 > window.innerWidth ? Math.max(8, window.innerWidth - WIDTH - 8) : x;
    const top = y + h + 8 > window.innerHeight ? Math.max(8, window.innerHeight - h - 8) : y;
    setPos({ top, left });
  }, [x, y, muteOpen, armed, error]);

  // Foco no primeiro item; Esc, clique fora e setas.
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End", "Tab"].includes(e.key)) return;
      const items = Array.from(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);
      if (items.length === 0) return;
      e.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      const next =
        e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey) ? (at <= 0 ? items.length - 1 : at - 1) : at === items.length - 1 ? 0 : at + 1;
      items[next].focus();
    }
    function onDown(e: PointerEvent) {
      if (box.current && !box.current.contains(e.target as Node)) close();
    }
    const dismiss = () => close();
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("blur", dismiss);
    window.addEventListener("resize", dismiss);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("blur", dismiss);
      window.removeEventListener("resize", dismiss);
    };
  }, [close]);

  function choose(action: () => void) {
    close();
    action();
  }

  async function destructive(kind: "delete" | "leave") {
    if (armed !== kind) {
      setArmed(kind);
      return;
    }
    setError(null);
    try {
      await (kind === "delete" ? deleteGroup(group.id) : leaveGroup(group.id));
      await onChanged();
      close();
    } catch (err) {
      setArmed(null);
      setError(err instanceof Error ? err.message : "Não foi possível concluir.");
    }
  }

  const manage = can(group, "group.edit") || can(group, "members.manage") || can(group, "channels.create") || can(group, "roles.manage");

  return createPortal(
    <div
      ref={box}
      role="menu"
      aria-label={`Menu da constelação ${group.name}`}
      data-state={state}
      onContextMenu={(e) => e.preventDefault()}
      style={{ top: pos?.top ?? y, left: pos?.left ?? x, width: WIDTH, visibility: pos ? "visible" : "hidden" }}
      className="ui-pop fixed z-50 origin-top-left rounded-xl bg-surface-700 p-1.5 panel"
    >
      <p className="truncate px-2.5 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-gray-400">{group.name}</p>

      <Item disabled={unread === 0} icon={<CheckIcon className="h-4 w-4" />} onClick={() => choose(() => group.channels.forEach((c) => store.markRead(c.id)))}>
        Marcar como lida
      </Item>

      {can(group, "invites.manage") && (
        <Item icon={<UsersIcon className="h-4 w-4" />} onClick={() => choose(() => onInvite(group))}>
          Convidar para a constelação
        </Item>
      )}

      <Separator />

      {mutedUntil !== null ? (
        <Item icon={<CheckIcon className="h-4 w-4" />} onClick={() => choose(() => setMuted(group.id, null))}>
          <span className="block truncate">Reativar constelação</span>
          <span className="block truncate text-xs text-gray-400">Silenciada {muteLabel(mutedUntil)}</span>
        </Item>
      ) : (
        <>
          <Item expanded={muteOpen} onClick={() => setMuteOpen((open) => !open)}>
            Silenciar constelação
          </Item>
          {muteOpen && (
            <div role="group" aria-label="Silenciar por quanto tempo" className="ml-3 border-l border-surface-600 pl-1">
              {MUTE_OPTIONS.map((option) => (
                <Item key={option.label} onClick={() => choose(() => setMuted(group.id, option.ms))}>
                  {option.label}
                </Item>
              ))}
              <p className="px-2.5 pb-1 pt-0.5 text-[11px] leading-snug text-gray-400">As mensagens novas não contam como não lidas neste aparelho.</p>
            </div>
          )}
        </>
      )}

      {total > 1 && (
        <>
          <Item disabled={index <= 0} icon={<ChevronDownIcon className="h-4 w-4 rotate-180" />} onClick={() => choose(() => onMove(-1))}>
            Mover para cima
          </Item>
          <Item disabled={index < 0 || index >= total - 1} icon={<ChevronDownIcon className="h-4 w-4" />} onClick={() => choose(() => onMove(1))}>
            Mover para baixo
          </Item>
        </>
      )}

      {!guest && (
        <Item icon={<PencilIcon className="h-4 w-4" />} onClick={() => choose(() => onNickname(group))}>
          Apelido nesta constelação
        </Item>
      )}

      {manage && <Separator />}
      {can(group, "group.edit") && (
        <Item icon={<PencilIcon className="h-4 w-4" />} onClick={() => choose(() => onEdit(group))}>
          Editar nome e foto
        </Item>
      )}
      {can(group, "members.manage") && (
        <Item icon={<UsersIcon className="h-4 w-4" />} onClick={() => choose(() => onManageMembers(group))}>
          Membros (gestão)
        </Item>
      )}
      {can(group, "roles.manage") && (
        <Item icon={<CrownIcon className="h-4 w-4" />} onClick={() => choose(() => onRoles(group))}>
          Cargos
        </Item>
      )}
      {can(group, "channels.create") && (
        <Item icon={<PlusIcon className="h-4 w-4" />} onClick={() => choose(() => onCreateChannel(group))}>
          Criar canal de voz
        </Item>
      )}

      {(can(group, "group.delete") || !isOwner) && <Separator />}
      {can(group, "group.delete") && (
        <Item tone="danger" onClick={() => void destructive("delete")}>
          {armed === "delete" ? "Clique de novo para apagar" : "Apagar constelação"}
        </Item>
      )}
      {!isOwner && (
        <Item tone="danger" onClick={() => void destructive("leave")}>
          {armed === "leave" ? "Clique de novo para sair" : "Sair da constelação"}
        </Item>
      )}

      {error && (
        <p role="alert" className="mt-1 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-xs text-red-400">
          {error}
        </p>
      )}
    </div>,
    document.body
  );
}
