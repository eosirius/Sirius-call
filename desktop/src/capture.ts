import { BrowserWindow, desktopCapturer, ipcMain, session, type DesktopCapturerSource } from "electron";
import { isAppFrame, isAppUrl } from "./trust";

/**
 * Compartilhamento de tela com áudio do sistema.
 *
 * No navegador, o Chrome mostra o seletor de tela. No Electron isso não existe, então:
 *   1. A página (client) pede a lista de telas/janelas pela ponte `siriusDesktop` e mostra o
 *      seletor do Sirius-call.
 *   2. Ao escolher, a página avisa o processo principal ("quero a tela X, com/sem áudio").
 *   3. A página chama `getDisplayMedia` normalmente (via LiveKit). O Electron chama o
 *      `setDisplayMediaRequestHandler` abaixo, que entrega a fonte escolhida e, se pedido,
 *      o áudio do sistema (`loopback`).
 * Sem escolha prévia válida, o pedido é recusado: nenhuma página captura a tela "por conta própria".
 */

export const CHANNELS = {
  info: "sirius:desktop-info",
  listSources: "sirius:list-screen-sources",
  chooseSource: "sirius:choose-screen-source",
} as const;

/** Uma tela ou janela que dá para compartilhar (enviado ao client; imagens em data URL). */
export interface ScreenSourceInfo {
  id: string;
  name: string;
  kind: "screen" | "window";
  thumbnail: string;
  appIcon: string | null;
}

interface PendingSelection {
  id: string;
  audio: boolean;
  expiresAt: number;
}

/** A escolha vale por pouco tempo: o getDisplayMedia vem logo depois do clique. */
const SELECTION_TTL_MS = 30_000;
let pending: PendingSelection | null = null;

/** Áudio do sistema: Windows; macOS 14.2 ou mais novo. No Linux não há suporte confiável. */
export function systemAudioSupported(): boolean {
  if (process.platform === "win32") return true;
  if (process.platform === "darwin") {
    const [major = 0, minor = 0] = process.getSystemVersion().split(".").map(Number);
    return major > 14 || (major === 14 && minor >= 2);
  }
  return false;
}

function takePending(): PendingSelection | null {
  const selection = pending;
  pending = null; // uso único
  return selection && selection.expiresAt > Date.now() ? selection : null;
}

function toInfo(source: DesktopCapturerSource): ScreenSourceInfo {
  return {
    id: source.id,
    name: source.name,
    kind: source.id.startsWith("screen:") ? "screen" : "window",
    thumbnail: source.thumbnail.isEmpty() ? "" : `data:image/jpeg;base64,${source.thumbnail.toJPEG(70).toString("base64")}`,
    appIcon: source.appIcon && !source.appIcon.isEmpty() ? source.appIcon.resize({ width: 24, height: 24 }).toDataURL() : null,
  };
}

/** Recusa o pedido de captura (o getDisplayMedia da página falha com NotAllowedError). */
function reject(callback: unknown): void {
  (callback as () => void)();
}

export function registerCapture(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle(CHANNELS.info, (event) => {
    if (!isAppFrame(event.senderFrame)) return null;
    return { platform: process.platform, systemAudio: systemAudioSupported() };
  });

  ipcMain.handle(CHANNELS.listSources, async (event): Promise<ScreenSourceInfo[]> => {
    if (!isAppFrame(event.senderFrame)) return [];
    const ownId = getWindow()?.getMediaSourceId();
    const sources = await desktopCapturer.getSources({
      types: ["screen", "window"],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: true,
    });
    return (
      sources
        // A própria janela do Sirius-call criaria o "efeito espelho"
        .filter((s) => s.id !== ownId)
        // Janelas minimizadas voltam sem imagem e não dá para capturar
        .filter((s) => s.id.startsWith("screen:") || (s.name.trim() !== "" && !s.thumbnail.isEmpty()))
        .map(toInfo)
    );
  });

  ipcMain.handle(CHANNELS.chooseSource, (event, selection: unknown): boolean => {
    if (!isAppFrame(event.senderFrame)) return false;
    if (selection === null) {
      pending = null;
      return true;
    }
    if (typeof selection !== "object" || selection === null) return false;
    const { id, audio } = selection as { id?: unknown; audio?: unknown };
    if (typeof id !== "string" || id.length === 0 || id.length > 200) return false;
    pending = { id, audio: audio === true, expiresAt: Date.now() + SELECTION_TTL_MS };
    return true;
  });

  session.defaultSession.setDisplayMediaRequestHandler(
    (request, callback) => {
      void (async () => {
        try {
          if (!isAppUrl(request.securityOrigin) || !request.videoRequested) return reject(callback);

          const selection = takePending();
          if (!selection) return reject(callback);

          const sources = await desktopCapturer.getSources({
            types: ["screen", "window"],
            thumbnailSize: { width: 0, height: 0 },
          });
          const source = sources.find((s) => s.id === selection.id);
          if (!source) return reject(callback); // a janela fechou entre o clique e a captura

          // 'loopback' = tudo o que toca no sistema (no Windows não dá para pegar só um app).
          const wantAudio = selection.audio && request.audioRequested && systemAudioSupported();
          callback({ video: source, ...(wantAudio ? { audio: "loopback" as const } : {}) });
        } catch {
          reject(callback);
        }
      })();
    },
    // No macOS 15+ o Electron poderia usar o seletor do sistema e pular este handler; queremos o nosso.
    { useSystemPicker: false }
  );
}
