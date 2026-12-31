/** A lista que aparece ao digitar ":palavra" na caixa do chat. Quem controla o teclado (setas, Enter, Esc) é o ChatPanel. */
export default function EmojiSuggest({ emojis, query, active, onPick, onHover }: { emojis: string[]; query: string; active: number; onPick: (emoji: string) => void; onHover: (index: number) => void }) {
  return (
    <ul id="emoji-list" role="listbox" aria-label="Emojis" className="panel max-h-52 w-60 overflow-y-auto rounded-xl bg-surface-700 p-1">
      {emojis.map((emoji, i) => (
        <li key={emoji} role="option" aria-selected={i === active}>
          <button
            type="button"
            // mousedown (e não click) para não tirar o foco da caixa de texto antes de escolher.
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(emoji);
            }}
            onMouseEnter={() => onHover(i)}
            className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm outline-none ${i === active ? "bg-accent/20 text-ink" : "text-gray-200"}`}
          >
            <span className="text-lg leading-none">{emoji}</span>
            <span className="truncate text-gray-400">:{query}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
