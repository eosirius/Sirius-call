import type { RoomOptions } from "livekit-client";
import { toAudioProcessing, type DevicePrefs } from "./devices/prefs";

/**
 * Opções da sala do LiveKit.
 *
 * Deve ser chamada uma única vez por conexão (guarde o resultado em useState/useMemo):
 * se o objeto mudasse a cada render, a conexão com a sala seria recriada.
 */
export function buildRoomOptions(prefs: DevicePrefs): RoomOptions {
  return {
    // Quem assiste recebe só a qualidade que cabe no tamanho do vídeo na tela
    // (tiles pequenas recebem menos dados) e vídeos fora da tela são pausados.
    adaptiveStream: true,
    // Se ninguém está assistindo uma transmissão, quem transmite para de codificá-la.
    dynacast: true,
    // Processamento do microfone (eco, ruído, volume) conforme as Configurações.
    audioCaptureDefaults: toAudioProcessing(prefs),
  };
}
