import { getSoundOutputDeviceId } from "../sounds/engine";
import { boardSound, type BoardSound, type Layer } from "./catalog";

// Toca um som do soundboard (Web Audio, sem arquivos). Um AudioContext só, criado no primeiro som (o clique no botão libera o
// áudio no navegador). Nunca lança erro: um efeito nunca pode derrubar a chamada.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let activeSounds = 0;
/** No máximo isto tocando ao mesmo tempo (o porteiro de quem recebe já limita; esta é a última trava). */
const MAX_ACTIVE = 4;

function getContext(volume: number): AudioContext | null {
  if (typeof window === "undefined" || typeof window.AudioContext === "undefined") return null;
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: "interactive" });
    master = ctx.createGain();
    master.connect(ctx.destination);
    // 2 s de ruído branco, reaproveitado por todos os sons de ruído.
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const sinkable = ctx as AudioContext & { setSinkId?: (id: string) => Promise<void> };
  const device = getSoundOutputDeviceId();
  if (sinkable.setSinkId) sinkable.setSinkId(device ?? "").catch(() => undefined);
  master!.gain.value = volume * volume;
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  return ctx;
}

function playLayer(audio: AudioContext, start: number, layer: Layer): void {
  const env = audio.createGain();
  const end = start + layer.at + layer.dur;
  const begin = start + layer.at;
  env.gain.setValueAtTime(0.0001, begin);
  env.gain.linearRampToValueAtTime(layer.gain, begin + Math.min(0.01, layer.dur / 3));
  env.gain.exponentialRampToValueAtTime(0.0001, end);
  if (layer.kind === "tone") {
    const osc = audio.createOscillator();
    osc.type = layer.wave;
    osc.frequency.setValueAtTime(layer.from, begin);
    if (layer.to !== layer.from) osc.frequency.exponentialRampToValueAtTime(layer.to, end);
    osc.connect(env);
    env.connect(master!);
    osc.start(begin);
    osc.stop(end + 0.03);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
  } else {
    const source = audio.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = audio.createBiquadFilter();
    filter.type = layer.filter;
    filter.frequency.setValueAtTime(layer.freq, begin);
    if (layer.freqTo) filter.frequency.exponentialRampToValueAtTime(layer.freqTo, end);
    filter.Q.value = layer.filter === "bandpass" ? 0.9 : 0.7;
    source.connect(filter);
    filter.connect(env);
    env.connect(master!);
    // Começa num ponto do ruído que muda a cada vez (não há dois "palmas" idênticos).
    source.start(begin, Math.random() * 1.5, Math.min(layer.dur + 0.03, 0.5));
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      env.disconnect();
    };
  }
}

/** Toca o som `id` com o volume (0 a 1). Devolve false se não tocou (id desconhecido, sem Web Audio, mudo, ocupado). */
export function playBoardSound(id: string, volume: number): boolean {
  try {
    const sound: BoardSound | null = boardSound(id);
    if (!sound || volume <= 0 || activeSounds >= MAX_ACTIVE) return false;
    const audio = getContext(volume);
    if (!audio || !master) return false;
    const start = audio.currentTime + 0.02;
    for (const layer of sound.layers) playLayer(audio, start, layer);
    activeSounds++;
    const total = Math.max(...sound.layers.map((l) => l.at + l.dur));
    setTimeout(() => {
      activeSounds = Math.max(0, activeSounds - 1);
    }, total * 1000 + 100);
    return true;
  } catch {
    return false;
  }
}
