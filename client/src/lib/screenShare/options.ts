import type { ScreenShareCaptureOptions, TrackPublishOptions } from "livekit-client";
import type { ScreenSharePreset } from "./presets";

export interface ScreenShareOptions {
  /** Como capturar a tela (o que o navegador pede ao usuário). */
  capture: ScreenShareCaptureOptions;
  /** Como codificar e enviar para o servidor. */
  publish: TrackPublishOptions;
}

/**
 * Transforma um preset nas opções do LiveKit.
 *
 * É uma função pura, de propósito: o hook `useScreenShare` só escolhe o preset e se o áudio
 * entra (no app desktop, a pessoa decide isso no seletor de tela).
 */
export function buildScreenShareOptions(
  preset: ScreenSharePreset,
  { audio = true }: { audio?: boolean } = {}
): ScreenShareOptions {
  return {
    capture: {
      resolution: { width: preset.width, height: preset.height, frameRate: preset.frameRate },
      contentHint: preset.contentHint,
      // Pede o áudio do sistema. Se o navegador ou o usuário não oferecer (janela específica,
      // Firefox, macOS, caixa "Compartilhar áudio" desmarcada), o vídeo segue sem áudio.
      // `restrictOwnAudio` (experimental, só Chromium) tenta deixar de fora o som que o próprio app
      // toca, para a voz dos amigos não voltar na transmissão. Navegadores sem suporte ignoram.
      // `audio: false` (o app desktop usa quando a pessoa desmarca o áudio) pede só o vídeo.
      audio: audio ? { restrictOwnAudio: true } : false,
      systemAudio: "include",
      // Não oferece a própria aba do app, para evitar o efeito espelho infinito.
      selfBrowserSurface: "exclude",
      surfaceSwitching: "include",
    },
    publish: {
      videoCodec: preset.codec,
      screenShareEncoding: { maxBitrate: preset.maxBitrate, maxFramerate: preset.frameRate },
      // Uma única camada de vídeo: o computador de quem transmite codifica uma vez só,
      // em vez de duas ou três versões. O servidor distribui essa camada para todos.
      simulcast: false,
      // Sem segunda codificação "de reserva": todo mundo aqui decodifica VP8/H.264, e codificar duas
      // vezes dobraria o custo na máquina de quem transmite, ainda mais a 60 fps.
      backupCodec: false,
      degradationPreference: preset.degradation,
    },
  };
}
