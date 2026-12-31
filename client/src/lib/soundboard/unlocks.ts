import { useSyncExternalStore } from "react";
import { fetchSoundStates, type SoundState } from "../api";
import { loadAuthToken } from "../auth/storage";
import { canUseSound } from "./catalog";

// Quais sons do soundboard por conquista esta pessoa já abriu. O servidor é quem sabe (GET /api/profile/sounds); aqui fica uma
// cópia curta, trocada quando entra uma conquista de som, quando a bandeja abre ou quando a sessão muda. A trava é da interface:
// o soundboard não passa pelo servidor, e ouvir os outros continua livre para todos.

interface Snapshot {
  loaded: boolean;
  /** Convidado não ganha conquistas: os sons por conquista ficam trancados e a dica pede uma conta. */
  guest: boolean;
  states: readonly SoundState[];
  unlocked: ReadonlySet<string>;
}

const EMPTY: Snapshot = { loaded: false, guest: false, states: [], unlocked: new Set() };
let snapshot: Snapshot = EMPTY;
let owner: string | null = null;
let inflight: Promise<void> | null = null;
let fetchedAt = 0;
const listeners = new Set<() => void>();
/** Não pergunta de novo ao servidor dentro deste prazo (abrir e fechar a bandeja não gera uma chamada a cada vez). */
const FRESH_MS = 15_000;

function publish(next: Snapshot): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

/** Atualiza a lista. `force` ignora o prazo (uma conquista de som acabou de entrar). Nunca lança erro. */
export function refreshSoundUnlocks(force = false): Promise<void> {
  const who = loadAuthToken();
  if (who !== owner) {
    // Outra conta (ou saiu): o que estava guardado não vale.
    owner = who;
    fetchedAt = 0;
    publish(EMPTY);
  }
  if (inflight) return inflight;
  if (!force && snapshot.loaded && Date.now() - fetchedAt < FRESH_MS) return Promise.resolve();
  const started = owner;
  inflight = fetchSoundStates()
    .then(({ sounds, guest }) => {
      if (started !== owner) return;
      fetchedAt = Date.now();
      publish({ loaded: true, guest, states: sounds, unlocked: new Set(sounds.filter((s) => s.unlocked).map((s) => s.id)) });
    })
    .catch(() => undefined)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Eu posso soltar o som `id` agora? (Sem a lista carregada, só os básicos.) */
export function isSoundOpen(id: string): boolean {
  return canUseSound(id, snapshot.unlocked);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** A lista atual, para a bandeja e a Coleção. */
export function useSoundUnlocks(): Snapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => EMPTY);
}
