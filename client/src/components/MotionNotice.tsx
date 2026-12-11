import { useState } from "react";
import { useSettings } from "../hooks/useSettings";
import { markNoticeSeen, noticeSeen, systemWantsReducedMotion } from "../lib/motion/force";

/**
 * Aviso de uma vez só: o sistema está com as animações desligadas (no Windows, "Efeitos de animação"), então banners, molduras
 * e os eventos dos temas (meteoros do Azul, gás da Nebulosa) ficam parados. Deixa a pessoa ligar as animações do app mesmo
 * assim ou só dispensar. Não aparece de novo depois de respondido.
 */
export default function MotionNotice() {
  const { forceMotion, setForceMotion } = useSettings();
  const [open, setOpen] = useState(() => systemWantsReducedMotion() && !noticeSeen());

  if (!open || forceMotion) return null;

  function close() {
    markNoticeSeen();
    setOpen(false);
  }

  return (
    <aside
      role="status"
      className="panel fixed inset-x-0 top-4 z-[60] mx-auto w-[min(34rem,calc(100vw-1.5rem))] rounded-2xl bg-surface-700 p-4 text-sm shadow-lg"
    >
      <p className="font-semibold">As animações do seu sistema estão desligadas</p>
      <p className="mt-1 text-gray-300">
        Por isso os banners, as molduras e os efeitos dos temas (meteoros no Azul, gás na Nebulosa) aparecem parados. Você pode animar só o Sirius-call, ou ligar as animações no
        Windows (Configurações &gt; Acessibilidade &gt; Efeitos visuais &gt; Efeitos de animação).
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setForceMotion(true);
            close();
          }}
          className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent"
        >
          Animar mesmo assim
        </button>
        <button
          type="button"
          onClick={close}
          className="rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent"
        >
          Deixar parado
        </button>
      </div>
      <p className="mt-2 text-xs text-gray-400">Dá para mudar depois em Configurações &gt; Aparência.</p>
    </aside>
  );
}
