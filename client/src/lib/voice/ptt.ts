// Apertar para falar: o microfone só abre enquanto a tecla escolhida está apertada (como no Discord). A escolha fica neste
// aparelho (navegador). Vale com o app em primeiro plano: o navegador não deixa um site ouvir teclas de outras janelas.
// Este arquivo é só lógica (sem React nem LiveKit); o `usePushToTalk` liga ao teclado e ao microfone.

const KEY = "discord-lite:push-to-talk";
const EVENT = "discord-lite:push-to-talk-changed";

export interface PttSettings {
  enabled: boolean;
  /** `KeyboardEvent.code` da tecla (vale em qualquer layout de teclado). */
  code: string;
  /** Quanto o microfone continua aberto depois de soltar a tecla (para não cortar o fim da palavra). */
  releaseMs: number;
}

export const DEFAULT_PTT: PttSettings = { enabled: false, code: "KeyV", releaseMs: 200 };
export const RELEASE_OPTIONS = [0, 200, 500, 1000] as const;
const MAX_RELEASE_MS = 2000;

/** Teclas que não servem: o navegador ou o sistema ficam com elas, ou a pessoa ficaria sem como sair da tela. */
const FORBIDDEN = new Set(["Escape", "Tab", "Enter", "NumpadEnter", "MetaLeft", "MetaRight", "ContextMenu", "OSLeft", "OSRight", "Unidentified", ""]);
const MODIFIERS = new Set(["ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight", "AltLeft", "AltRight"]);

export function isAllowedKey(code: unknown): code is string {
  return typeof code === "string" && code.length > 0 && code.length <= 24 && /^[A-Za-z0-9]+$/.test(code) && !FORBIDDEN.has(code);
}
export function isModifierKey(code: string): boolean {
  return MODIFIERS.has(code);
}

/** Lê o que foi guardado; qualquer coisa estranha volta ao padrão, campo por campo. */
export function parsePttSettings(raw: unknown): PttSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_PTT };
  const d = raw as Record<string, unknown>;
  const release = typeof d.releaseMs === "number" && Number.isFinite(d.releaseMs) ? Math.min(MAX_RELEASE_MS, Math.max(0, Math.round(d.releaseMs))) : DEFAULT_PTT.releaseMs;
  return { enabled: d.enabled === true, code: isAllowedKey(d.code) ? d.code : DEFAULT_PTT.code, releaseMs: release };
}

let cache: { raw: string | null | undefined; value: PttSettings } = { raw: undefined, value: { ...DEFAULT_PTT } };

export function loadPtt(): PttSettings {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return cache.value;
  }
  if (raw === cache.raw) return cache.value;
  let value: PttSettings;
  try {
    value = parsePttSettings(raw ? JSON.parse(raw) : null);
  } catch {
    value = { ...DEFAULT_PTT };
  }
  cache = { raw, value };
  return value;
}

export function savePtt(settings: PttSettings): void {
  const clean = parsePttSettings(settings);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(clean));
  } catch {
    cache = { raw: null, value: clean };
  }
  window.dispatchEvent(new Event(EVENT));
}

export function subscribePtt(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}
export function pttSnapshot(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return JSON.stringify(cache.value);
  }
}

const NAMED: Record<string, string> = {
  Space: "Espaço", Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/",
  ControlLeft: "Ctrl esquerdo", ControlRight: "Ctrl direito", ShiftLeft: "Shift esquerdo", ShiftRight: "Shift direito", AltLeft: "Alt esquerdo", AltRight: "Alt direito",
  CapsLock: "Caps Lock", Backspace: "Backspace", ArrowUp: "Seta para cima", ArrowDown: "Seta para baixo", ArrowLeft: "Seta para a esquerda", ArrowRight: "Seta para a direita",
  Home: "Home", End: "End", PageUp: "Page Up", PageDown: "Page Down", Insert: "Insert", Delete: "Delete",
};

/** O nome da tecla para mostrar: KeyV → "V", Digit1 → "1", Space → "Espaço", F5 → "F5". */
export function keyLabel(code: string): string {
  if (NAMED[code]) return NAMED[code];
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return letter[1];
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(code);
  if (digit) return code.startsWith("Numpad") ? `Num ${digit[1]}` : digit[1];
  return code;
}

/** O alvo do teclado é um campo de texto? (Aí a tecla é para escrever, não para falar.) */
export function isTypingTarget(target: unknown): boolean {
  const t = target as { nodeName?: unknown; isContentEditable?: unknown } | null;
  if (!t || typeof t.nodeName !== "string") return false;
  const name = t.nodeName.toUpperCase();
  return name === "INPUT" || name === "TEXTAREA" || name === "SELECT" || t.isContentEditable === true;
}

interface PttKeyEvent {
  code: string;
  repeat?: boolean;
  isComposing?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  target?: unknown;
}
export interface Timers {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
}

export interface PttController {
  /** Devolve true se a tecla era a de falar (quem chama pode então impedir o efeito normal dela). */
  keyDown: (e: PttKeyEvent) => boolean;
  keyUp: (e: PttKeyEvent) => boolean;
  /** A janela perdeu o foco ou a aba sumiu: fecha o microfone na hora (o "soltar" nunca chegaria). */
  release: () => void;
  /** A tecla está apertada (ou ainda no atraso de soltar). */
  isHeld: () => boolean;
  dispose: () => void;
}

/**
 * Liga a tecla ao microfone. `setMic(true|false)` abre ou fecha de verdade; as chamadas são uma de cada vez (se a pessoa
 * aperta e solta rápido, vale o último desejo, sem corrida). `canSpeak` barra quem não pode falar (plateia, cargo, ensurdecido).
 */
export function createPushToTalk(options: {
  getSettings: () => PttSettings;
  canSpeak: () => boolean;
  setMic: (open: boolean) => Promise<void> | void;
  timers?: Timers;
}): PttController {
  const timers: Timers = options.timers ?? { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) };
  let held = false;
  let pending: unknown = null;
  let desired = false;
  let applied = false;
  let busy = false;

  async function flush() {
    if (busy) return;
    busy = true;
    try {
      while (applied !== desired) {
        const target = desired;
        applied = target;
        try {
          await options.setMic(target);
        } catch {
          // Quem chama mostra o erro do microfone; aqui só seguimos.
        }
      }
    } finally {
      busy = false;
    }
  }
  const want = (open: boolean) => {
    desired = open;
    void flush();
  };
  const clearPending = () => {
    if (pending !== null) timers.clearTimeout(pending);
    pending = null;
  };
  const matches = (e: PttKeyEvent) => {
    const s = options.getSettings();
    if (!s.enabled || e.code !== s.code) return false;
    // Ctrl+Shift+V (câmera) etc. não é "falar" (a menos que a tecla de falar seja o próprio modificador).
    if (!isModifierKey(s.code) && (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey)) return false;
    return true;
  };

  return {
    keyDown(e) {
      if (e.isComposing || isTypingTarget(e.target) || !matches(e)) return false;
      if (!options.canSpeak()) return false;
      clearPending();
      if (!held) {
        held = true;
        want(true);
      }
      return true;
    },
    keyUp(e) {
      if (!held || e.code !== options.getSettings().code) return false;
      clearPending();
      const wait = options.getSettings().releaseMs;
      const close = () => {
        pending = null;
        held = false;
        want(false);
      };
      if (wait <= 0) close();
      else pending = timers.setTimeout(close, wait);
      return true;
    },
    release() {
      clearPending();
      if (!held) return;
      held = false;
      want(false);
    },
    isHeld: () => held,
    dispose() {
      clearPending();
    },
  };
}
