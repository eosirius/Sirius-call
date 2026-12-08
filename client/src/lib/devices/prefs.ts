// Preferências de áudio e vídeo escolhidas pelo usuário, salvas no navegador.
// Só dados e funções puras (sem React nem LiveKit), para poder reaproveitar no app desktop.

const STORAGE_KEY = "discord-lite:device-prefs";

export const DEVICE_KINDS = ["audioinput", "audiooutput", "videoinput"] as const;
export type DeviceKind = (typeof DEVICE_KINDS)[number];

export type ProcessingKey = "echoCancellation" | "noiseSuppression" | "autoGainControl";

export interface DevicePrefs {
  /** Microfone. null = usar o padrão do sistema. */
  audioinput: string | null;
  /** Saída de som (fone ou caixa). null = usar o padrão do sistema. */
  audiooutput: string | null;
  /** Câmera. null = usar a padrão. */
  videoinput: string | null;
  /** Processamento do microfone feito pelo navegador. */
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  /** Filtro de ruído avançado (RNNoise) no próprio computador, além do filtro do navegador. */
  advancedNoiseFilter: boolean;
}

export const DEFAULT_DEVICE_PREFS: DevicePrefs = {
  audioinput: null,
  audiooutput: null,
  videoinput: null,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  advancedNoiseFilter: true,
};

function asDeviceId(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 && value.length < 512 ? value : null;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** Lê as escolhas salvas. Qualquer dado estranho cai de volta no padrão. */
export function loadDevicePrefs(): DevicePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_DEVICE_PREFS;
    const data: unknown = JSON.parse(raw);
    if (data && typeof data === "object") {
      const d = data as Record<string, unknown>;
      return {
        audioinput: asDeviceId(d.audioinput),
        audiooutput: asDeviceId(d.audiooutput),
        videoinput: asDeviceId(d.videoinput),
        echoCancellation: asBoolean(d.echoCancellation, DEFAULT_DEVICE_PREFS.echoCancellation),
        noiseSuppression: asBoolean(d.noiseSuppression, DEFAULT_DEVICE_PREFS.noiseSuppression),
        autoGainControl: asBoolean(d.autoGainControl, DEFAULT_DEVICE_PREFS.autoGainControl),
        advancedNoiseFilter: asBoolean(d.advancedNoiseFilter, DEFAULT_DEVICE_PREFS.advancedNoiseFilter),
      };
    }
  } catch {
    // Sem armazenamento ou JSON quebrado: usamos o padrão.
  }
  return DEFAULT_DEVICE_PREFS;
}

export function saveDevicePrefs(prefs: DevicePrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Sem armazenamento: tudo bem, só não lembramos da escolha.
  }
}

export function withDevice(prefs: DevicePrefs, kind: DeviceKind, deviceId: string | null): DevicePrefs {
  const next = { ...prefs };
  next[kind] = deviceId;
  return next;
}

export function withProcessing(prefs: DevicePrefs, key: ProcessingKey, value: boolean): DevicePrefs {
  const next = { ...prefs };
  next[key] = value;
  return next;
}

/**
 * As opções de captura do microfone no formato que o LiveKit aceita.
 * O filtro avançado (RNNoise) não entra aqui: ele é ligado depois, sobre a faixa já publicada.
 */
export function toAudioProcessing(prefs: DevicePrefs): {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  channelCount: number;
} {
  return {
    echoCancellation: prefs.echoCancellation,
    noiseSuppression: prefs.noiseSuppression,
    autoGainControl: prefs.autoGainControl,
    // Voz é mono: metade dos dados para processar e enviar, e é o que o RNNoise espera
    channelCount: 1,
  };
}
