import type { AudioProcessorOptions, Track, TrackProcessor } from "livekit-client";
// Só URLs dos arquivos: o Vite copia o código do filtro e o WebAssembly para o build.
import rnnoiseWorkletUrl from "@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url";
import rnnoiseWasmUrl from "@sapphi-red/web-noise-suppressor/rnnoise.wasm?url";
import rnnoiseSimdWasmUrl from "@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url";

/**
 * Filtro de ruído avançado para o microfone, baseado no RNNoise (rede neural pequena da Xiph/Mozilla,
 * a mesma ideia do Discord/Krisp, só que de código aberto e rodando no seu computador, sem enviar
 * áudio para ninguém). Entra como "processador" da faixa do LiveKit: o microfone passa por aqui
 * antes de ser enviado.
 *
 * Este módulo é carregado sob demanda (import dinâmico em `micNoiseFilter.ts`), então quem desliga
 * o filtro não baixa nada disso.
 */

/** Só o que usamos da biblioteca; mantém o resto do app independente da API dela. */
interface RnnoiseLib {
  loadRnnoise(options: { url: string; simdUrl: string }): Promise<ArrayBuffer>;
  RnnoiseWorkletNode: new (
    context: BaseAudioContext,
    options: { wasmBinary: ArrayBuffer; maxChannels: number }
  ) => AudioWorkletNode;
}

let libPromise: Promise<{ lib: RnnoiseLib; wasmBinary: ArrayBuffer }> | null = null;

/** Baixa o filtro uma vez só por sessão; se falhar, a próxima tentativa começa do zero. */
function loadLib() {
  if (!libPromise) {
    libPromise = (async () => {
      const lib = (await import("@sapphi-red/web-noise-suppressor")) as unknown as RnnoiseLib;
      const wasmBinary = await lib.loadRnnoise({ url: rnnoiseWasmUrl, simdUrl: rnnoiseSimdWasmUrl });
      return { lib, wasmBinary };
    })().catch((err: unknown) => {
      libPromise = null;
      throw err;
    });
  }
  return libPromise;
}

export const RNNOISE_PROCESSOR_NAME = "sirius-rnnoise";

export class RnnoiseProcessor implements TrackProcessor<Track.Kind.Audio, AudioProcessorOptions> {
  readonly name = RNNOISE_PROCESSOR_NAME;
  processedTrack?: MediaStreamTrack;

  private context?: AudioContext;

  async init({ track }: AudioProcessorOptions): Promise<void> {
    await this.build(track);
  }

  /** O LiveKit chama quando o microfone é trocado: refaz o caminho com a faixa nova. */
  async restart({ track }: AudioProcessorOptions): Promise<void> {
    await this.teardown();
    await this.build(track);
  }

  async destroy(): Promise<void> {
    await this.teardown();
  }

  private async build(track: MediaStreamTrack): Promise<void> {
    const { lib, wasmBinary } = await loadLib();

    // Contexto próprio a 48 kHz, que é a taxa em que o RNNoise foi treinado (o do LiveKit segue a
    // placa de som, que às vezes é 44,1 kHz).
    const context = new AudioContext({ sampleRate: 48000, latencyHint: "interactive" });
    this.context = context;
    try {
      await context.audioWorklet.addModule(rnnoiseWorkletUrl);
      const source = context.createMediaStreamSource(new MediaStream([track]));
      const filter = new lib.RnnoiseWorkletNode(context, { wasmBinary, maxChannels: 2 });
      const destination = context.createMediaStreamDestination();
      source.connect(filter);
      filter.connect(destination);
      await context.resume();
      this.processedTrack = destination.stream.getAudioTracks()[0];
      if (!this.processedTrack) throw new Error("O filtro não gerou áudio.");
    } catch (err) {
      await this.teardown();
      throw err;
    }
  }

  private async teardown(): Promise<void> {
    this.processedTrack = undefined;
    const context = this.context;
    this.context = undefined;
    if (context && context.state !== "closed") await context.close().catch(() => undefined);
  }
}
