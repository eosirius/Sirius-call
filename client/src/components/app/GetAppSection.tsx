import { useState } from "react";
import { useDesktopDownloadUrl } from "../../hooks/useDesktopDownload";
import { useInstallApp } from "../../hooks/useInstallApp";
import { getDesktopBridge } from "../../lib/desktop";
import { platformOf, readSupportEnv } from "../../lib/screenShare/support";
import { DownloadIcon } from "../icons";

const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50";

interface GetAppSectionProps {
  /** "compact": só os botões, para a tela de entrada (some se não houver nada a oferecer). "full": explicações, para as Configurações. */
  variant: "compact" | "full";
}

/**
 * Como usar o Sirius-call como app: no Android, instalar pelo navegador (PWA); no computador, baixar o instalador do Windows
 * (o link vem do servidor, `DESKTOP_DOWNLOAD_URL`). Dentro do app de computador não há o que oferecer.
 */
export default function GetAppSection({ variant }: GetAppSectionProps) {
  const full = variant === "full";
  const { state, install } = useInstallApp();
  const desktopUrl = useDesktopDownloadUrl();
  const [feedback, setFeedback] = useState<string | null>(null);

  // Dentro do app de computador: já é o app.
  if (getDesktopBridge() !== null) {
    return full ? <p className="text-sm text-gray-300">Você já está usando o app de computador do Sirius-call.</p> : null;
  }

  const platform = platformOf(readSupportEnv());
  const onAndroid = platform === "android";
  const onComputer = platform === "other";
  // Na tela de entrada (compact) não faz sentido dizer "já instalado" para quem já abriu o app instalado.
  const showAndroid = onAndroid && (full || state === "available" || state === "manual");
  const showWindows = onComputer && desktopUrl !== null;

  async function handleInstall() {
    setFeedback(null);
    const result = await install();
    if (result === "unavailable") setFeedback("O navegador não abriu a instalação. Use o menu ⋮ e toque em “Instalar app” ou “Adicionar à tela inicial”.");
  }

  const android = showAndroid && (
    <div className="space-y-2">
      {full && <h4 className="text-sm font-semibold">No celular Android</h4>}
      {state === "installed" ? (
        <p className="text-sm text-gray-300">O Sirius-call já está instalado neste aparelho.</p>
      ) : state === "available" ? (
        <>
          <button type="button" onClick={() => void handleInstall()} className={`${buttonClass} ${full ? "" : "w-full"}`}>
            <DownloadIcon className="h-4 w-4" />
            Instalar no celular
          </button>
          {full && <p className="text-xs text-gray-400">Abre em tela cheia, com ícone na tela inicial, e se atualiza sozinho.</p>}
        </>
      ) : (
        <p className="text-sm text-gray-300">
          No Chrome, abra o menu <strong>⋮</strong> e toque em <strong>“Instalar app”</strong> (ou <strong>“Adicionar à tela inicial”</strong>).
        </p>
      )}
      {feedback && (
        <p role="status" className="text-xs text-gray-400">
          {feedback}
        </p>
      )}
    </div>
  );

  const windows = showWindows && (
    <div className="space-y-2">
      {full && <h4 className="text-sm font-semibold">No computador</h4>}
      <a href={desktopUrl ?? undefined} rel="noopener" className={`${buttonClass} ${full ? "" : "w-full"}`}>
        <DownloadIcon className="h-4 w-4" />
        Baixar para Windows
      </a>
      {full && (
        <p className="text-xs text-gray-400">
          O instalador não é assinado digitalmente, então o Windows pode mostrar “O Windows protegeu o computador”. Clique em <strong>Mais informações</strong> e depois em <strong>Executar assim mesmo</strong>. No app de computador dá para compartilhar a tela com o som do sistema.
        </p>
      )}
    </div>
  );

  if (!full) {
    if (!android && !windows) return null;
    return (
      <div className="space-y-2 border-t border-surface-600 pt-4">
        <p className="text-center text-xs text-gray-400">Use o Sirius-call como app</p>
        {android}
        {windows}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-gray-300">O Sirius-call funciona direto no navegador, mas também dá para usá-lo como um app, com ícone próprio e janela só dele.</p>
      {android}
      {windows}
      {!android && !windows && (
        <p className="text-sm text-gray-400">
          {onComputer
            ? "O download do app de computador ainda não está disponível neste servidor."
            : "No iPhone e no iPad, instalar como app ainda não está disponível. Por enquanto use o site no Safari."}
        </p>
      )}
    </div>
  );
}
