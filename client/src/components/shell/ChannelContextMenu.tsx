import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useChat } from "../../hooks/useChat";
import { useClosing } from "../../hooks/useClosing";
import { closeStage, deleteChannel, openStage, setChannelSlowmode, type Channel, type Group } from "../../lib/api";
import { formatSpan, SLOWMODE_CHOICES } from "../../lib/moderation";
import { can } from "../../lib/roles";
import CreateChannelDialog from "../groups/CreateChannelDialog";
import RenameChannelDialog from "../groups/RenameChannelDialog";
import StageEditDialog from "../groups/StageEditDialog";
import { CheckIcon, ChevronDownIcon, HourglassIcon, PencilIcon, PlusIcon, StageIcon } from "../icons";

const WIDTH = 224;
const ITEMS = '[role="menuitem"]:not(:disabled), [role="menuitemradio"]:not(:disabled)';
const base =
  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-45";
const normal = `${base} text-gray-100 hover:bg-surface-600 focus-visible:bg-surface-600`;
const danger = `${base} text-red-400 hover:bg-red-500/15 focus-visible:bg-red-500/15`;

function Item({ icon, children, onClick, disabled, tone = "normal" }: { icon?: ReactNode; children: ReactNode; onClick: () => void; disabled?: boolean; tone?: "normal" | "danger" }) {
  return (
    <button type="button" role="menuitem" disabled={disabled} onClick={onClick} className={tone === "danger" ? danger : normal}>
      <span className="flex h-4 w-4 shrink-0 items-center justify-center">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  );
}

interface MenuProps {
  group: Group;
  channel: Channel;
  x: number;
  y: number;
  onRename: (channel: Channel) => void;
  onEditStage: (channel: Channel) => void;
  onCreate: (stage: boolean) => void;
  onChanged: () => Promise<void>;
  onClose: () => void;
}

/**
 * O menu do botão direito num canal (de voz ou de texto, como no Discord): marcar como lido, renomear, criar outro canal e apagar.
 * O que aparece depende do seu cargo; apagar pede um segundo clique. Fecha com Esc, clicando fora ou ao escolher.
 */
function ChannelMenu({ group, channel, x, y, onRename, onEditStage, onCreate, onChanged, onClose }: MenuProps) {
  const { store } = useChat();
  const { close, state } = useClosing(onClose);
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [armed, setArmed] = useState(false);
  const [slowOpen, setSlowOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unread = store.getUnread(channel.id);

  useLayoutEffect(() => {
    const h = box.current?.offsetHeight ?? 200;
    const left = x + WIDTH + 8 > window.innerWidth ? Math.max(8, window.innerWidth - WIDTH - 8) : x;
    const top = y + h + 8 > window.innerHeight ? Math.max(8, window.innerHeight - h - 8) : y;
    setPos({ top, left });
  }, [x, y, armed, error, slowOpen]);

  useEffect(() => {
    box.current?.querySelector<HTMLElement>(ITEMS)?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End", "Tab"].includes(e.key)) return;
      const items = Array.from(box.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []);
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

  async function remove() {
    if (!armed) {
      setArmed(true);
      return;
    }
    setError(null);
    try {
      await deleteChannel(group.id, channel.id);
      await onChanged();
      close();
    } catch (err) {
      setArmed(false);
      setError(err instanceof Error ? err.message : "Não foi possível apagar o canal.");
    }
  }

  async function chooseSlowmode(ms: number) {
    setError(null);
    try {
      await setChannelSlowmode(group.id, channel.id, ms);
      await onChanged();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível mudar o modo lento.");
    }
  }

  async function toggleStage() {
    setError(null);
    try {
      if (channel.stage?.closed) await openStage(group.id, channel.id);
      else await closeStage(group.id, channel.id);
      await onChanged();
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível mudar o palco.");
    }
  }

  const isStage = channel.type === "stage";
  const canStage = isStage && can(group, "stage.moderate");
  const canRename = can(group, "channels.edit");
  const canCreate = can(group, "channels.create");
  const canDelete = can(group, "channels.delete") && group.channels.length > 1;

  return createPortal(
    <div
      ref={box}
      role="menu"
      aria-label={`Menu do canal ${channel.name}`}
      data-state={state}
      onContextMenu={(e) => e.preventDefault()}
      style={{ top: pos?.top ?? y, left: pos?.left ?? x, width: WIDTH, visibility: pos ? "visible" : "hidden" }}
      className="ui-pop fixed z-50 origin-top-left rounded-xl bg-surface-700 p-1.5 panel"
    >
      <p className="truncate px-2.5 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-gray-400">{channel.name}</p>
      <Item disabled={unread === 0} icon={<CheckIcon className="h-4 w-4" />} onClick={() => choose(() => store.markRead(channel.id))}>
        Marcar como lida
      </Item>
      {(canRename || canCreate || canDelete || canStage) && <div role="separator" className="my-1 h-px bg-surface-600" />}
      {canStage && (
        <Item icon={<StageIcon className="h-4 w-4" />} onClick={() => choose(() => onEditStage(channel))}>
          Editar palco
        </Item>
      )}
      {canStage && (
        <Item icon={<StageIcon className="h-4 w-4" />} onClick={() => void toggleStage()}>
          {channel.stage?.closed ? "Reabrir palco" : "Fechar palco"}
        </Item>
      )}
      {canRename && (
        <Item icon={<PencilIcon className="h-4 w-4" />} onClick={() => choose(() => onRename(channel))}>
          Renomear canal
        </Item>
      )}
      {canRename && (
        <>
          <button
            type="button"
            role="menuitem"
            aria-haspopup="true"
            aria-expanded={slowOpen}
            onClick={() => setSlowOpen((v) => !v)}
            className={normal}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center">
              <HourglassIcon className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1 truncate">Modo lento{(channel.slowmodeMs ?? 0) > 0 ? `: ${formatSpan(channel.slowmodeMs ?? 0)}` : ""}</span>
            <ChevronDownIcon className={`h-4 w-4 shrink-0 transition-transform ${slowOpen ? "rotate-180" : ""}`} />
          </button>
          {slowOpen && (
            <div role="group" aria-label="Intervalo do modo lento" className="mb-1 ml-3 border-l border-surface-600 pl-1.5">
              {SLOWMODE_CHOICES.map((c) => {
                const current = (channel.slowmodeMs ?? 0) === c.ms;
                return (
                  <button key={c.ms} type="button" role="menuitemradio" aria-checked={current} onClick={() => void chooseSlowmode(c.ms)} className={`${normal} py-1 ${current ? "font-semibold text-accent" : ""}`}>
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center">{current && <CheckIcon className="h-4 w-4" />}</span>
                    <span className="min-w-0 flex-1 truncate">{c.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
      {canCreate && (
        <Item icon={<PlusIcon className="h-4 w-4" />} onClick={() => choose(() => onCreate(false))}>
          Criar canal
        </Item>
      )}
      {canCreate && (
        <Item icon={<StageIcon className="h-4 w-4" />} onClick={() => choose(() => onCreate(true))}>
          Criar canal de palco
        </Item>
      )}
      {canDelete && (
        <Item tone="danger" onClick={() => void remove()}>
          {armed ? "Clique de novo para apagar" : "Apagar canal"}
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

/**
 * Liga o botão direito (e a tecla de menu) dos canais ao menu e aos diálogos dele.
 * `open(e, channel)` vai no `onContextMenu` de cada canal; `element` é desenhado uma vez, junto da lista.
 */
export function useChannelMenu(group: Group | null, onChanged: () => Promise<void>) {
  const [menu, setMenu] = useState<{ channel: Channel; x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState<Channel | null>(null);
  const [editingStage, setEditingStage] = useState<Channel | null>(null);
  // `null` = fechado; senão, se o diálogo de criação abre já no tipo "palco".
  const [creating, setCreating] = useState<{ stage: boolean } | null>(null);

  function open(e: MouseEvent<HTMLElement>, channel: Channel) {
    if (!group) return;
    e.preventDefault();
    const keyboard = e.clientX === 0 && e.clientY === 0;
    const rect = e.currentTarget.getBoundingClientRect();
    setMenu({ channel, x: keyboard ? rect.left + 8 : e.clientX, y: keyboard ? rect.bottom : e.clientY });
  }

  // O canal pode ter mudado de nome (ou sumido) enquanto o menu está aberto: usa sempre o dado mais novo.
  const fresh = (channel: Channel) => group?.channels.find((c) => c.id === channel.id) ?? channel;

  const element = group ? (
    <>
      {menu && (
        <ChannelMenu
          key={`${menu.channel.id}:${menu.x}:${menu.y}`}
          group={group}
          channel={fresh(menu.channel)}
          x={menu.x}
          y={menu.y}
          onRename={setRenaming}
          onEditStage={setEditingStage}
          onCreate={(stage) => setCreating({ stage })}
          onChanged={onChanged}
          onClose={() => setMenu(null)}
        />
      )}
      {renaming && <RenameChannelDialog group={group} channel={fresh(renaming)} onClose={() => setRenaming(null)} onSaved={onChanged} />}
      {editingStage && <StageEditDialog group={group} channel={fresh(editingStage)} onClose={() => setEditingStage(null)} onSaved={onChanged} />}
      {creating && <CreateChannelDialog group={group} stage={creating.stage} onClose={() => setCreating(null)} onCreated={onChanged} />}
    </>
  ) : null;

  return { open, element };
}
