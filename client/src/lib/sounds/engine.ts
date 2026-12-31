import { isDoNotDisturb } from "../presence/self";
import { stepsFor, type NoteStep, type SoundName, type SoundProfileId, type SweepStep } from "./catalog";
import { loadSoundSettings, type SoundSettings } from "./settings";

/**
 * Motor dos efeitos sonoros (Web Audio). Um único AudioContext, criado só na primeira vez que
 * um som toca (navegadores só liberam áudio depois de um clique, e a entrada na call já é um).
 * Cada som dura menos de ~1,5 s e apaga os próprios osciladores: custo de CPU desprezível.
 */

let current: SoundSettings = loadSoundSettings();
let outputDeviceId: string | null = null;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let echoSend: GainNode | null = null;

/** Evita tocar o mesmo som duas vezes seguidas (ex.: efeitos duplicados do React em desenvolvimento). */
const lastPlayed = new Map<SoundName, number>();
const REPEAT_GUARD_MS = 250;
/** Entrada/saída de outras pessoas: no máximo um aviso a cada meio segundo, para não virar barulheira. */
let lastPeerSound = 0;
const PEER_GUARD_MS = 500;
/** Sons que se repetem sozinhos (toque da ligação) e o de notificação têm a sua própria folga entre um e outro. */
const NOTIFY_GUARD_MS = 1200;

export function applySoundSettings(next: SoundSettings): void {
  current = next;
  if (master && ctx) master.gain.setTargetAtTime(next.volume * next.volume, ctx.currentTime, 0.01);
}

/** Saída de som escolhida nas Configurações (a mesma da chamada). null = padrão do sistema. */
export function setSoundOutputDevice(deviceId: string | null): void {
  outputDeviceId = deviceId;
  applyOutputDevice();
}

/** A saída de som escolhida (o soundboard toca na mesma). */
export function getSoundOutputDeviceId(): string | null {
  return outputDeviceId;
}

function applyOutputDevice(): void {
  const sinkable = ctx as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null;
  if (!sinkable?.setSinkId) return; // navegadores sem suporte tocam na saída padrão
  sinkable.setSinkId(outputDeviceId ?? "").catch(() => undefined);
}

function getContext(): AudioContext | null {
  if (typeof window === "undefined" || typeof window.AudioContext === "undefined") return null;
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: "interactive" });

    master = ctx.createGain();
    // Curva quadrática: o controle de volume parece mais natural para o ouvido
    master.gain.value = current.volume * current.volume;
    master.connect(ctx.destination);

    // Um eco curtinho dá o "brilho" de cristal sem precisar de reverb pesado
    const delay = ctx.createDelay(0.5);
    delay.delayTime.value = 0.17;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    echoSend = ctx.createGain();
    echoSend.gain.value = 0.22;
    echoSend.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(master);

    applyOutputDevice();
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  return ctx;
}

// Parciais de um sino de vidro: [múltiplo da frequência, volume relativo, duração relativa]
const GLASS_PARTIALS: [number, number, number][] = [
  [1, 1, 1],
  [2, 0.2, 0.55],
  [3.01, 0.07, 0.3],
];
const SOFT_PARTIALS: [number, number, number][] = [
  [1, 1, 1],
  [2, 0.08, 0.5],
];
// Timbre grave: a nota baixa ganha harmônicos para soar em caixas e fones pequenos
const DEEP_PARTIALS: [number, number, number][] = [
  [1, 1, 1],
  [2, 0.42, 0.7],
  [3, 0.14, 0.4],
];

// Timbre retrô: uma onda quadrada só, sem parciais (o som de chip de videogame antigo)
const RETRO_PARTIALS: [number, number, number][] = [[1, 1, 1]];

function playNote(audio: AudioContext, start: number, step: NoteStep): void {
  const partials = step.timbre === "soft" ? SOFT_PARTIALS : step.timbre === "deep" ? DEEP_PARTIALS : step.timbre === "retro" ? RETRO_PARTIALS : GLASS_PARTIALS;
  for (const [multiple, level, length] of partials) {
    const freq = step.freq * multiple;
    if (freq > 8000) continue;
    const osc = audio.createOscillator();
    const env = audio.createGain();
    const peak = step.gain * level;
    const end = start + step.decay * length;

    osc.type = step.timbre === "retro" ? "square" : "sine";
    osc.frequency.value = freq;
    // Ataque de 8 ms (sem "estalo") e queda exponencial até o silêncio
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peak, start + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(env);
    env.connect(master!);
    if (echoSend && !step.dry) env.connect(echoSend);
    osc.start(start);
    osc.stop(end + 0.03);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
  }
}

function playSweep(audio: AudioContext, start: number, step: SweepStep): void {
  const osc = audio.createOscillator();
  const env = audio.createGain();
  const end = start + step.duration;

  osc.type = step.wave ?? "sine";
  osc.frequency.setValueAtTime(step.from, start);
  osc.frequency.exponentialRampToValueAtTime(step.to, end);
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(step.gain, start + step.duration * 0.35);
  env.gain.exponentialRampToValueAtTime(0.0001, end + 0.05);

  osc.connect(env);
  env.connect(master!);
  if (echoSend) env.connect(echoSend);
  osc.start(start);
  osc.stop(end + 0.08);
  osc.onended = () => {
    osc.disconnect();
    env.disconnect();
  };
}

/**
 * Toca um efeito. Nunca lança erro: sem Web Audio, com os sons desligados ou com o volume em zero,
 * simplesmente não faz nada. `force` ignora a chave "ligado" (usado no botão "Ouvir exemplo").
 */
export function playSound(name: SoundName, { force = false, profile }: { force?: boolean; profile?: SoundProfileId } = {}): void {
  try {
    // A notificação tem a sua própria chave (começa desligada) e não depende da chave dos efeitos da chamada.
    if (name === "notify") {
      if (!force && !current.notify) return;
      if (!force && isDoNotDisturb()) return; // Não perturbar: nem o som de aviso
    } else if (!force && !current.enabled) return;
    else if (!force && name === "achievementUnlocked" && isDoNotDisturb()) return; // Não perturbar: nem o som de conquista
    if (current.volume <= 0) return;
    // Pacote "Nenhum": silêncio total (efeitos e notificação), mesmo no "Ouvir".
    const chosen = profile ?? current.profile;
    if (chosen === "none") return;

    const now = Date.now();
    if (now - (lastPlayed.get(name) ?? 0) < (name === "notify" ? NOTIFY_GUARD_MS : REPEAT_GUARD_MS)) return;
    if (name === "peerJoin" || name === "peerLeave") {
      if (now - lastPeerSound < PEER_GUARD_MS) return;
      lastPeerSound = now;
    }
    lastPlayed.set(name, now);

    const audio = getContext();
    if (!audio || !master) return;
    const start = audio.currentTime + 0.02;
    for (const step of stepsFor(name, chosen)) {
      if (step.kind === "note") playNote(audio, start + step.at, step);
      else playSweep(audio, start + step.at, step);
    }
  } catch {
    // Efeito sonoro nunca pode derrubar a chamada.
  }
}
