import { useClosing } from "../../hooks/useClosing";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { filterCommands, type Command } from "../../lib/commands";
import { SearchIcon } from "../icons";
import GroupIcon from "../groups/GroupIcon";

interface CommandPaletteProps {
  commands: Command[];
  onClose: () => void;
}

const SECTION_TITLES: Record<Command["kind"], string> = {
  channel: "Canais de voz",
  constellation: "Constelações",
  action: "Ações",
};

/** Paleta de comandos (Ctrl+K): digite para achar um canal, uma constelação ou uma ação e aperte Enter. */
export default function CommandPalette({ commands, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const { close, state } = useClosing(onClose);

  const results = useMemo(() => filterCommands(commands, query), [commands, query]);
  // Com a lista menor depois de digitar, o item ativo nunca fica fora dela.
  const activeIndex = Math.min(active, Math.max(results.length - 1, 0));

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, results]);

  function run(command: Command | undefined) {
    if (!command || command.disabled) return;
    // Fecha antes: a ação pode abrir outra janela por cima. A ação roda na hora; a janela só termina de sumir (fade).
    close();
    command.run();
  }

  function handleKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(results.length === 0 ? 0 : (activeIndex + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(results.length === 0 ? 0 : (activeIndex - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(results[activeIndex]);
    }
  }

  // Sem busca, mostramos os títulos de seção; com busca, a ordem é por relevância e os títulos atrapalhariam.
  const showSections = query.trim() === "";

  return (
    <div data-state={state} className="ui-backdrop fixed inset-0 z-50 flex items-start justify-center bg-surface-900/75 p-4 pt-[10vh]" onClick={close}>
      <div
        data-state={state}
        role="dialog"
        aria-modal="true"
        aria-label="Buscar e comandos"
        onClick={(e) => e.stopPropagation()}
        className="ui-dialog w-full max-w-lg overflow-hidden rounded-2xl bg-surface-700 panel"
      >
        <div className="flex items-center gap-3 border-b border-surface-600 px-4 py-3">
          <SearchIcon className="h-5 w-5 shrink-0 text-gray-400" />
          <input
            type="text"
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={results[activeIndex] ? `${listId}-${activeIndex}` : undefined}
            aria-label="Buscar canal, constelação ou ação"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Buscar canal, constelação ou ação..."
            className="min-w-0 flex-1 bg-transparent text-base text-white placeholder-gray-500 outline-none"
          />
          <kbd className="shrink-0 rounded bg-surface-900 px-1.5 py-0.5 font-sans text-[11px] text-gray-400">Esc</kbd>
        </div>

        <ul id={listId} ref={listRef} role="listbox" aria-label="Resultados" className="max-h-[50vh] overflow-y-auto p-2">
          {results.length === 0 && <li className="px-3 py-6 text-center text-sm text-gray-400">Nada encontrado para "{query.trim()}".</li>}

          {results.map((command, index) => {
            const selected = index === activeIndex;
            const startsSection = showSections && (index === 0 || results[index - 1].kind !== command.kind);
            return (
              <li key={command.id} role="presentation">
                {startsSection && (
                  <h3 className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-gray-400">{SECTION_TITLES[command.kind]}</h3>
                )}
                <div
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={selected}
                  aria-disabled={command.disabled || undefined}
                  onMouseMove={() => setActive(index)}
                  onClick={() => run(command)}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${selected ? "bg-surface-600" : ""} ${command.disabled ? "cursor-default opacity-60" : ""}`}
                >
                  {command.glyphSeed ? (
                    <GroupIcon groupId={command.glyphSeed} icon={command.glyphIcon} glyphClassName="h-6 w-6 shrink-0 text-accent-hover" boxClassName="h-7 w-7" />
                  ) : (
                    <span className="h-6 w-6 shrink-0 text-center text-lg leading-6 text-gray-400" aria-hidden="true">
                      ✦
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{command.title}</span>
                    {command.subtitle && <span className="block truncate text-xs text-gray-400">{command.subtitle}</span>}
                  </span>
                  {selected && !command.disabled && <kbd className="shrink-0 rounded bg-surface-900 px-1.5 py-0.5 font-sans text-[11px] text-gray-400">Enter</kbd>}
                </div>
              </li>
            );
          })}
        </ul>

        <p className="border-t border-surface-600 px-4 py-2 text-xs text-gray-400">↑ ↓ para escolher · Enter para abrir · Esc para fechar</p>
      </div>
    </div>
  );
}
