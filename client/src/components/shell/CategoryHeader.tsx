import { useEffect, useRef, useState, type FormEvent } from "react";
import { deleteCategory, renameCategory, type ChannelCategory, type Group } from "../../lib/api";
import { setCollapsed } from "../../lib/groups/collapsed";
import { ChevronDownIcon, PencilIcon } from "../icons";

const itemClass =
  "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-gray-100 outline-none transition hover:bg-surface-600 focus-visible:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent";

/**
 * O título de uma categoria na lista de canais: clicar recolhe ou abre (escolha deste aparelho). Quem tem "channels.edit"
 * ganha o "…" para renomear ou apagar (apagar só solta os canais, nada some).
 */
export default function CategoryHeader({
  group,
  category,
  collapsed,
  hiddenCount,
  canManage,
  onChanged,
}: {
  group: Group;
  category: ChannelCategory;
  collapsed: boolean;
  /** Quantos canais a categoria esconde agora (só aparece recolhida). */
  hiddenCount: number;
  canManage: boolean;
  onChanged: () => Promise<void>;
}) {
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(category.name);
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (!menu && !renaming) return;
    function onDown(e: PointerEvent) {
      if (box.current && !box.current.contains(e.target as Node)) closeAll();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") closeAll();
    }
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu, renaming]);

  function closeAll() {
    setMenu(false);
    setRenaming(false);
    setArmed(false);
    setError(null);
    setName(category.name);
  }

  async function submitRename(e: FormEvent) {
    e.preventDefault();
    const next = name.trim();
    if (!next || busy) return;
    if (next === category.name) return closeAll();
    setBusy(true);
    setError(null);
    try {
      await renameCategory(group.id, category.id, next);
      await onChanged();
      closeAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível renomear a categoria.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!armed) {
      setArmed(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteCategory(group.id, category.id);
      await onChanged();
      closeAll();
    } catch (err) {
      setArmed(false);
      setError(err instanceof Error ? err.message : "Não foi possível apagar a categoria.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li ref={box} className="group/cat relative mt-2 first:mt-0" data-category={category.id}>
      {renaming ? (
        <form onSubmit={(e) => void submitRename(e)} className="px-1">
          <label className="sr-only" htmlFor={`cat-name-${category.id}`}>
            Nome da categoria
          </label>
          <input
            id={`cat-name-${category.id}`}
            autoFocus
            value={name}
            maxLength={32}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg bg-surface-700 px-2 py-1 text-xs font-semibold uppercase text-gray-100 outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
          {error && (
            <p role="alert" className="mt-1 text-xs text-red-400">
              {error}
            </p>
          )}
        </form>
      ) : (
        <div className="flex items-center">
          <button
            type="button"
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(category.id, !collapsed)}
            onContextMenu={(e) => {
              if (!canManage) return;
              e.preventDefault();
              setMenu(true);
            }}
            title={collapsed ? "Abrir categoria" : "Recolher categoria"}
            className="flex min-w-0 flex-1 items-center gap-1 rounded-md px-1.5 py-1 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400 outline-none transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ChevronDownIcon className={`h-3 w-3 shrink-0 transition-transform ${collapsed ? "-rotate-90" : ""}`} />
            <span className="min-w-0 truncate">{category.name}</span>
            {collapsed && hiddenCount > 0 && <span className="shrink-0 font-normal normal-case text-gray-500">({hiddenCount})</span>}
          </button>
          {canManage && (
            <button
              type="button"
              aria-label={`Opções da categoria ${category.name}`}
              aria-haspopup="menu"
              aria-expanded={menu}
              onClick={() => setMenu((v) => !v)}
              className="mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-gray-400 opacity-0 outline-none transition hover:bg-surface-700 hover:text-ink focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent group-hover/cat:opacity-100 [@media(hover:none)]:opacity-100"
            >
              <span aria-hidden="true">…</span>
            </button>
          )}
        </div>
      )}
      {menu && !renaming && (
        <div role="menu" aria-label={`Menu da categoria ${category.name}`} className="ui-pop absolute right-1 top-7 z-30 w-48 origin-top-right rounded-xl bg-surface-700 p-1.5 panel">
          <button
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() => {
              setMenu(false);
              setRenaming(true);
            }}
          >
            <PencilIcon className="h-4 w-4 shrink-0" />
            Renomear categoria
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={busy}
            className={`${itemClass} text-red-400 hover:bg-red-500/15`}
            onClick={() => void remove()}
          >
            {armed ? "Clique de novo para apagar" : "Apagar categoria"}
          </button>
          {armed && <p className="px-2.5 pb-1 pt-0.5 text-[11px] leading-snug text-gray-400">Os canais dela não são apagados: só ficam sem categoria.</p>}
          {error && (
            <p role="alert" className="mt-1 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-xs text-red-400">
              {error}
            </p>
          )}
        </div>
      )}
    </li>
  );
}
