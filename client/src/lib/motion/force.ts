// "Animar mesmo com o sistema pedindo menos movimento": escolha opcional da pessoa. Alguns computadores (máquina virtual, área
// de trabalho remota, modo de economia) vêm com as animações do Windows desligadas, o que o navegador informa como
// prefers-reduced-motion e deixa banners, molduras e os eventos dos temas parados sem a pessoa saber por quê.
// Com esta opção ligada o CSS ignora SÓ essa preferência do sistema (`<html data-motion-force="on">`). A opção do próprio
// app "Reduzir animações dos banners" e o modo desempenho (durante a transmissão de tela) continuam valendo.

const STORAGE_KEY = "discord-lite:force-motion";
const NOTICE_KEY = "discord-lite:motion-notice";

export function loadForceMotion(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

export function saveForceMotion(force: boolean): void {
  try {
    if (force) localStorage.setItem(STORAGE_KEY, "on");
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sem armazenamento: vale só nesta sessão.
  }
}

export function applyForceMotion(force: boolean): void {
  if (typeof document === "undefined") return;
  if (force) document.documentElement.dataset.motionForce = "on";
  else delete document.documentElement.dataset.motionForce;
}

/** O sistema está pedindo menos movimento agora? */
export function systemWantsReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** A pessoa já viu (e dispensou) o aviso sobre animações desligadas no sistema? */
export function noticeSeen(): boolean {
  try {
    return localStorage.getItem(NOTICE_KEY) === "seen";
  } catch {
    return false;
  }
}

export function markNoticeSeen(): void {
  try {
    localStorage.setItem(NOTICE_KEY, "seen");
  } catch {
    // Sem armazenamento: o aviso volta na próxima vez, sem problema.
  }
}
