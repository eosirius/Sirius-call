import { useState } from "react";
import { useNewVersion } from "../hooks/useNewVersion";

/** Aviso fixo embaixo: "Há uma versão nova". Só aparece depois de um deploy; "Depois" esconde até a página recarregar. */
export default function NewVersionNotice() {
  const available = useNewVersion();
  const [hidden, setHidden] = useState(false);
  if (!available || hidden) return null;
  return (
    <div role="status" className="ui-rise fixed inset-x-0 bottom-4 z-[60] mx-auto flex w-fit max-w-[92vw] items-center gap-3 rounded-xl bg-surface-600 px-4 py-2 text-sm text-ink shadow-lg">
      <span>Há uma versão nova do Sirius-call.</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="rounded bg-accent px-2.5 py-1 text-xs font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink"
      >
        Recarregar
      </button>
      <button type="button" onClick={() => setHidden(true)} className="rounded px-2 py-1 text-xs text-gray-300 outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-accent">
        Depois
      </button>
    </div>
  );
}
