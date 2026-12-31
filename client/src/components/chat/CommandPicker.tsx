import type { SlashCommand } from "../../lib/chat/commands";

/** A lista que aparece ao digitar "/" no começo da caixa do chat. Quem controla o teclado é o ChatPanel. */
export default function CommandPicker({
  commands,
  active,
  onPick,
  onHover,
}: {
  commands: SlashCommand[];
  active: number;
  onPick: (command: SlashCommand) => void;
  onHover: (index: number) => void;
}) {
  return (
    <ul id="command-list" role="listbox" aria-label="Comandos" className="panel max-h-60 w-72 overflow-y-auto rounded-xl bg-surface-700 p-1">
      {commands.map((c, i) => (
        <li key={c.name} role="option" aria-selected={i === active}>
          <button
            type="button"
            // mousedown (e não click) para não tirar o foco da caixa de texto antes de escolher.
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(c);
            }}
            onMouseEnter={() => onHover(i)}
            className={`flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left outline-none ${i === active ? "bg-accent/20 text-ink" : "text-gray-200"}`}
          >
            <span className="truncate text-sm font-semibold">{c.usage}</span>
            <span className="line-clamp-2 text-xs text-gray-400">{c.description}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
