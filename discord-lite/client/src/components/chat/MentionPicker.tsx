import type { MentionCandidate } from "../../hooks/useMentionCandidates";
import { roleTextClass } from "../../lib/roles";

/** A lista que aparece ao digitar "@" na caixa do chat. Quem controla o teclado (setas, Enter, Esc) é o ChatPanel. */
export default function MentionPicker({
  candidates,
  active,
  onPick,
  onHover,
}: {
  candidates: MentionCandidate[];
  active: number;
  onPick: (candidate: MentionCandidate) => void;
  onHover: (index: number) => void;
}) {
  return (
    <ul id="mention-list" role="listbox" aria-label="Mencionar alguém" className="panel max-h-52 w-60 overflow-y-auto rounded-xl bg-surface-700 p-1">
      {candidates.map((c, i) => (
        <li key={c.id} role="option" aria-selected={i === active}>
          <button
            type="button"
            // mousedown (e não click) para não tirar o foco da caixa de texto antes de escolher.
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(c);
            }}
            onMouseEnter={() => onHover(i)}
            className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm outline-none ${i === active ? "bg-accent/20 text-ink" : "text-gray-200"}`}
          >
            <span className="text-accent">@</span>
            <span className={`truncate ${c.kind === "role" ? roleTextClass(c.color) : ""}`}>
              {c.icon ? `${c.icon} ` : ""}
              {c.name}
            </span>
            {c.kind === "all" && <span className="ml-auto shrink-0 text-[11px] text-gray-400">todos</span>}
            {c.kind === "role" && <span className="ml-auto shrink-0 text-[11px] text-gray-400">cargo</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
