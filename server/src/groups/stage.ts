// Canais de palco: um canal de voz onde poucos falam (moderadores e speakers) e muitos ouvem (plateia).
//
// Quem fala é decidido aqui, no servidor, e vale no LiveKit: a plateia entra com o token sem permissão de publicar; ao ser
// convidada (ou ao sair do palco) a permissão muda na hora, sem reconectar (services/groupAccess.ts `applyStageAccess`).
// O estado do palco mora no próprio canal (`ChannelRecord.stage`), então não há migração: canais antigos não têm o campo.
//
// Quem é o quê:
//  - moderador: tem "stage.moderate" (Comandante, Oficiais e cargos com a permissão). Sempre pode falar.
//  - speaker: foi convidado (`speakers`) ou tem "stage.speak" (entra falando) e não saiu do palco nesta sessão (`benched`).
//  - plateia: todo o resto, e todos (menos os moderadores) quando o palco está fechado.
// Uma "sessão" do palco acaba quando um moderador fecha o palco ou quando a sala fica vazia: speakers, fila e saídas zeram.

import type { DbStore } from "../storage/database.js";
import type { ChannelRecord, GroupRecord, StageRecord } from "../storage/types.js";
import { STAGE_ACTOR, pushAudit } from "./audit.js";
import { authorizedGroup } from "./groups.js";
import { activeTimeout } from "./moderation.js";
import { fail, ok, type GroupResult } from "./result.js";
import { can, standingOf } from "./roles.js";

export const STAGE_LIMITS = {
  queueMax: 50,
  topicMax: 80,
  descriptionMax: 300,
} as const;

/** Quantos minutos a fila espera antes de promover sozinha (0 = desligado). */
export const AUTO_PROMOTE_OPTIONS: readonly number[] = [0, 1, 2, 5, 10, 15, 30];

/** Quem acabou de levantar a mão pode ainda não aparecer na lista de presença (ela atrasa uns segundos): esta folga evita sumir da fila. */
export const HAND_GRACE_MS = 15_000;

export type StageRole = "moderator" | "speaker" | "audience";

export type StageChannel = ChannelRecord & { stage: StageRecord };

export function isStageChannel(channel: ChannelRecord | undefined | null): channel is StageChannel {
  return !!channel && channel.type === "stage" && !!channel.stage;
}

export function findStageChannel(group: GroupRecord, channelId: string): StageChannel | null {
  const channel = group.channels.find((c) => c.id === channelId);
  return isStageChannel(channel) ? channel : null;
}

// ---- Texto do tópico ------------------------------------------------------------------------------------------

/** Texto de uma linha (ou de algumas, na descrição) sem caracteres de controle. `undefined` = não mexer; null = apagar. */
export function parseStageText(value: unknown, max: number, multiline: boolean): { ok: true; value: string | null | undefined } | { ok: false } {
  if (value === undefined) return { ok: true, value: undefined };
  if (value === null) return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false };
  let text = value.replace(/\r\n?/g, "\n");
  text = multiline ? text.replace(/[\u0000-\u0009\u000B-\u001F\u007F]+/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n") : text.replace(/[\u0000-\u001F\u007F]+/g, " ").replace(/\s+/g, " ");
  text = text.trim();
  if (text.length > max) return { ok: false };
  return { ok: true, value: text.length > 0 ? text : null };
}

export function newStageRecord(topic: string | null, description: string | null): StageRecord {
  return { topic, description };
}

// ---- Quem é quem ---------------------------------------------------------------------------------------------

/** O papel da pessoa no palco, ou null se ela não é do grupo (ou o canal não é de palco). */
export function stageRoleOf(group: GroupRecord, channel: ChannelRecord, subjectId: string): StageRole | null {
  const standing = standingOf(group, subjectId);
  if (!standing || !isStageChannel(channel)) return null;
  if (can(standing, "stage.moderate")) return "moderator";
  const stage = channel.stage;
  if (stage.closed) return "audience";
  if (stage.speakers?.includes(subjectId)) return "speaker";
  if (can(standing, "stage.speak") && !stage.benched?.includes(subjectId)) return "speaker";
  return "audience";
}

/**
 * O que a pessoa pode publicar numa chamada de palco. A plateia só escuta; moderadores e speakers falam (a voz no palco é
 * decidida pelas permissões do palco) e a câmera e a tela seguem o cargo ("call.video").
 */
export function stageAccess(role: StageRole, base: { video: boolean }): { speak: boolean; video: boolean } {
  return role === "audience" ? { speak: false, video: false } : { speak: true, video: base.video };
}

function canJoinCall(group: GroupRecord, subjectId: string, now: number): boolean {
  const standing = standingOf(group, subjectId);
  return can(standing, "call.connect") && activeTimeout(group, subjectId, now) === null;
}

function dropFromQueue(stage: StageRecord, subjectId: string): boolean {
  const before = stage.queue?.length ?? 0;
  if (!stage.queue || before === 0) return false;
  stage.queue = stage.queue.filter((e) => e.id !== subjectId);
  if (stage.queue.length === 0) delete stage.queue;
  return (stage.queue?.length ?? 0) !== before;
}

function addUnique(list: string[] | undefined, id: string): string[] {
  return list?.includes(id) ? list : [...(list ?? []), id];
}

function without(list: string[] | undefined, id: string): string[] | undefined {
  if (!list) return undefined;
  const next = list.filter((x) => x !== id);
  return next.length > 0 ? next : undefined;
}

function setOrDelete<K extends keyof StageRecord>(stage: StageRecord, key: K, value: StageRecord[K] | undefined): void {
  if (value === undefined) delete stage[key];
  else stage[key] = value;
}

/** Zera a sessão: speakers, saídas e fila. */
function resetSession(stage: StageRecord): void {
  delete stage.speakers;
  delete stage.benched;
  delete stage.queue;
}

// ---- Alterações -----------------------------------------------------------------------------------------------

export interface StageEdit {
  topic?: string | null;
  description?: string | null;
  autoPromoteMin?: number;
}

/** Edita o tópico, a descrição e a promoção automática. Exige "stage.moderate". */
export async function updateStage(db: DbStore, actorId: string, groupId: string, channelId: string, edit: StageEdit, now: number = Date.now()): Promise<GroupResult<StageRecord>> {
  if (edit.autoPromoteMin !== undefined && !AUTO_PROMOTE_OPTIONS.includes(edit.autoPromoteMin)) return fail("bad-input");
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "stage.moderate");
    if (!found.ok) return found;
    const channel = findStageChannel(found.value.group, channelId);
    if (!channel) return fail("not-found");
    const stage = channel.stage;
    const changed: string[] = [];
    if (edit.topic !== undefined && (stage.topic ?? null) !== edit.topic) {
      stage.topic = edit.topic;
      changed.push("tópico");
    }
    if (edit.description !== undefined && (stage.description ?? null) !== edit.description) {
      stage.description = edit.description;
      changed.push("descrição");
    }
    if (edit.autoPromoteMin !== undefined && (stage.autoPromoteMin ?? 0) !== edit.autoPromoteMin) {
      setOrDelete(stage, "autoPromoteMin", edit.autoPromoteMin === 0 ? undefined : edit.autoPromoteMin);
      changed.push("promoção automática");
    }
    if (changed.length > 0) pushAudit(data, found.value.group, { at: now, action: "stage.edit", actorId, detail: `${channel.name}: ${changed.join(", ")}`.slice(0, 120) });
    return ok(stage);
  });
}

/** Levantar a mão: entra no fim da fila. Repetir não é erro. Exige "stage.request", poder entrar em chamadas e palco aberto. */
export async function raiseHand(db: DbStore, actorId: string, groupId: string, channelId: string, now: number = Date.now()): Promise<GroupResult<{ position: number; changed: boolean }>> {
  return db.update((data) => {
    const group = data.groups.find((g) => g.id === groupId);
    const standing = group ? standingOf(group, actorId) : null;
    if (!group || !standing) return fail("not-found");
    const channel = findStageChannel(group, channelId);
    if (!channel) return fail("not-found");
    if (!can(standing, "stage.request") || !canJoinCall(group, actorId, now)) return fail("forbidden");
    const stage = channel.stage;
    if (stage.closed) return fail("stage-closed");
    // Moderadores e speakers já falam: não precisam de fila.
    if (stageRoleOf(group, channel, actorId) !== "audience") return ok({ position: 0, changed: false });
    const queue = stage.queue ?? [];
    const at = queue.findIndex((e) => e.id === actorId);
    if (at >= 0) return ok({ position: at + 1, changed: false });
    if (queue.length >= STAGE_LIMITS.queueMax) return fail("stage-full");
    stage.queue = [...queue, { id: actorId, at: now }];
    return ok({ position: stage.queue.length, changed: true });
  });
}

/** Baixar a mão: sai da fila. Repetir não é erro. */
export async function lowerHand(db: DbStore, actorId: string, groupId: string, channelId: string): Promise<GroupResult<{ changed: boolean }>> {
  return db.update((data) => {
    const group = data.groups.find((g) => g.id === groupId);
    if (!group || !standingOf(group, actorId)) return fail("not-found");
    const channel = findStageChannel(group, channelId);
    if (!channel) return fail("not-found");
    return ok({ changed: dropFromQueue(channel.stage, actorId) });
  });
}

/** Convida alguém (da fila ou não) a falar. Exige "stage.moderate". A pessoa precisa poder entrar em chamadas. */
export async function inviteToStage(db: DbStore, actorId: string, groupId: string, channelId: string, targetId: string, now: number = Date.now()): Promise<GroupResult<{ changed: boolean }>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "stage.moderate");
    if (!found.ok) return found;
    const group = found.value.group;
    const channel = findStageChannel(group, channelId);
    if (!channel) return fail("not-found");
    if (!standingOf(group, targetId)) return fail("not-found");
    const stage = channel.stage;
    if (stage.closed) return fail("stage-closed");
    if (!canJoinCall(group, targetId, now)) return fail("cannot-join");
    const before = stageRoleOf(group, channel, targetId);
    if (before === "moderator" || before === "speaker") {
      // Já fala. Só garante que saiu da fila.
      return ok({ changed: dropFromQueue(stage, targetId) });
    }
    stage.speakers = addUnique(stage.speakers, targetId);
    setOrDelete(stage, "benched", without(stage.benched, targetId));
    dropFromQueue(stage, targetId);
    pushAudit(data, group, { at: now, action: "stage.invite", actorId, targetId, detail: channel.name.slice(0, 60) });
    return ok({ changed: true });
  });
}

/**
 * Tira alguém do palco (vira plateia, sem reconectar). Se `targetId` é quem pede, é "sair do palco" e não precisa de permissão
 * nenhuma. Senão exige "stage.moderate", e um moderador de palco não pode ser tirado por outro. Também sai da fila.
 */
export async function removeFromStage(db: DbStore, actorId: string, groupId: string, channelId: string, targetId: string, now: number = Date.now()): Promise<GroupResult<{ changed: boolean }>> {
  return db.update((data) => {
    const group = data.groups.find((g) => g.id === groupId);
    const actor = group ? standingOf(group, actorId) : null;
    if (!group || !actor) return fail("not-found");
    const channel = findStageChannel(group, channelId);
    if (!channel) return fail("not-found");
    const self = targetId === actorId;
    if (!self && !can(actor, "stage.moderate")) return fail("forbidden");
    const target = standingOf(group, targetId);
    if (!target) return fail("not-found");
    const before = stageRoleOf(group, channel, targetId);
    // Moderadores sempre falam: nem eles saem nem outro os tira (a hierarquia do palco é a permissão).
    if (before === "moderator") return self ? ok({ changed: false }) : fail("hierarchy");
    const stage = channel.stage;
    let changed = dropFromQueue(stage, targetId);
    if (stage.speakers?.includes(targetId)) {
      setOrDelete(stage, "speakers", without(stage.speakers, targetId));
      changed = true;
    }
    if (can(target, "stage.speak") && !stage.benched?.includes(targetId) && !stage.closed) {
      stage.benched = addUnique(stage.benched, targetId);
      changed = true;
    }
    if (changed && !self) pushAudit(data, group, { at: now, action: "stage.remove", actorId, targetId, detail: channel.name.slice(0, 60) });
    return ok({ changed });
  });
}

/** Fecha o palco: todos viram plateia (menos os moderadores), a fila zera e ninguém levanta a mão. Exige "stage.moderate". */
export async function closeStage(db: DbStore, actorId: string, groupId: string, channelId: string, now: number = Date.now()): Promise<GroupResult<{ changed: boolean }>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "stage.moderate");
    if (!found.ok) return found;
    const channel = findStageChannel(found.value.group, channelId);
    if (!channel) return fail("not-found");
    const stage = channel.stage;
    const had = !!stage.closed;
    resetSession(stage);
    if (had) return ok({ changed: false });
    stage.closed = true;
    pushAudit(data, found.value.group, { at: now, action: "stage.close", actorId, detail: channel.name.slice(0, 60) });
    return ok({ changed: true });
  });
}

/** Reabre um palco fechado. Exige "stage.moderate". */
export async function openStage(db: DbStore, actorId: string, groupId: string, channelId: string, now: number = Date.now()): Promise<GroupResult<{ changed: boolean }>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "stage.moderate");
    if (!found.ok) return found;
    const channel = findStageChannel(found.value.group, channelId);
    if (!channel) return fail("not-found");
    if (!channel.stage.closed) return ok({ changed: false });
    delete channel.stage.closed;
    pushAudit(data, found.value.group, { at: now, action: "stage.open", actorId, detail: channel.name.slice(0, 60) });
    return ok({ changed: true });
  });
}

/** A sala do palco ficou vazia: a sessão acaba (speakers convidados, fila e saídas zeram). Devolve se algo mudou. */
export async function resetStageSession(db: DbStore, groupId: string, channelId: string): Promise<boolean> {
  const group = db.get().groups.find((g) => g.id === groupId);
  const channel = group ? findStageChannel(group, channelId) : null;
  if (!channel) return false;
  const s = channel.stage;
  if (!s.speakers && !s.benched && !s.queue) return false;
  return db.update((data) => {
    const live = data.groups.find((g) => g.id === groupId);
    const current = live ? findStageChannel(live, channelId) : null;
    if (!current) return false;
    const had = !!(current.stage.speakers || current.stage.benched || current.stage.queue);
    resetSession(current.stage);
    return had;
  });
}

export interface AutoPromotion {
  groupId: string;
  channelId: string;
  subjectIds: string[];
}

/**
 * Promove quem espera na fila há `autoPromoteMin` minutos ou mais (só nos palcos abertos que ligaram isto). Também limpa da fila
 * quem já saiu da constelação. Quem chama aplica as permissões no LiveKit (`applyStageAccess`).
 */
export async function autoPromoteDue(db: DbStore, now: number = Date.now()): Promise<AutoPromotion[]> {
  const wanted = db.get().groups.some((g) => g.channels.some((c) => isStageChannel(c) && !c.stage.closed && (c.stage.autoPromoteMin ?? 0) > 0 && (c.stage.queue?.length ?? 0) > 0));
  if (!wanted) return [];
  return db.update((data) => {
    const done: AutoPromotion[] = [];
    for (const group of data.groups) {
      for (const channel of group.channels) {
        if (!isStageChannel(channel)) continue;
        const stage = channel.stage;
        const minutes = stage.autoPromoteMin ?? 0;
        if (stage.closed || minutes <= 0 || !stage.queue?.length) continue;
        const promoted: string[] = [];
        for (const entry of [...stage.queue]) {
          if (!standingOf(group, entry.id)) {
            dropFromQueue(stage, entry.id);
            continue;
          }
          if (now - entry.at < minutes * 60_000) continue;
          if (!canJoinCall(group, entry.id, now)) continue;
          stage.speakers = addUnique(stage.speakers, entry.id);
          setOrDelete(stage, "benched", without(stage.benched, entry.id));
          dropFromQueue(stage, entry.id);
          promoted.push(entry.id);
          pushAudit(data, group, { at: now, action: "stage.invite", actorId: STAGE_ACTOR, targetId: entry.id, detail: `${channel.name} (fila: ${minutes} min)`.slice(0, 80) });
        }
        if (promoted.length > 0) done.push({ groupId: group.id, channelId: channel.id, subjectIds: promoted });
      }
    }
    return done;
  });
}

// ---- O que o app recebe ---------------------------------------------------------------------------------------

export interface StageQueueView {
  id: string;
  name: string;
  at: number;
}

export interface StageView {
  topic: string | null;
  description: string | null;
  closed: boolean;
  /** Minutos de espera até a promoção automática (0 = desligada). */
  autoPromoteMin: number;
  /** Quem modera o palco (ids), para o app marcar com o selo de moderador. */
  moderators: string[];
  /** Quem fala sem ser moderador (ids). */
  speakers: string[];
  /** A fila de "levantar mão", do mais antigo para o mais novo. */
  queue: StageQueueView[];
  /** O papel de quem pediu. */
  myRole: StageRole;
  myHand: boolean;
  canModerate: boolean;
  /** Quem pediu pode levantar a mão agora (tem a permissão, o palco está aberto e ainda está na plateia). */
  canRequest: boolean;
}

/**
 * Monta o palco para o app. `present`: quem está na sala agora (null = não se sabe, então ninguém é escondido da fila);
 * a fila só mostra gente que ainda é do grupo e que está na sala (ou levantou a mão há pouco).
 */
export function buildStageView(
  group: GroupRecord,
  channel: ChannelRecord,
  subjectId: string,
  present: ReadonlySet<string> | null,
  nameOf: (subjectId: string) => string,
  now: number = Date.now()
): StageView | null {
  if (!isStageChannel(channel)) return null;
  const stage = channel.stage;
  const moderators: string[] = [];
  const speakers: string[] = [];
  for (const id of group.memberIds) {
    const role = stageRoleOf(group, channel, id);
    if (role === "moderator") moderators.push(id);
    else if (role === "speaker") speakers.push(id);
  }
  const queue = (stage.queue ?? [])
    .filter((e) => standingOf(group, e.id) && (present === null || present.has(e.id) || now - e.at < HAND_GRACE_MS))
    .map((e) => ({ id: e.id, name: nameOf(e.id), at: e.at }));
  const myRole = stageRoleOf(group, channel, subjectId) ?? "audience";
  const standing = standingOf(group, subjectId);
  return {
    topic: stage.topic ?? null,
    description: stage.description ?? null,
    closed: !!stage.closed,
    autoPromoteMin: stage.autoPromoteMin ?? 0,
    moderators,
    speakers,
    queue,
    myRole,
    myHand: queue.some((e) => e.id === subjectId),
    canModerate: can(standing, "stage.moderate"),
    canRequest: can(standing, "stage.request") && !stage.closed && myRole === "audience",
  };
}
