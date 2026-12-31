import { useEffect, useState } from "react";
import { getTauriBridge, type UpdateStatus } from "../../lib/desktop";

const secondaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium text-ink outline-none transition hover:bg-surface-700 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50";

function updateText(status: UpdateStatus): string {
  switch (status.state) {
    case "available":
      return `Versão ${status.version ?? "nova"} disponível.`;
    case "none":
      return "Você está na versão mais recente.";
    case "unavailable":
      return "As atualizações automáticas não estão ligadas nesta instalação.";
    default:
      return "Não foi possível procurar atualizações agora.";
  }
}

/** Opções do app desktop em Tauri: iniciar com o sistema e procurar atualizações. Só aparece dentro dele. */
export default function DesktopOptions() {
  const [autostart, setAutostart] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [update, setUpdate] = useState<UpdateStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getTauriBridge()
      ?.getAutostart()
      .then((enabled) => {
        if (!cancelled) setAutostart(enabled);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggleAutostart(next: boolean) {
    const bridge = getTauriBridge();
    if (!bridge || busy) return;
    setBusy(true);
    setError(null);
    try {
      setAutostart(await bridge.setAutostart(next));
    } catch {
      setError("Não foi possível mudar esta opção.");
    } finally {
      setBusy(false);
    }
  }

  async function checkUpdates() {
    const bridge = getTauriBridge();
    if (!bridge || busy) return;
    setBusy(true);
    setError(null);
    try {
      setUpdate(await bridge.checkUpdates());
    } catch {
      setError("Não foi possível procurar atualizações.");
    } finally {
      setBusy(false);
    }
  }

  async function installUpdate() {
    const bridge = getTauriBridge();
    if (!bridge || busy) return;
    setBusy(true);
    setError(null);
    try {
      await bridge.installUpdate(); // ao terminar, o app reinicia
    } catch {
      setError("Não foi possível instalar a atualização.");
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={autostart === true}
          disabled={autostart === null || busy}
          onChange={(e) => void toggleAutostart(e.target.checked)}
          className="h-4 w-4 accent-accent"
        />
        Iniciar com o sistema (abre direto na bandeja)
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} onClick={() => void checkUpdates()} className={secondaryButtonClass}>
          Procurar atualizações
        </button>
        {update?.state === "available" && (
          <button type="button" disabled={busy} onClick={() => void installUpdate()} className={secondaryButtonClass}>
            Baixar e instalar
          </button>
        )}
      </div>
      {update && <p className="text-xs text-gray-400">{updateText(update)}</p>}
      {error && (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
