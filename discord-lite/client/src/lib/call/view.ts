// Como esta pessoa quer ver a chamada: grade ou orador, e quanto de vídeo baixar (economia de dados). Vale só para ela
// (nada vai para o servidor ou para os outros) e fica salvo no navegador.

import { useSyncExternalStore } from "react";

const KEY = "discord-lite:call-view";

/** "grid": todo mundo do mesmo tamanho. "speaker": quem fala (ou a pessoa fixada) grande, os outros numa tira. */
export type CallLayout = "grid" | "speaker";

/**
 * "normal": tudo como o LiveKit decidir.
 * "saver": as câmeras dos outros chegam em qualidade baixa (menos dados e menos esforço do aparelho).
 * "audio": só o áudio; as câmeras dos outros nem são baixadas. (Telas compartilhadas não mudam: quem assiste escolhe.)
 */
export type Bandwidth = "normal" | "saver" | "audio";

export interface CallView {
  layout: CallLayout;
  bandwidth: Bandwidth;
}

export const DEFAULT_VIEW: CallView = { layout: "grid", bandwidth: "normal" };

export const BANDWIDTH_ORDER: Bandwidth[] = ["normal", "saver", "audio"];

export const BANDWIDTH_LABEL: Record<Bandwidth, { title: string; hint: string }> = {
  normal: { title: "Dados: normal", hint: "As câmeras chegam na melhor qualidade que a conexão aguentar." },
  saver: { title: "Dados: economia", hint: "As câmeras dos outros chegam em qualidade baixa, para gastar menos internet." },
  audio: { title: "Dados: só áudio", hint: "Sem as câmeras dos outros: só o áudio e as telas compartilhadas." },
};

function load(): CallView {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_VIEW;
    const data = JSON.parse(raw) as Partial<CallView> | null;
    return {
      layout: data?.layout === "speaker" ? "speaker" : "grid",
      bandwidth: data?.bandwidth === "saver" || data?.bandwidth === "audio" ? data.bandwidth : "normal",
    };
  } catch {
    return DEFAULT_VIEW;
  }
}

let view: CallView = load();
const listeners = new Set<() => void>();

export function setCallView(patch: Partial<CallView>): void {
  view = { ...view, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(view));
  } catch {
    // Sem armazenamento: vale só nesta sessão.
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useCallView(): CallView {
  return useSyncExternalStore(subscribe, () => view);
}

/** Próximo nível de dados (normal → economia → só áudio → normal). */
export function nextBandwidth(current: Bandwidth): Bandwidth {
  return BANDWIDTH_ORDER[(BANDWIDTH_ORDER.indexOf(current) + 1) % BANDWIDTH_ORDER.length];
}

// A pessoa fixada em destaque (só nesta sessão; não é salva). Fixar alguém leva para o layout "orador".
let pinned: string | null = null;
const pinListeners = new Set<() => void>();

export function setPinned(identity: string | null): void {
  if (pinned === identity) return;
  pinned = identity;
  pinListeners.forEach((fn) => fn());
}

export function usePinned(): string | null {
  return useSyncExternalStore(
    (fn) => {
      pinListeners.add(fn);
      return () => pinListeners.delete(fn);
    },
    () => pinned
  );
}
