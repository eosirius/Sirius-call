import { getTauriBridge } from "../desktop";

/**
 * Áudio do sistema capturado pelo app Tauri (Windows, EXPERIMENTAL) transformado numa faixa de áudio comum, que o
 * LiveKit publica junto da tela. O som chega do Rust em blocos de PCM; um AudioWorklet (`public/loopback-worklet.js`,
 * servido da mesma origem) os toca num `MediaStreamAudioDestinationNode`, e a faixa sai dele.
 *
 * Limite: o loopback do Windows inclui a voz dos amigos na chamada (eco para quem assiste). Por isso isto fica DESLIGADO
 * por padrão: quem quiser testar liga com `localStorage["discord-lite:tauri-loopback"] = "1"`. Veja `tauri/src/screen_share.rs`.
 */
export const LOOPBACK_FLAG_KEY = "discord-lite:tauri-loopback";

export function loopbackEnabled(): boolean {
  try {
    return getTauriBridge() !== null && localStorage.getItem(LOOPBACK_FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

interface Running {
  context: AudioContext;
  track: MediaStreamTrack;
  stop: () => Promise<void>;
}

let running: Running | null = null;

/** Liga a captura e devolve a faixa pronta para publicar, ou null se não deu (o app segue sem esse áudio). */
export async function startLoopbackTrack(): Promise<MediaStreamTrack | null> {
  const bridge = getTauriBridge();
  if (!bridge) return null;
  await stopLoopbackTrack();
  let context: AudioContext | null = null;
  try {
    // O primeiro bloco só chega depois de saber o formato; os blocos que chegarem antes ficam guardados.
    let node: AudioWorkletNode | null = null;
    const early: Float32Array[] = [];
    const info = await bridge.startLoopback((pcm) => {
      if (node) node.port.postMessage(pcm, [pcm.buffer]);
      else early.push(pcm);
    });
    context = new AudioContext({ sampleRate: info.sampleRate });
    await context.audioWorklet.addModule("/loopback-worklet.js");
    node = new AudioWorkletNode(context, "sirius-loopback", {
      numberOfInputs: 0,
      outputChannelCount: [2],
      processorOptions: { channels: info.channels },
    });
    const destination = context.createMediaStreamDestination();
    node.connect(destination);
    for (const pcm of early.splice(0)) node.port.postMessage(pcm, [pcm.buffer]);
    const track = destination.stream.getAudioTracks()[0];
    if (!track) throw new Error("sem faixa de áudio");
    const ctx = context;
    running = {
      context: ctx,
      track,
      stop: async () => {
        await bridge.stopLoopback();
        track.stop();
        await ctx.close().catch(() => undefined);
      },
    };
    return track;
  } catch {
    await bridge.stopLoopback();
    await context?.close().catch(() => undefined);
    return null;
  }
}

export async function stopLoopbackTrack(): Promise<void> {
  const current = running;
  running = null;
  await current?.stop();
}
