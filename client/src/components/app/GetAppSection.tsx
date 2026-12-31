import { useState } from "react";
import { useAppDownloads } from "../../hooks/useDesktopDownload";
import { useInstallApp } from "../../hooks/useInstallApp";
import { getAndroidBridge } from "../../lib/android";
import { getTauriBridge, isDesktopApp } from "../../lib/desktop";
import DesktopOptions from "./DesktopOptions";
import { platformOf, readSupportEnv } from "../../lib/screenShare/support";
import { DownloadIcon } from "../icons";

const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium text-ink outline-none transition hover:bg-surface-700 focus-visible:ring-2 focus-visible:ring-accent";

interface GetAppSectionProps {
  /** "compact": só os botões, para a tela de entrada (some se não houver nada a oferecer). "full": explicações, para as Configurações. */
  variant: "compact" | "full";
}

/**
 * Como usar o Sirius-call como app: no Android, baixar o app (`.apk`, link do servidor em `ANDROID_DOWNLOAD_URL`) ou, como
 * atalho, instalar pelo navegador (PWA); no computador, baixar o instalador do Windows (`DESKTOP_DOWNLOAD_URL`).
 * Dentro do app de computador não há o que oferecer.
 */
export default function GetAppSection({ variant }: GetAppSectionProps) {
  const full = variant === "full";
  const { state, install, isIos, isStandalone } = useInstallApp();
  const { desktop: desktopUrl, android: apkUrl } = useAppDownloads();
  const [feedback, setFeedback] = useState<string | null>(null);

  // Dentro do app de computador ou do app Android: já é o app.
  if (isDesktopApp() || getAndroidBridge() !== null) {
    if (!full) return null;
    return (
      <div className="space-y-3">
        <p className="text-sm text-gray-300">Você já está usando o app do Sirius-call.</p>
        {getTauriBridge() !== null && <DesktopOptions />}
      </div>
    );
  }

  const platform = platformOf(readSupportEnv());
  const onAndroid = platform === "android";
  const onComputer = platform === "other";
  // Na tela de entrada (compact) não faz sentido dizer "já instalado" para quem já abriu o app instalado.
  const showAndroid = onAndroid && (full || state === "available" || state === "manual" || (apkUrl !== null && state !== "installed"));
  const showWindows = onComputer && desktopUrl !== null;

  async function handleInstall() {
    setFeedback(null);
    const result = await install();
    if (result === "unavailable") setFeedback("O navegador não abriu a instalação. Use o menu ⋮ e toque em “Instalar app” ou “Adicionar à tela inicial”.");
  }

  // Com o .apk disponível, ele é a opção principal; instalar pelo navegador vira um atalho (só nas Configurações).
  const pwaAsPrimary = apkUrl === null;
  const android = showAndroid && (
    <div className="space-y-2">
      {full && <h4 className="text-sm font-semibold">No celular Android</h4>}
      {state === "installed" ? (
        <p className="text-sm text-gray-300">O Sirius-call já está instalado neste aparelho.</p>
      ) : (
        <>
          {apkUrl !== null && (
            <>
              <a href={apkUrl} rel="noopener" className={`${buttonClass} ${full ? "" : "w-full"}`}>
                <DownloadIcon className="h-4 w-4" />
                Baixar o app Android
              </a>
              {full && (
                <p className="text-xs text-gray-400">
                  Ao abrir o arquivo baixado, o Android pode avisar que o navegador não tem permissão para instalar apps. Toque em <strong>Configurações</strong>, ative <strong>Permitir desta fonte</strong>, volte e toque em <strong>Instalar</strong>. Se o Play Protect avisar que o app não é conhecido, escolha <strong>Instalar assim mesmo</strong>.
                </p>
              )}
            </>
          )}
          {state === "available" && (pwaAsPrimary || full) && (
            <>
              <button type="button" onClick={() => void handleInstall()} className={`${pwaAsPrimary ? buttonClass : secondaryButtonClass} ${full ? "" : "w-full"}`}>
                <DownloadIcon className="h-4 w-4" />
                {pwaAsPrimary ? "Instalar no celular" : "Ou instalar como atalho do navegador"}
              </button>
              {full && <p className="text-xs text-gray-400">Abre em tela cheia, com ícone na tela inicial, e se atualiza sozinho.</p>}
            </>
          )}
          {state === "manual" && (pwaAsPrimary || full) && (
            <p className="text-sm text-gray-300">
              {pwaAsPrimary ? "" : "Ou, como atalho: "}No Chrome, abra o menu <strong>⋮</strong> e toque em <strong>“Instalar app”</strong> (ou <strong>“Adicionar à tela inicial”</strong>).
            </p>
          )}
        </>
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

  // iPhone/iPad: não existe botão de instalar (a Apple só deixa pelo menu). O aviso com o app fechado também depende disso.
  const ios = full && isIos && (
    <div className="space-y-2">
      <h4 className="text-sm font-semibold">No iPhone e no iPad</h4>
      {isStandalone ? (
        <p className="text-sm text-gray-300">O Sirius-call já está na Tela de Início. Ative o aviso com o app fechado em Configurações, Notificações.</p>
      ) : (
        <p className="text-sm text-gray-300">
          No Safari, toque em <strong>Compartilhar</strong> e depois em <strong>Adicionar à Tela de Início</strong>. Abra o Sirius-call pelo novo ícone: só assim o iPhone (iOS 16.4 ou mais novo) deixa o app avisar das mensagens com ele fechado.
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
      {ios}
      {!android && !windows && !ios && (
        <p className="text-sm text-gray-400">
          {onComputer ? "O download do app de computador ainda não está disponível neste servidor." : "Neste aparelho use o site pelo navegador."}
        </p>
      )}
    </div>
  );
}
