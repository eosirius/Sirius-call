import { useClosing } from "../../hooks/useClosing";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { useGlobalSearch } from "../../hooks/useGlobalSearch";
import type { SearchChannelHit, SearchMessageHit, SearchPersonHit, SearchRoleHit, SearchThreadHit } from "../../lib/api";
import { formatMessageTime } from "../../lib/chat/format";
import { filterCommands, normalizeText, type Command } from "../../lib/commands";
import { loadRecents, recentCommands, rememberCommand } from "../../lib/commandRecents";
import { roleDotClass, roleTextClass } from "../../lib/roles";
import Avatar from "../Avatar";
import { HashIcon, SearchIcon, ThreadIcon } from "../icons";
import GroupIcon from "../groups/GroupIcon";

/** O que fazer quando a pessoa escolhe um resultado da busca no servidor. Sem isto, só os comandos locais aparecem. */
export interface SearchHandlers {
  openMessage: (hit: SearchMessageHit) => void;
  openThread: (hit: SearchThreadHit) => void;
  openChannel: (hit: SearchChannelHit) => void;
  openPerson: (hit: SearchPersonHit) => void;
  openRole: (hit: SearchRoleHit) => void;
}

interface CommandPaletteProps {
  /** O que já vem escrito na busca (ex.: `em:geral ` ao buscar só num canal). */
  initialQuery?: string;
  commands: Command[];
  search?: SearchHandlers;
  onClose: () => void;
}

const SECTION_TITLES: Record<Command["kind"], string> = {
  channel: "Canais de voz",
  constellation: "Constelações",
  action: "Ações",
};

/** Uma linha da lista: um comando local ou um resultado da busca no servidor. */
interface Row {
  id: string;
  /** Título da seção que começa nesta linha (null = continua a anterior ou não tem título). */
  section: string | null;
  title: ReactNode;
  subtitle?: string;
  disabled?: boolean;
  leading: ReactNode;
  run: () => void;
}

/** O texto com o trecho achado em destaque (a conta ignora acento e maiúscula; se o tamanho muda ao dobrar, não destaca). */
function highlight(text: string, query: string): ReactNode {
  const needle = normalizeText(query.replace(/\s+/g, " ").trim());
  const folded = normalizeText(text);
  const at = needle && folded.length === text.length ? folded.indexOf(needle) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <span className="font-semibold text-accent-hover">{text.slice(at, at + needle.length)}</span>
      {text.slice(at + needle.length)}
    </>
  );
}

const iconBox = "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-800 text-gray-300";

/** Paleta de comandos e busca (Ctrl+K): comandos e canais na hora; com 2 letras ou mais, também mensagens, pessoas, canais de texto e cargos. */
export default function CommandPalette({ commands, search, onClose, initialQuery = "" }: CommandPaletteProps) {
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const { close, state } = useClosing(onClose);
  const remote = useGlobalSearch(query, search !== undefined);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const found = filterCommands(commands, query);
    const searching = query.trim() !== "";
    // Sem digitar nada: os últimos comandos usados vêm primeiro, numa seção "Recentes".
    const recent = searching ? [] : recentCommands(found, loadRecents());
    const recentIds = new Set(recent.map((c) => c.id));
    const localHits = searching ? found : [...recent, ...found.filter((c) => !recentIds.has(c.id))];
    localHits.forEach((command, i) => {
      const prev = localHits[i - 1];
      const section = searching
        ? null
        : i < recent.length
          ? i === 0
            ? "Recentes"
            : null
          : i === recent.length || prev.kind !== command.kind
            ? SECTION_TITLES[command.kind]
            : null;
      out.push({
        id: command.id,
        section,
        title: command.title,
        subtitle: command.subtitle,
        disabled: command.disabled,
        leading: command.glyphSeed ? (
          <GroupIcon groupId={command.glyphSeed} icon={command.glyphIcon} glyphClassName="h-6 w-6 shrink-0 text-accent-hover" boxClassName="h-7 w-7" />
        ) : (
          <span className="h-6 w-6 shrink-0 text-center text-lg leading-6 text-gray-400" aria-hidden="true">
            ✦
          </span>
        ),
        run: command.run,
      });
    });

    const result = remote.result;
    if (search && result) {
      const have = new Set(localHits.map((c) => c.id));
      const q = result.query;
      result.messages.forEach((hit, i) =>
        out.push({
          id: `msg:${hit.channelId}:${hit.id}`,
          section: i === 0 ? "Mensagens" : null,
          title: highlight(hit.snippet, q),
          subtitle: `${hit.authorName} · ${hit.direct ? `conversa com ${hit.channelName}` : hit.threadTitle ? `tópico ${hit.threadTitle} · # ${hit.channelName} · ${hit.groupName ?? ""}` : `# ${hit.channelName} · ${hit.groupName ?? ""}`} · ${formatMessageTime(hit.createdAt)}`,
          leading: <Avatar avatar={hit.avatar} name={hit.authorName} className="h-7 w-7 text-xs" />,
          run: () => search.openMessage(hit),
        })
      );
      (result.threads ?? []).forEach((hit, i) =>
        out.push({
          id: `thread:${hit.channelId}:${hit.id}`,
          section: i === 0 ? "Tópicos" : null,
          title: highlight(hit.title, q),
          subtitle: `# ${hit.channelName} · ${hit.groupName} · ${hit.replies === 1 ? "1 resposta" : `${hit.replies} respostas`}${hit.archived ? " · arquivado" : ""}`,
          leading: (
            <span className={iconBox}>
              <ThreadIcon className="h-4 w-4" />
            </span>
          ),
          run: () => search.openThread(hit),
        })
      );
      const people = result.people.filter((p) => !have.has(`dm:${p.id}`));
      people.forEach((hit, i) =>
        out.push({
          id: `person:${hit.id}`,
          section: i === 0 ? "Pessoas" : null,
          title: highlight(hit.name, q),
          subtitle: hit.groupName ? `${hit.friend ? "Amigo · " : ""}${hit.groupName}` : "Amigo",
          leading: <Avatar avatar={hit.avatar} name={hit.name} className="h-7 w-7 text-xs" />,
          run: () => search.openPerson(hit),
        })
      );
      const channels = result.channels.filter((c) => !have.has(`chat:${c.channelId}`));
      channels.forEach((hit, i) =>
        out.push({
          id: `chan:${hit.channelId}`,
          section: i === 0 ? "Chats de texto" : null,
          title: highlight(hit.name, q),
          subtitle: `${hit.groupName} · mensagens de texto`,
          leading: (
            <span className={iconBox}>
              <HashIcon className="h-4 w-4" />
            </span>
          ),
          run: () => search.openChannel(hit),
        })
      );
      result.roles.forEach((hit, i) =>
        out.push({
          id: `role:${hit.groupId}:${hit.roleId}`,
          section: i === 0 ? "Cargos" : null,
          title: (
            <span className={roleTextClass(hit.color)}>
              {hit.icon ? `${hit.icon} ` : ""}
              {highlight(hit.name, q)}
            </span>
          ),
          subtitle: `Cargo · ${hit.groupName}`,
          leading: (
            <span className={iconBox}>
              <span aria-hidden="true" className={`h-3 w-3 rounded-full ${roleDotClass(hit.color)}`} />
            </span>
          ),
          run: () => search.openRole(hit),
        })
      );
    }
    return out;
  }, [commands, query, remote.result, search]);

  // Com a lista menor depois de digitar, o item ativo nunca fica fora dela.
  const activeIndex = Math.min(active, Math.max(rows.length - 1, 0));

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, rows]);

  function run(row: Row | undefined) {
    if (!row || row.disabled) return;
    // Fecha antes: a ação pode abrir outra janela por cima. A ação roda na hora; a janela só termina de sumir (fade).
    close();
    if (commands.some((c) => c.id === row.id)) rememberCommand(row.id);
    row.run();
  }

  function handleKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(rows.length === 0 ? 0 : (activeIndex + 1) % rows.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(rows.length === 0 ? 0 : (activeIndex - 1 + rows.length) % rows.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(rows[activeIndex]);
    }
  }

  const waiting = !remote.idle && remote.loading;
  const placeholder = search ? "Buscar mensagens, pessoas, canais ou ações..." : "Buscar canal, constelação ou ação...";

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
            aria-activedescendant={rows[activeIndex] ? `${listId}-${activeIndex}` : undefined}
            aria-label={placeholder.replace("...", "")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="min-w-0 flex-1 bg-transparent text-base text-ink placeholder-gray-500 outline-none"
          />
          <kbd className="shrink-0 rounded bg-surface-900 px-1.5 py-0.5 font-sans text-[11px] text-gray-400">Esc</kbd>
        </div>

        <ul id={listId} ref={listRef} role="listbox" aria-label="Resultados" aria-busy={waiting} className="max-h-[50vh] overflow-y-auto p-2">
          {rows.length === 0 && !waiting && <li className="px-3 py-6 text-center text-sm text-gray-400">Nada encontrado para "{query.trim()}".</li>}
          {rows.length === 0 && waiting && <li className="px-3 py-6 text-center text-sm text-gray-400">Buscando...</li>}

          {rows.map((row, index) => {
            const selected = index === activeIndex;
            return (
              <li key={row.id} role="presentation">
                {row.section && <h3 className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-gray-400">{row.section}</h3>}
                <div
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={selected}
                  aria-disabled={row.disabled || undefined}
                  onMouseMove={() => setActive(index)}
                  onClick={() => run(row)}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${selected ? "bg-surface-600" : ""} ${row.disabled ? "cursor-default opacity-60" : ""}`}
                >
                  {row.leading}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{row.title}</span>
                    {row.subtitle && <span className="block truncate text-xs text-gray-400">{row.subtitle}</span>}
                  </span>
                  {selected && !row.disabled && <kbd className="shrink-0 rounded bg-surface-900 px-1.5 py-0.5 font-sans text-[11px] text-gray-400">Enter</kbd>}
                </div>
              </li>
            );
          })}
        </ul>

        <p role="status" className="border-t border-surface-600 px-4 py-2 text-xs text-gray-400">
          {remote.error ? (
            <span className="text-red-400">{remote.error}</span>
          ) : waiting && rows.length > 0 ? (
            "Buscando mensagens e pessoas..."
          ) : (
            `↑ ↓ escolher · Enter abrir · Esc fechar${search ? " · mensagens a partir de 2 letras · filtros: de:nome em:canal depois:2026-12-01 tem:link" : ""}`
          )}
        </p>
      </div>
    </div>
  );
}
