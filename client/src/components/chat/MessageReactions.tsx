import type { ChatReaction } from "../../lib/api";
import { reactorsLabel } from "../../lib/chat/reactors";

/** Os emojis rápidos do botão de reação (o "+" abre o seletor completo). */
export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🎉"];

/** Os contadores de reação debaixo da mensagem: clicar liga ou desliga a sua. */
export default function MessageReactions({
  reactions,
  selfId,
  align,
  onToggle,
  nameOf,
  onInspect,
}: {
  reactions: ChatReaction[];
  selfId: string;
  align: "start" | "end";
  onToggle: (emoji: string, on: boolean) => void;
  /** O nome de quem reagiu (null = não sei). Ausente: a dica diz só "N pessoas". */
  nameOf?: (id: string) => string | null;
  /** Chamado quando o mouse ou o foco chega numa reação: o lugar de carregar a lista de nomes. */
  onInspect?: () => void;
}) {
  if (reactions.length === 0) return null;
  return (
    <ul aria-label="Reações" className={`mt-1 flex flex-wrap gap-1 ${align === "end" ? "justify-end" : ""}`}>
      {reactions.map((r) => {
        const mine = r.users.includes(selfId);
        return (
          <li key={r.emoji}>
            <button
              type="button"
              aria-pressed={mine}
              aria-label={`${r.emoji} ${r.users.length} ${r.users.length === 1 ? "reação" : "reações"}${mine ? ", incluindo a sua" : ""}`}
              title={reactorsLabel(r.emoji, r.users, selfId, nameOf ?? (() => null))}
              onMouseEnter={onInspect}
              onFocus={onInspect}
              onClick={() => onToggle(r.emoji, !mine)}
              className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
                mine ? "border-accent/60 bg-accent/15 text-accent-hover" : "border-surface-600 bg-surface-700 text-gray-200 hover:border-gray-400"
              }`}
            >
              <span className="text-base leading-none">{r.emoji}</span>
              <span className="text-xs font-semibold tabular-nums">{r.users.length}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
