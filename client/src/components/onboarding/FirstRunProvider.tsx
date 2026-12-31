import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { FirstRunContext, type FirstRunValue } from "../../contexts/firstRunContext";
import { isFirstRunDone, markFirstRunDone, TUTORIAL_STEPS, type FirstRunAction } from "../../lib/onboarding/firstRun";
import type { AuthUser } from "../../lib/api";

const FirstRunTutorial = lazy(() => import("./FirstRunTutorial"));

/**
 * Detecta o primeiro uso (neste navegador, por pessoa) e mostra o tutorial de 5 passos. Fica acima do app logado: o tutorial
 * é uma janela por cima de tudo e os botões dos passos pedem ao AppFrame (`pendingAction`) para abrir a janela certa.
 */
export default function FirstRunProvider({ user, children }: { user: AuthUser; children: ReactNode }) {
  const [active, setActive] = useState(() => !isFirstRunDone(user.id));
  const [minimized, setMinimized] = useState(false);
  const [step, setStep] = useState(0);
  const [pendingAction, setPendingAction] = useState<FirstRunAction | null>(null);

  // Troca de pessoa no mesmo navegador: reavalia.
  useEffect(() => {
    setActive(!isFirstRunDone(user.id));
    setMinimized(false);
    setStep(0);
    setPendingAction(null);
  }, [user.id]);

  const steps = useMemo(() => TUTORIAL_STEPS.filter((s) => !s.accountOnly || user.kind === "user"), [user.kind]);

  const finish = useCallback(() => {
    markFirstRunDone(user.id);
    setActive(false);
    setMinimized(false);
  }, [user.id]);

  const runAction = useCallback(
    (action: FirstRunAction) => {
      setPendingAction(action);
      // Minimiza e já deixa o próximo passo pronto: ao voltar pelo botão flutuante a pessoa continua de onde parou.
      setStep((current) => Math.min(current + 1, steps.length - 1));
      setMinimized(true);
    },
    [steps.length]
  );

  const value = useMemo<FirstRunValue>(
    () => ({
      active,
      visible: active && !minimized,
      pendingAction,
      consumeAction: () => setPendingAction(null),
      restart: () => {
        setStep(0);
        setMinimized(false);
        setActive(true);
      },
    }),
    [active, minimized, pendingAction]
  );

  return (
    <FirstRunContext.Provider value={value}>
      {children}
      {active && (
        <Suspense fallback={null}>
          <FirstRunTutorial
            steps={steps}
            step={step}
            minimized={minimized}
            onStep={setStep}
            onAction={runAction}
            onResume={() => setMinimized(false)}
            onFinish={finish}
          />
        </Suspense>
      )}
    </FirstRunContext.Provider>
  );
}
