import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useFirstRun } from "../hooks/useFirstRun";
import { isFirstRunDone } from "../lib/onboarding/firstRun";
import { LATEST_WHATS_NEW } from "../lib/whatsNew/entries";
import { decideWhatsNew, markSeen, readSeen } from "../lib/whatsNew/seen";

const WhatsNewDialog = lazy(() => import("./WhatsNewDialog"));

/**
 * Abre a janela de novidades sozinha, uma vez por novidade. A decisão é tomada UMA vez, quando o app abre: quem é novo no app só tem
 * a novidade marcada como vista (o tutorial já o apresenta, e terminar o tutorial depois não faz a janela aparecer). Quem já usava o
 * app espera o tutorial sair da tela e não vê a janela no meio de uma chamada (ela vem quando a chamada acabar).
 */
export default function WhatsNewController({ userId, inCall }: { userId: string; inCall: boolean }) {
  const firstRun = useFirstRun();
  const decision = useRef(decideWhatsNew(readSeen(userId), LATEST_WHATS_NEW.id, isFirstRunDone(userId)));
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (decision.current === "mark") {
      markSeen(userId, LATEST_WHATS_NEW.id);
      decision.current = "none";
    }
  }, [userId]);

  useEffect(() => {
    if (decision.current !== "show" || inCall || firstRun.visible) return;
    decision.current = "none";
    setOpen(true);
  }, [inCall, firstRun.visible]);

  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <WhatsNewDialog
        onClose={() => {
          markSeen(userId, LATEST_WHATS_NEW.id);
          setOpen(false);
        }}
      />
    </Suspense>
  );
}
