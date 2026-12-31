import { useNow } from "../../hooks/useNow";
import { formatRemaining } from "../../lib/moderation";
import { ClockIcon, HourglassIcon } from "../icons";

/** No lugar do campo de mensagem: a pessoa está em timeout. O relógio só corre enquanto este aviso está na tela. */
export function TimeoutNotice({ until }: { until: number }) {
  const now = useNow();
  const left = Math.max(0, until - now);
  return (
    <div className="border-t border-surface-600/60 p-2">
      <div role="status" className="flex items-center justify-center gap-2 rounded-lg bg-surface-800 px-3 py-2 text-center text-sm text-amber-300">
        <ClockIcon className="h-4 w-4 shrink-0" />
        <span>
          Em timeout: faltam <span className="font-semibold tabular-nums">{formatRemaining(left)}</span> para você poder escrever de novo.
        </span>
      </div>
    </div>
  );
}

/**
 * Faixa do modo lento sobre o campo de texto. Com `until` (hora em que pode enviar de novo), mostra a contagem regressiva;
 * o leitor de tela ouve só o começo e o fim da espera (a contagem em si fica escondida dele, senão falaria a cada segundo).
 */
export function SlowmodeNotice({ intervalMs, until }: { intervalMs: number; until: number }) {
  const now = useNow();
  const left = Math.max(0, until - Math.max(now, Date.now()));
  const waiting = left > 0;
  return (
    <p className={`mb-1.5 flex items-center gap-1.5 text-xs ${waiting ? "text-amber-300" : "text-gray-400"}`}>
      <HourglassIcon className="h-3.5 w-3.5 shrink-0" />
      <span aria-hidden="true">{waiting ? `Modo lento: pode enviar em ${formatRemaining(left)}` : `Modo lento: ${formatRemaining(intervalMs)} entre mensagens`}</span>
      <span className="sr-only" aria-live="polite">
        {waiting ? "Modo lento: aguarde para enviar a próxima mensagem." : "Você já pode enviar."}
      </span>
    </p>
  );
}
