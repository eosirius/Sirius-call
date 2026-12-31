import { useEffect, useId, useRef } from "react";
import { useClosing } from "../../hooks/useClosing";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import type { FirstRunAction, TutorialStep } from "../../lib/onboarding/firstRun";
import { SkipIcon, TutorialIcon, WelcomeIcon } from "../icons";

interface FirstRunTutorialProps {
  steps: TutorialStep[];
  step: number;
  minimized: boolean;
  onStep: (index: number) => void;
  onAction: (action: FirstRunAction) => void;
  onResume: () => void;
  onFinish: () => void;
}

/** O tutorial de primeiro uso: um passo por vez, "Pular" sempre à vista e pontinhos de progresso. */
export default function FirstRunTutorial(props: FirstRunTutorialProps) {
  if (props.minimized) {
    return (
      <button
        type="button"
        onClick={props.onResume}
        className="ui-fade fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-surface-900 shadow-lg outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink"
      >
        <TutorialIcon className="h-4 w-4" />
        Continuar tutorial ({Math.min(props.step + 1, props.steps.length)}/{props.steps.length})
      </button>
    );
  }
  return <TutorialDialog {...props} />;
}

function TutorialDialog({ steps, step, onStep, onAction, onFinish }: FirstRunTutorialProps) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const { close, state } = useClosing(onFinish);
  useFocusTrap(ref);

  const current = steps[Math.min(step, steps.length - 1)];
  const last = step >= steps.length - 1;

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") close(); // Esc = pular
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [close]);

  return (
    <div data-state={state} className="ui-backdrop fixed inset-0 z-50 flex items-center justify-center bg-surface-900/75 p-4">
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-state={state}
        className="ui-dialog panel relative w-full max-w-md rounded-2xl bg-surface-700 p-6 outline-none"
      >
        <button
          type="button"
          onClick={close}
          className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-gray-400 outline-none transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
        >
          Pular
          <SkipIcon className="h-3.5 w-3.5" />
        </button>

        <div key={current.id} className="ui-fade space-y-4 pt-4 text-center">
          <span aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/15 text-accent">
            <WelcomeIcon className="h-8 w-8" />
          </span>
          <h2 id={titleId} className="text-lg font-semibold">
            {current.title}
          </h2>
          <p className="text-sm text-gray-300">{current.body}</p>
          {current.actions.length > 0 && (
            <div className="flex flex-wrap justify-center gap-2">
              {current.actions.map((a) => (
                <button
                  key={a.action}
                  type="button"
                  onClick={() => onAction(a.action)}
                  className="rounded-lg bg-surface-600 px-3 py-1.5 text-sm font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center justify-between">
          <ol className="flex items-center gap-1.5" aria-label={`Passo ${step + 1} de ${steps.length}`}>
            {steps.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => onStep(i)}
                  aria-label={`Ir para o passo ${i + 1}`}
                  aria-current={i === step ? "step" : undefined}
                  className={`h-2 rounded-full outline-none transition-all focus-visible:ring-2 focus-visible:ring-accent ${i === step ? "w-5 bg-accent" : "w-2 bg-surface-600 hover:bg-gray-500"}`}
                />
              </li>
            ))}
          </ol>
          <div className="flex gap-2">
            {step > 0 && (
              <button type="button" onClick={() => onStep(step - 1)} className="rounded-lg bg-surface-600 px-3 py-1.5 text-sm font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent">
                Voltar
              </button>
            )}
            <button
              type="button"
              onClick={() => (last ? close() : onStep(step + 1))}
              className="rounded-lg bg-accent px-4 py-1.5 text-sm font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink"
            >
              {last ? "Começar" : "Próximo"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
