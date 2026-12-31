import { useMemo, useState } from "react";
import { useChat } from "../../hooks/useChat";
import { closeChatPoll, voteChatPoll, type ChatMessage, type PollView } from "../../lib/api";
import ConfirmButton from "../groups/ConfirmButton";

interface PollMessageProps {
  message: ChatMessage;
  poll: PollView;
  selfId: string;
  /** Quem criou a enquete ou quem modera o canal pode encerrar. */
  canClose: boolean;
  /** Pode votar (cargo permite e não está em timeout; quem decide de verdade é o servidor). */
  canVote: boolean;
}

/** As minhas escolhas: as que o servidor mandou ou, numa enquete aberta, as que aparecem na lista de quem votou. */
function myChoices(poll: PollView, selfId: string): string[] {
  if (poll.mine) return poll.mine;
  return poll.options.filter((o) => o.voters?.some((v) => v.id === selfId)).map((o) => o.id);
}

const percent = (votes: number, total: number): number => (total > 0 ? Math.round((votes / total) * 100) : 0);

/** "Ana, Bia e mais 2" (só nas enquetes abertas ao público). */
function voterLine(voters: { name: string }[], votes: number): string {
  const names = voters.slice(0, 3).map((v) => v.name);
  const rest = votes - names.length;
  return rest > 0 ? `${names.join(", ")} e mais ${rest}` : names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : (names[0] ?? "");
}

/**
 * A enquete dentro do chat: uma barra por opção (largura por transform, sem animar), voto por clique (clicar de novo tira o voto)
 * e, para quem criou ou modera, "Encerrar". Os números chegam ao vivo pelo ChatStore; a minha escolha fica guardada lá.
 */
export default function PollMessage({ message, poll, selfId, canClose, canVote }: PollMessageProps) {
  const { store } = useChat();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mine = useMemo(() => myChoices(poll, selfId), [poll, selfId]);
  const top = Math.max(0, ...poll.options.map((o) => o.votes));
  const locked = poll.closed || !canVote;

  async function vote(optionId: string) {
    if (busy || locked) return;
    setBusy(optionId);
    setError(null);
    try {
      const result = await voteChatPoll(message.channelId, message.id, optionId, !mine.includes(optionId));
      store.setPoll(message.channelId, message.id, result.poll, result.mine);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível votar.");
    } finally {
      setBusy(null);
    }
  }

  async function close() {
    setError(null);
    try {
      const result = await closeChatPoll(message.channelId, message.id);
      store.setPoll(message.channelId, message.id, result.poll, result.mine);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível encerrar a enquete.");
    }
  }

  const summary = poll.options.map((o) => `${o.text}: ${o.votes} ${o.votes === 1 ? "voto" : "votos"} (${percent(o.votes, poll.voterCount)}%)`).join("; ");

  return (
    <section aria-label={`Enquete: ${poll.question}`} className="w-[min(22rem,85vw)] max-w-full rounded-2xl bg-surface-700 p-3 ring-1 ring-surface-600">
      <h3 className="break-words text-sm font-semibold text-ink">
        <span aria-hidden="true">📊 </span>
        {poll.question}
      </h3>
      <p className="mt-0.5 text-[11px] text-gray-400">
        {[poll.multiple ? "Escolha uma ou mais" : "Escolha uma", poll.anonymous ? "voto secreto" : null].filter(Boolean).join(" · ")}
      </p>
      <ul className="mt-2 space-y-1.5">
        {poll.options.map((option) => {
          const selected = mine.includes(option.id);
          const pct = percent(option.votes, poll.voterCount);
          const leading = poll.closed && option.votes > 0 && option.votes === top;
          return (
            <li key={option.id}>
              <button
                type="button"
                aria-pressed={selected}
                aria-label={`${option.text}: ${option.votes} ${option.votes === 1 ? "voto" : "votos"}, ${pct}%${selected ? ", seu voto" : ""}`}
                aria-disabled={locked}
                onClick={() => void vote(option.id)}
                className={`relative block w-full overflow-hidden rounded-lg bg-surface-800 text-left outline-none ring-1 transition focus-visible:ring-2 focus-visible:ring-accent ${
                  selected ? "ring-accent" : "ring-surface-600"
                } ${locked ? "cursor-default" : "hover:ring-accent/70"}`}
              >
                {/* A barra cresce pelo transform (nunca pela largura): custo mínimo e sem animação. */}
                <span aria-hidden="true" className="absolute inset-0 origin-left bg-accent/25" style={{ transform: `scaleX(${pct / 100})` }} />
                <span className="relative flex items-center gap-2 px-2.5 py-1.5 text-sm">
                  <span aria-hidden="true" className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] ring-1 ${selected ? "bg-accent text-surface-900 ring-accent" : "ring-gray-500"}`}>
                    {selected ? "✓" : ""}
                  </span>
                  <span className={`min-w-0 flex-1 break-words ${leading || selected ? "font-semibold text-ink" : "text-gray-200"}`}>{option.text}</span>
                  <span className="shrink-0 text-xs tabular-nums text-gray-300">
                    {option.votes} · {pct}%
                  </span>
                </span>
              </button>
              {option.voters && option.voters.length > 0 && <p className="mt-0.5 truncate px-1 text-[11px] text-gray-400">{voterLine(option.voters, option.votes)}</p>}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-gray-400">
        <span>
          {poll.voterCount} {poll.voterCount === 1 ? "pessoa votou" : "pessoas votaram"}
        </span>
        {poll.closed && <span className="rounded bg-surface-600 px-1.5 py-0.5 font-semibold text-gray-200">Encerrada</span>}
        {!poll.closed && canClose && <ConfirmButton label="Encerrar" confirmLabel="Encerrar mesmo?" onConfirm={() => void close()} />}
      </p>
      {/* Quem usa leitor de tela ouve o resultado novo sem perder o lugar. */}
      <p aria-live="polite" className="sr-only">
        {summary}
        {poll.closed ? ". Enquete encerrada." : ""}
      </p>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}
