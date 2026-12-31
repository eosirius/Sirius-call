import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { AchievementUnlock } from "../../lib/api";
import { rewardLabel } from "../../lib/achievements/rewards";
import { playSound } from "../../lib/sounds/engine";
import { WelcomeIcon } from "../icons";

const SHOW_MS = 6000;
const PIECES = 18;
/** Cores do confete: classes do tema e da paleta do Tailwind (nada de hex fixo). */
const COLORS = ["bg-accent", "bg-speaking", "bg-amber-300", "bg-pink-400", "bg-sky-300", "bg-violet-400"];

/** Pedaços do confete: posição e giro fixos por índice (sem sorteio, para não mudar a cada desenho). */
const CONFETTI = Array.from({ length: PIECES }, (_, i) => {
  const side = i % 2 === 0 ? 1 : -1;
  const spread = 40 + ((i * 37) % 130);
  return {
    color: COLORS[i % COLORS.length],
    x: side * spread,
    up: -(50 + ((i * 29) % 70)),
    down: 40 + ((i * 17) % 60),
    rot: side * (180 + ((i * 53) % 360)),
    delay: (i % 6) * 0.04,
  };
});

interface AchievementToastProps {
  unlock: AchievementUnlock;
  /** Quantas conquistas esperam depois desta. */
  remaining: number;
  onDone: () => void;
}

/**
 * Aviso de conquista: cartão no alto do centro, com som, confete de CSS e as recompensas. Some sozinho em 6 s (parado enquanto
 * o mouse ou o foco estão nele). `role="status"` + `aria-live="polite"`: o leitor de tela anuncia sem interromper.
 */
export default function AchievementToast({ unlock, remaining, onDone }: AchievementToastProps) {
  const [paused, setPaused] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // O som toca uma vez, quando este cartão aparece.
  useEffect(() => {
    playSound("achievementUnlocked");
  }, []);

  useEffect(() => {
    if (paused || leaving) return;
    timer.current = setTimeout(() => setLeaving(true), SHOW_MS);
    return () => clearTimeout(timer.current);
  }, [paused, leaving]);

  // Saída: um fade curto e só então tira da fila (assim o próximo cartão entra depois).
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(onDone, 200);
    return () => clearTimeout(t);
  }, [leaving, onDone]);

  function openCollection() {
    window.dispatchEvent(new CustomEvent("sirius:open-settings", { detail: "collection" }));
    setLeaving(true);
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex justify-center px-3">
      <div
        role="status"
        aria-live="polite"
        data-state={leaving ? "closed" : "open"}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
        className={`ui-drop pointer-events-auto relative w-full max-w-sm overflow-hidden rounded-2xl bg-surface-700 p-4 shadow-lg ring-1 ring-accent/60 transition-opacity duration-200 ${leaving ? "opacity-0" : "opacity-100"}`}
      >
        <span className="ach-shine ach-anim" aria-hidden="true" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-full">
          {CONFETTI.map((p, i) => (
            <span
              key={i}
              className={`ach-piece ach-anim ${p.color}`}
              style={{ "--ach-x": `${p.x}px`, "--ach-up": `${p.up}px`, "--ach-down": `${p.down}px`, "--ach-rot": `${p.rot}deg`, "--ach-delay": `${p.delay}s` } as CSSProperties}
            />
          ))}
        </div>

        <div className="relative flex items-start gap-3">
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/20 text-accent">
            <WelcomeIcon className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-accent">Conquista desbloqueada</p>
            <p className="truncate text-base font-semibold">{unlock.name}</p>
            <p className="text-sm text-gray-300">{unlock.description}</p>
            {unlock.rewards.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {unlock.rewards.map((r) => (
                  <li key={`${r.type}:${r.id}`} className="rounded-full bg-surface-600 px-2 py-0.5 text-[11px] font-medium text-ink">
                    {rewardLabel(r)}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                onClick={openCollection}
                className="rounded-lg bg-accent px-3 py-1 text-xs font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink"
              >
                Ver na Coleção
              </button>
              {remaining > 0 && <span className="text-xs text-gray-400">+{remaining} esperando</span>}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLeaving(true)}
            aria-label="Fechar aviso de conquista"
            className="-mr-1 -mt-1 rounded px-2 text-xl leading-none text-gray-400 outline-none transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
          >
            ×
          </button>
        </div>
      </div>
    </div>
  );
}
