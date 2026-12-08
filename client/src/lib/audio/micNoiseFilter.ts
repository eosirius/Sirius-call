import type { LocalAudioTrack } from "livekit-client";
import { setNoiseFilterState } from "./noiseFilterStatus";

const RNNOISE_NAME = "sirius-rnnoise"; // igual a RNNOISE_PROCESSOR_NAME, sem importar o módulo pesado

/** Uma operação por vez: ligar/desligar rápido nas Configurações não pode embolar duas trocas. */
let queue: Promise<void> = Promise.resolve();

async function run(track: LocalAudioTrack, wanted: boolean): Promise<void> {
  const active = track.getProcessor()?.name === RNNOISE_NAME;

  if (!wanted) {
    if (active) await track.stopProcessor();
    setNoiseFilterState("off");
    return;
  }
  if (active) {
    setNoiseFilterState("active");
    return;
  }

  setNoiseFilterState("loading");
  try {
    const { RnnoiseProcessor } = await import("./rnnoiseProcessor");
    await track.setProcessor(new RnnoiseProcessor());
    setNoiseFilterState("active");
  } catch (err) {
    // Sem WebAssembly/AudioWorklet, sem rede para baixar o filtro etc.: o microfone segue normal.
    console.warn("Filtro de ruído avançado indisponível:", err);
    setNoiseFilterState("error");
  }
}

/** Liga ou desliga o filtro de ruído avançado numa faixa de microfone já publicada. Nunca lança erro. */
export function applyNoiseFilter(track: LocalAudioTrack, wanted: boolean): Promise<void> {
  queue = queue.then(() => run(track, wanted)).catch(() => undefined);
  return queue;
}
