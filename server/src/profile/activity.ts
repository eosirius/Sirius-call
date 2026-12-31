// Medição de uso, feita no servidor: quem está em chamada, quem transmite, quem assiste, quem escreve.
// Nada disto vem do navegador (exceto o aviso "estou assistindo", que o servidor confere contra a sala).

import type { DbStore } from "../storage/database.js";
import type { UserRecord, UserStats } from "../storage/types.js";
import { awardEarned, awardEvents, emptyStats } from "./achievements.js";
import { announceUnlocks } from "./unlocks.js";

export const TICK_MS = 60_000;
/** Teto de segundos creditados de uma vez (se o servidor ficou parado, não inventamos tempo). */
export const MAX_CREDIT_SECONDS = 90;
/** Um aviso de "assistindo" só vale se passou quase um minuto desde o último. */
const MIN_WATCH_GAP_MS = 45_000;

/** O que o rastreador precisa saber de cada sala (é um recorte do que o LiveKit devolve). */
export interface PresenceRoom {
  name: string;
  participants: { identity: string; sharing?: boolean }[];
}

/** O id da pessoa dentro da identidade do LiveKit ("<id>.<sufixo>"). */
export function subjectOfIdentity(identity: string): string {
  const dot = identity.indexOf(".");
  return dot === -1 ? identity : identity.slice(0, dot);
}

/** O dia no horário de Brasília (UTC-3), como "AAAA-MM-DD". */
export function dayKey(now: number): string {
  return new Date(now - 3 * 3600_000).toISOString().slice(0, 10);
}

function statsOf(user: UserRecord) {
  if (!user.stats) user.stats = emptyStats();
  return user.stats;
}

function touchDay(user: UserRecord, now: number): void {
  const stats = statsOf(user);
  const today = dayKey(now);
  if (stats.lastDay !== today) {
    // Dia seguinte ao último dia de uso = a sequência continua; qualquer outra coisa recomeça em 1.
    stats.streak = stats.lastDay === dayKey(now - 24 * 3600_000) ? (stats.streak ?? 1) + 1 : 1;
    stats.bestStreak = Math.max(stats.bestStreak ?? 0, stats.streak);
    stats.lastDay = today;
    stats.activeDays += 1;
  }
}

/** A sequência de hoje: vale se a pessoa usou hoje ou ontem (ainda dá tempo de continuar); passou disso, zerou. */
export function currentStreak(stats: UserStats | undefined, now: number): number {
  if (!stats || !stats.lastDay) return 0;
  const alive = stats.lastDay === dayKey(now) || stats.lastDay === dayKey(now - 24 * 3600_000);
  return alive ? (stats.streak ?? 1) : 0;
}

/** Soma uma mensagem enviada (só contas têm uso). Nunca deixa uma falha daqui derrubar o envio. */
export async function recordMessage(db: DbStore, subjectId: string, now: number = Date.now()): Promise<void> {
  if (!db.get().users.some((u) => u.id === subjectId)) return;
  const won = await db.update((data): string[] => {
    const user = data.users.find((u) => u.id === subjectId);
    if (!user) return [];
    statsOf(user).messages += 1;
    touchDay(user, now);
    return awardEarned(user, now);
  });
  announceUnlocks(subjectId, won);
}

/** Salas com pelo menos duas pessoas diferentes (duas abas da mesma pessoa não contam como "com mais gente"). */
function livelyRooms(rooms: PresenceRoom[]): PresenceRoom[] {
  return rooms.filter((r) => new Set(r.participants.map((p) => subjectOfIdentity(p.identity))).size >= 2);
}

/**
 * Credita `elapsedSeconds` a quem está numa chamada com mais gente agora; a quem transmite, também como tempo de transmissão.
 * Chamada a cada minuto pelo rastreador. Devolve quantas contas receberam crédito.
 */
export async function creditPresence(db: DbStore, rooms: PresenceRoom[], elapsedSeconds: number, now: number = Date.now()): Promise<number> {
  const seconds = Math.max(0, Math.min(MAX_CREDIT_SECONDS, Math.round(elapsedSeconds)));
  const present = new Map<string, { sharing: boolean }>();
  for (const room of livelyRooms(rooms)) {
    for (const p of room.participants) {
      const id = subjectOfIdentity(p.identity);
      const entry = present.get(id) ?? { sharing: false };
      if (p.sharing) entry.sharing = true;
      present.set(id, entry);
    }
  }
  if (present.size === 0 || seconds === 0) return 0;

  const unlocked = new Map<string, string[]>();
  const credited = await db.update((data) => {
    let credited = 0;
    for (const [id, entry] of present) {
      const user = data.users.find((u) => u.id === id);
      if (!user) continue; // convidados não têm conquistas
      const stats = statsOf(user);
      stats.callSeconds += seconds;
      if (entry.sharing) stats.streamSeconds += seconds;
      touchDay(user, now);
      const won = [...awardEarned(user, now), ...awardEvents(user, now)];
      if (won.length > 0) unlocked.set(id, won);
      credited += 1;
    }
    return credited;
  });
  for (const [id, won] of unlocked) announceUnlocks(id, won);
  return credited;
}

const lastWatch = new Map<string, number>();

/**
 * "Estou assistindo": o client avisa a cada minuto enquanto assiste. O servidor só credita se a pessoa
 * está mesmo numa sala com mais gente e outra pessoa está transmitindo ali; e no máximo um crédito por minuto.
 */
export async function creditWatching(db: DbStore, rooms: PresenceRoom[], subjectId: string, now: number = Date.now()): Promise<boolean> {
  const last = lastWatch.get(subjectId);
  if (last !== undefined && now - last < MIN_WATCH_GAP_MS) return false;

  const watching = livelyRooms(rooms).some(
    (room) =>
      room.participants.some((p) => subjectOfIdentity(p.identity) === subjectId) &&
      room.participants.some((p) => p.sharing && subjectOfIdentity(p.identity) !== subjectId)
  );
  if (!watching) return false;

  const seconds = last === undefined ? 60 : Math.min(MAX_CREDIT_SECONDS, Math.round((now - last) / 1000));
  lastWatch.set(subjectId, now);
  for (const [id, at] of lastWatch) if (now - at > 10 * 60_000) lastWatch.delete(id);

  const result = await db.update((data): { ok: boolean; won: string[] } => {
    const user = data.users.find((u) => u.id === subjectId);
    if (!user) return { ok: false, won: [] };
    statsOf(user).watchSeconds += seconds;
    touchDay(user, now);
    return { ok: true, won: awardEarned(user, now) };
  });
  announceUnlocks(subjectId, result.won);
  return result.ok;
}

/** Só para os testes: esquece os avisos de "assistindo". */
export function resetWatchMemory(): void {
  lastWatch.clear();
}

/** Liga o rastreador: a cada minuto, olha as salas e credita o tempo. Falhas do LiveKit só pulam aquele minuto. */
export function startActivityTracker(db: DbStore, getRooms: () => Promise<PresenceRoom[]>): () => void {
  let last = Date.now();
  const timer = setInterval(() => {
    const now = Date.now();
    const elapsed = (now - last) / 1000;
    last = now;
    getRooms()
      .then((rooms) => creditPresence(db, rooms, elapsed, now))
      .catch((err: unknown) => {
        console.warn("Atividade: não foi possível medir este minuto:", err instanceof Error ? err.message : err);
      });
  }, TICK_MS);
  timer.unref();
  return () => clearInterval(timer);
}
