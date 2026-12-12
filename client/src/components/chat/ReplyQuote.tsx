import type { ChatReply } from "../../lib/api";

const KIND_LABEL: Record<ChatReply["kind"], string> = { text: "", photo: "Foto", video: "Vídeo", sticker: "Figurinha" };

/** O texto curto que resume a mensagem respondida. */
export function replySummary(reply: Pick<ChatReply, "preview" | "kind">): string {
  const label = KIND_LABEL[reply.kind];
  if (!reply.preview) return label || "Mensagem";
  return label ? `${label} · ${reply.preview}` : reply.preview;
}

/** A citação no começo de uma resposta: quem escreveu a original e o começo dela. Clicar rola até a original. */
export default function ReplyQuote({ reply, mine, onJump }: { reply: ChatReply; mine: boolean; onJump: (id: number) => void }) {
  return (
    <button
      type="button"
      onClick={() => onJump(reply.id)}
      title="Ir para a mensagem respondida"
      className="mb-1 flex w-full min-w-0 max-w-full flex-col rounded-lg border-l-2 border-accent/70 bg-surface-900/30 px-2 py-1 text-left outline-none transition hover:bg-surface-900/50 focus-visible:ring-2 focus-visible:ring-accent"
    >
      <span className={`truncate text-xs font-semibold ${mine ? "text-accent-hover" : "text-gray-200"}`}>{reply.authorName}</span>
      <span className="truncate text-xs text-gray-400">{replySummary(reply)}</span>
    </button>
  );
}
