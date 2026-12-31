import { useState } from "react";
import { clearMemberTimeout, setMemberTimeout, type GroupMember } from "../../lib/api";
import { formatRemaining, TIMEOUT_CHOICES, TIMEOUT_CUSTOM, formatSpan } from "../../lib/moderation";
import { ClockIcon } from "../icons";
import Presence from "../Presence";
import { useNow } from "../../hooks/useNow";

interface TimeoutControlProps {
  groupId: string;
  member: GroupMember;
  /** Termina a ação (a tela recarrega a lista) e mostra o aviso. */
  onDone: (message: string) => void;
  onError: (error: unknown) => void;
}

const smallButton =
  "rounded-lg bg-surface-600 px-2.5 py-1 text-xs font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-wait disabled:opacity-60";

/** O "⏱ 3 min 42 s" ao lado do nome de quem está em timeout (o relógio só corre enquanto o selo está na tela). */
export function TimeoutBadge({ until, className = "" }: { until: number | null; className?: string }) {
  // Sem timeout não assina o relógio do app (a lista tem uma linha por pessoa).
  if (until === null || until <= Date.now()) return null;
  return <TimeoutCountdown until={until} className={className} />;
}

function TimeoutCountdown({ until, className }: { until: number; className: string }) {
  const now = useNow();
  const left = until - Math.max(now, Date.now());
  if (left <= 0) return null;
  const text = formatRemaining(left);
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-300/15 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-amber-300 ${className}`} title="Em timeout">
      <ClockIcon className="h-3 w-3" />
      <span aria-hidden="true" className="tabular-nums">{text}</span>
      <span className="sr-only">Em timeout, faltam {text}</span>
    </span>
  );
}

/**
 * Botão "Timeout…" de uma pessoa (o servidor confere permissão e nível de novo). Durações de mais de 1 hora pedem
 * um segundo clique. Quem já está em timeout ganha "Encerrar timeout".
 */
export default function TimeoutControl({ groupId, member, onDone, onError }: TimeoutControlProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState<number | null>(null);
  const [minutes, setMinutes] = useState("");
  const [reason, setReason] = useState("");
  const now = useNow();
  const active = member.timeoutUntil !== null && member.timeoutUntil > Math.max(now, Date.now());

  async function apply(ms: number) {
    setBusy(true);
    try {
      await setMemberTimeout(groupId, member.id, ms, reason.trim() || undefined);
      setOpen(false);
      setArmed(null);
      setReason("");
      setMinutes("");
      onDone(`${member.name} em timeout por ${formatSpan(ms)}.`);
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  }

  async function end() {
    setBusy(true);
    try {
      await clearMemberTimeout(groupId, member.id);
      onDone(`Timeout de ${member.name} encerrado.`);
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  }

  function pick(ms: number, confirm: boolean) {
    if (confirm && armed !== ms) {
      setArmed(ms);
      return;
    }
    void apply(ms);
  }

  const custom = Number(minutes);
  const customValid = Number.isInteger(custom) && custom >= TIMEOUT_CUSTOM.minMinutes && custom <= TIMEOUT_CUSTOM.maxMinutes;

  return (
    <div className="relative">
      <button
        type="button"
        disabled={busy}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => (active ? void end() : setOpen((v) => !v))}
        className={smallButton}
      >
        {active ? "Encerrar timeout" : "Timeout…"}
      </button>
      <Presence show={open && !active}>
        <div role="group" aria-label={`Timeout para ${member.name}`} className="ui-pop-up absolute right-0 top-full z-30 mt-1 w-56 origin-top-right rounded-xl bg-surface-800 p-2 panel text-xs shadow-lg">
          <p className="mb-1 px-1 font-semibold text-ink">Silenciar por…</p>
          <ul className="space-y-0.5">
            {TIMEOUT_CHOICES.map((c) => (
              <li key={c.ms}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => pick(c.ms, c.confirm)}
                  className={`w-full rounded-lg px-2 py-1 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60 ${armed === c.ms ? "bg-red-500 text-white" : "text-gray-200 hover:bg-surface-600"}`}
                >
                  {armed === c.ms ? `Confirmar ${c.label}?` : c.label}
                </button>
              </li>
            ))}
          </ul>
          <form
            className="mt-2 flex items-center gap-1 border-t border-surface-700 pt-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (customValid) pick(custom * 60_000, custom > 60);
            }}
          >
            <input
              type="number"
              inputMode="numeric"
              min={TIMEOUT_CUSTOM.minMinutes}
              max={TIMEOUT_CUSTOM.maxMinutes}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              aria-label="Duração personalizada em minutos"
              placeholder="minutos"
              className="min-w-0 flex-1 rounded-lg bg-surface-700 px-2 py-1 outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
            <button type="submit" disabled={busy || !customValid} className={smallButton}>
              {custom > 60 && armed === custom * 60_000 ? "Confirmar" : "Aplicar"}
            </button>
          </form>
          <input
            type="text"
            value={reason}
            maxLength={120}
            onChange={(e) => setReason(e.target.value)}
            aria-label="Motivo (opcional)"
            placeholder="Motivo (opcional)"
            className="mt-1.5 w-full rounded-lg bg-surface-700 px-2 py-1 outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
        </div>
      </Presence>
    </div>
  );
}
