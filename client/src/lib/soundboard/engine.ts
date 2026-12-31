import { getSoundOutputDeviceId } from "../sounds/engine";
import { BASIC_SOUNDS, BOARD_IDS, boardSound, type BoardSound, type Layer } from "./catalog";
import { playableSeconds, SOUND_FILE_LIMITS, sniffSoundFile, soundFileUrls } from "./files";

// Toca um som do soundboard pelo Web Audio. Se existir o arquivo gravado (client/public/soundboard/<id>.mp3 ou .ogg) toca ele;
// sem arquivo (ou se ele não decodificar) toca a receita sintetizada do catálogo, então o soundboard nunca fica mudo.
// Um AudioContext só (o clique no botão libera o áudio no navegador). Nunca lança erro: um efeito nunca pode derrubar a chamada.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let activeSounds = 0;
/** No máximo isto tocando ao mesmo tempo (o porteiro de quem recebe já limita; esta é a última trava). */
const MAX_ACTIVE = 4;

/** Cria o contexto (suspenso até o primeiro clique) sem mexer em volume nem saída; serve também para decodificar os arquivos. */
function ensureContext(): AudioContext | null {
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
  return ctx;
}

function getContext(volume: number): AudioContext | null {
  const audio = ensureContext();
  if (!audio || !ctx) return null;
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

// ---------- arquivos gravados ----------
/** Arquivo já decodificado de cada som; `null` = não há arquivo (ou não serviu) e vale o sintetizado. */
const files = new Map<string, AudioBuffer | null>();
const loading = new Map<string, Promise<AudioBuffer | null>>();

async function fetchSoundFile(id: string): Promise<AudioBuffer | null> {
  const audio = ensureContext();
  if (!audio || typeof fetch === "undefined") return null;
  for (const url of soundFileUrls(id)) {
    try {
      const response = await fetch(url);
      if (!response.ok) continue;
      const declared = Number(response.headers.get("content-length") ?? 0);
      if (declared > SOUND_FILE_LIMITS.maxBytes) continue;
      const data = await response.arrayBuffer();
      // Confere antes de decodificar: tamanho, formato pelos bytes (um servidor de desenvolvimento devolve o index.html no lugar de um arquivo que falta).
      if (data.byteLength === 0 || data.byteLength > SOUND_FILE_LIMITS.maxBytes || !sniffSoundFile(new Uint8Array(data))) continue;
      const buffer = await audio.decodeAudioData(data);
      if (buffer.duration > 0.02) return buffer;
    } catch {
      // tenta o próximo formato; no fim sobra o sintetizado
    }
  }
  return null;
}

/** Procura e decodifica o arquivo do som (uma vez só por som, mesmo com vários pedidos juntos). */
export function loadBoardFile(id: string): Promise<AudioBuffer | null> {
  if (!BOARD_IDS.includes(id)) return Promise.resolve(null);
  const done = files.get(id);
  if (done !== undefined) return Promise.resolve(done);
  let pending = loading.get(id);
  if (!pending) {
    pending = fetchSoundFile(id)
      .catch(() => null)
      .then((buffer) => {
        files.set(id, buffer);
        loading.delete(id);
        return buffer;
      });
    loading.set(id, pending);
  }
  return pending;
}

/** Baixa e decodifica os arquivos (por padrão, os dos sons básicos), para o primeiro toque já sair com o som gravado. Sem pressa, e cada som uma vez só. */
export function preloadBoardSounds(ids: readonly string[] = BASIC_SOUNDS.map((s) => s.id)): void {
  if (typeof window === "undefined") return;
  setTimeout(() => {
    for (const id of ids) void loadBoardFile(id);
  }, 1500);
}

/** Quando há arquivo para o som `id` e ele já foi carregado (para o teste e a tela). */
export function hasBoardFile(id: string): boolean {
  return Boolean(files.get(id));
}

function playBuffer(audio: AudioContext, buffer: AudioBuffer): number {
  const length = playableSeconds(buffer.duration);
  const start = audio.currentTime + 0.02;
  const source = audio.createBufferSource();
  source.buffer = buffer;
  const env = audio.createGain();
  env.connect(master!);
  source.connect(env);
  // Som comprido demais é cortado no limite com um fade curto (sem estalo).
  if (length < buffer.duration) {
    env.gain.setValueAtTime(1, start + Math.max(0, length - 0.08));
    env.gain.linearRampToValueAtTime(0.0001, start + length);
  }
  source.start(start, 0, length);
  source.onended = () => {
    source.disconnect();
    env.disconnect();
  };
  return length;
}

/** Toca o som `id` com o volume (0 a 1). Devolve false se não tocou (id desconhecido, sem Web Audio, mudo, ocupado). */
export function playBoardSound(id: string, volume: number): boolean {
  try {
    const sound: BoardSound | null = boardSound(id);
    if (!sound || volume <= 0 || activeSounds >= MAX_ACTIVE) return false;
    const audio = getContext(volume);
    if (!audio || !master) return false;
    let total: number;
    const file = files.get(id);
    if (file) {
      total = playBuffer(audio, file);
    } else if (sound.layers.length === 0) {
      // Som só de arquivo (por conquista) e o arquivo não está aqui: não há o que tocar; tenta baixar para a próxima.
      if (file === undefined) void loadBoardFile(id);
      return false;
    } else {
      // Sem arquivo (ou ainda carregando): toca o sintetizado e deixa o arquivo vindo para a próxima vez.
      if (file === undefined) void loadBoardFile(id);
      const start = audio.currentTime + 0.02;
      for (const layer of sound.layers) playLayer(audio, start, layer);
      total = Math.max(...sound.layers.map((l) => l.at + l.dur));
    }
    activeSounds++;
    setTimeout(() => {
      activeSounds = Math.max(0, activeSounds - 1);
    }, total * 1000 + 100);
    return true;
  } catch {
    return false;
  }
}

/**
 * Como `playBoardSound`, mas para um som só de arquivo (por conquista) que ainda não foi baixado espera o arquivo chegar, até
 * `waitMs`, em vez de ficar mudo. Quem recebe o som de outra pessoa sem tê-lo carregado usa isto.
 */
export async function playBoardSoundReady(id: string, volume: number, waitMs = 1500): Promise<boolean> {
  try {
    const sound = boardSound(id);
    if (!sound) return false;
    if (sound.layers.length === 0 && files.get(id) === undefined) {
      await Promise.race([loadBoardFile(id), new Promise<null>((resolve) => setTimeout(() => resolve(null), waitMs))]);
    }
    return playBoardSound(id, volume);
  } catch {
    return false;
  }
}
