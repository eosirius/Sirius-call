// AutoMod: regras automáticas de uma constelação (palavras, links, spam, menções demais e contas novas).
//
// Quem tem "messages.moderate" (Comandante, Oficiais e cargos com a permissão) nunca é barrado pelo AutoMod.
// As regras valem em todos os canais da constelação e só para texto/legenda (figurinhas e mídias só contam para o spam).
// Escolhas de segurança: a lista de palavras aceita `*` (qualquer sequência de letras), mas NÃO expressões regulares:
// um padrão malfeito de um moderador poderia travar o servidor inteiro (Node roda tudo numa linha só).

import type { DbStore } from "../storage/database.js";
import type { AutomodAction, AutomodRecord, AutomodRuleRecord, AutomodRuleType, GroupRecord, HeldMessageRecord } from "../storage/types.js";
import { newId } from "../auth/sessions.js";
import { foldText } from "../search/fold.js";
import { AUTOMOD_ACTOR, pushAudit } from "./audit.js";
import { authorizedGroup } from "./groups.js";
import { formatDuration, TIMEOUT_LIMITS, writeTimeout } from "./moderation.js";
import { fail, ok, type GroupResult } from "./result.js";

export const AUTOMOD_TYPES: readonly AutomodRuleType[] = ["words", "links", "spam", "mentions", "new-users"];

export const AUTOMOD_LIMITS = {
  maxWords: 100,
  wordMin: 2,
  wordMax: 40,
  maxStars: 3,
  maxDomains: 50,
  domainMax: 80,
  spamCount: { min: 2, max: 20, default: 5 },
  spamWindowSec: { min: 3, max: 120, default: 10 },
  mentions: { min: 1, max: 50, default: 5 },
  newUserHours: { min: 1, max: 168, default: 24 },
  defaultTimeoutMs: 10 * 60 * 1000,
  /** Quantas mensagens retidas ficam na fila (as mais velhas saem primeiro). */
  held: 50,
  /** Mesma pessoa e mesma regra: no máximo uma linha no registro por este tempo (o registro tem só 300 linhas). */
  logEveryMs: 60_000,
} as const;

const ACTIONS: readonly AutomodAction[] = ["delete", "alert", "timeout"];

export function emptyAutomod(): AutomodRecord {
  return { rules: [], held: [] };
}

export function automodOf(group: GroupRecord): AutomodRecord {
  return group.automod ?? emptyAutomod();
}

export function ruleOf(group: GroupRecord, type: AutomodRuleType): AutomodRuleRecord | null {
  return automodOf(group).rules.find((r) => r.type === type && r.enabled) ?? null;
}

// ---- Ler e validar a configuração ---------------------------------------------------------------------------------

export function isAutomodType(value: unknown): value is AutomodRuleType {
  return typeof value === "string" && (AUTOMOD_TYPES as readonly string[]).includes(value);
}

function intIn(value: unknown, range: { min: number; max: number; default: number }): number | null {
  if (value === undefined || value === null) return range.default;
  if (typeof value !== "number" || !Number.isInteger(value) || value < range.min || value > range.max) return null;
  return value;
}

/** Uma palavra da lista: minúscula, sem acento, só letras/números/espaço/-/_ e `*`. null = inválida. */
export function cleanWord(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = foldText(raw).replace(/\s+/g, " ").trim().replace(/\*{2,}/g, "*");
  if (text.length < AUTOMOD_LIMITS.wordMin || text.length > AUTOMOD_LIMITS.wordMax) return null;
  if (!/^[\p{L}\p{N} _*-]+$/u.test(text)) return null;
  if ((text.match(/\*/g) ?? []).length > AUTOMOD_LIMITS.maxStars) return null;
  if (text.replace(/[*\s]/g, "").length < 2) return null;
  return text;
}

/** Um domínio permitido: "youtube.com" (aceita colado com https:// e caminho). null = inválido. */
export function cleanDomain(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const host = raw.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/^www\./, "").split(/[/?#:]/)[0];
  if (host.length < 3 || host.length > AUTOMOD_LIMITS.domainMax) return null;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return null;
  return host;
}

function cleanList<T>(raw: unknown, clean: (v: unknown) => T | null, max: number): T[] | null {
  if (!Array.isArray(raw) || raw.length > max * 2) return null;
  const out: T[] = [];
  for (const item of raw) {
    const value = clean(item);
    if (value === null) {
      if (typeof item === "string" && item.trim() === "") continue; // linha em branco
      return null;
    }
    if (!out.includes(value)) out.push(value);
  }
  return out.length > max ? null : out;
}

/** Valida e normaliza uma regra vinda do app. null = pedido inválido. */
export function parseRule(type: AutomodRuleType, raw: unknown): AutomodRuleRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as Record<string, unknown>;
  const enabled = body.enabled === undefined ? true : body.enabled === true;
  const rule: AutomodRuleRecord = { type, enabled, action: "delete" };

  if (type === "new-users") {
    const hours = intIn(body.hours, AUTOMOD_LIMITS.newUserHours);
    if (hours === null) return null;
    rule.hours = hours;
    return rule; // a ação é sempre "reter para revisão"
  }

  const action = body.action === undefined ? (type === "spam" ? "timeout" : "delete") : body.action;
  if (typeof action !== "string" || !(ACTIONS as readonly string[]).includes(action)) return null;
  rule.action = action as AutomodAction;
  if (rule.action === "timeout") {
    const ms = body.durationMs === undefined ? AUTOMOD_LIMITS.defaultTimeoutMs : body.durationMs;
    if (typeof ms !== "number" || !Number.isInteger(ms) || ms < TIMEOUT_LIMITS.minMs || ms > TIMEOUT_LIMITS.maxMs) return null;
    rule.durationMs = ms;
  }

  if (type === "words") {
    const words = cleanList(body.words, cleanWord, AUTOMOD_LIMITS.maxWords);
    if (!words) return null;
    rule.words = words;
  } else if (type === "links") {
    const domains = cleanList(body.allowedDomains, cleanDomain, AUTOMOD_LIMITS.maxDomains);
    if (!domains) return null;
    rule.allowedDomains = domains;
  } else if (type === "spam") {
    const count = intIn(body.count, AUTOMOD_LIMITS.spamCount);
    const windowSec = intIn(body.windowSec, AUTOMOD_LIMITS.spamWindowSec);
    if (count === null || windowSec === null) return null;
    rule.count = count;
    rule.windowSec = windowSec;
  } else if (type === "mentions") {
    const max = intIn(body.max, AUTOMOD_LIMITS.mentions);
    if (max === null) return null;
    rule.max = max;
  }
  return rule;
}

/** Grava (ou troca) a regra do tipo. Exige "messages.moderate". */
export async function setAutomodRule(
  db: DbStore,
  actorId: string,
  groupId: string,
  type: AutomodRuleType,
  raw: unknown,
  now: number = Date.now()
): Promise<GroupResult<AutomodRuleRecord>> {
  const rule = parseRule(type, raw);
  if (!rule) return fail("bad-input");
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "messages.moderate");
    if (!found.ok) return found;
    const group = found.value.group;
    const current = automodOf(group);
    group.automod = { ...current, rules: [...current.rules.filter((r) => r.type !== type), rule] };
    pushAudit(data, group, { at: now, action: "automod.edit", actorId, detail: `${RULE_LABEL[type]}: ${rule.enabled ? "ligada" : "desligada"}` });
    return ok(rule);
  });
}

/** Apaga a regra do tipo (volta ao padrão: desligada). */
export async function deleteAutomodRule(db: DbStore, actorId: string, groupId: string, type: AutomodRuleType, now: number = Date.now()): Promise<GroupResult<true>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "messages.moderate");
    if (!found.ok) return found;
    const group = found.value.group;
    const current = automodOf(group);
    if (!current.rules.some((r) => r.type === type)) return ok(true as const);
    group.automod = { ...current, rules: current.rules.filter((r) => r.type !== type) };
    pushAudit(data, group, { at: now, action: "automod.edit", actorId, detail: `${RULE_LABEL[type]}: removida` });
    return ok(true as const);
  });
}

export const RULE_LABEL: Record<AutomodRuleType, string> = {
  words: "palavras bloqueadas",
  links: "links",
  spam: "spam",
  mentions: "menções demais",
  "new-users": "contas novas",
};

// ---- Avaliar uma mensagem ----------------------------------------------------------------------------------------

export interface AutomodHit {
  rule: AutomodRuleType;
  /** "hold" = reter para revisão (só a regra de contas novas). */
  action: AutomodAction | "hold";
  durationMs?: number;
  /** Curto, para a pessoa e para o registro: "palavra bloqueada", "link não permitido"... */
  reason: string;
}

export interface AutomodInput {
  group: GroupRecord;
  subjectId: string;
  text: string;
  kind: "text" | "sticker" | "media";
  /** Há quanto tempo a conta existe (ms), ou null se não dá para saber. */
  accountAgeMs: number | null;
  now: number;
}

const compiled = new WeakMap<AutomodRuleRecord, RegExp[]>();

function wordPatterns(rule: AutomodRuleRecord): RegExp[] {
  let list = compiled.get(rule);
  if (!list) {
    list = (rule.words ?? []).map((word) => {
      const body = word
        .split("*")
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+"))
        .join("[\\p{L}\\p{N}]*");
      return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, "u");
    });
    compiled.set(rule, list);
  }
  return list;
}

const LINK_RE =
  /(?:https?:\/\/|www\.)[^\s<>"')]+|(?<![@\p{L}\p{N}._-])(?:[a-z0-9-]+\.)+(?:com|net|org|br|io|gg|tv|me|app|dev|co|link|xyz|ly|be|gl|to|info|biz|us|uk|pt|ai|cc|ru|tk|ml|ga|cf|gq)\b(?:\/[^\s<>"')]*)?/giu;

/** Os domínios dos links que aparecem no texto. */
export function linkHosts(text: string): string[] {
  const hosts: string[] = [];
  for (const match of text.toLowerCase().matchAll(LINK_RE)) {
    const host = match[0].replace(/^[a-z]+:\/\//, "").replace(/^www\./, "").split(/[/?#:]/)[0];
    if (host) hosts.push(host);
  }
  return hosts;
}

const MENTION_RE = /(^|[\s(])@[\p{L}\p{N}_]/gu;

/** Quantas menções (@algo) o texto tem. */
export function countMentions(text: string): number {
  return [...text.matchAll(MENTION_RE)].length;
}

const spamTimes = new Map<string, number[]>();
const SPAM_MEMORY_MAX = 10_000;

/** Só para os testes. */
export function resetAutomodMemory(): void {
  spamTimes.clear();
  lastLogged.clear();
}

/** Todas as regras que a mensagem quebra (vazio = pode seguir). Conte o spam aqui: cada chamada é uma tentativa de enviar. */
export function evaluateAutomod(input: AutomodInput): AutomodHit[] {
  const { group, subjectId, text, kind, now } = input;
  const hits: AutomodHit[] = [];
  const automod = automodOf(group);
  if (automod.rules.length === 0) return hits;
  const hit = (rule: AutomodRuleRecord, reason: string): void => {
    hits.push({ rule: rule.type, action: rule.action, durationMs: rule.durationMs, reason });
  };

  if (kind !== "sticker" && text.trim().length > 0) {
    const words = ruleOf(group, "words");
    if (words?.words && words.words.length > 0) {
      const folded = foldText(text);
      if (wordPatterns(words).some((re) => re.test(folded))) hit(words, "palavra bloqueada");
    }

    const links = ruleOf(group, "links");
    if (links) {
      const allowed = links.allowedDomains ?? [];
      const bad = linkHosts(text).find((host) => !allowed.some((d) => host === d || host.endsWith(`.${d}`)));
      if (bad) hit(links, "link não permitido");
    }

    const mentions = ruleOf(group, "mentions");
    if (mentions) {
      const count = countMentions(text);
      if (count > (mentions.max ?? AUTOMOD_LIMITS.mentions.default)) hit(mentions, `menções demais (${count})`);
    }
  }

  const spam = ruleOf(group, "spam");
  if (spam) {
    const key = `${group.id}|${subjectId}`;
    const windowMs = (spam.windowSec ?? AUTOMOD_LIMITS.spamWindowSec.default) * 1000;
    if (spamTimes.size >= SPAM_MEMORY_MAX) spamTimes.clear();
    const times = (spamTimes.get(key) ?? []).filter((t) => now - t < windowMs);
    times.push(now);
    spamTimes.set(key, times);
    const limit = spam.count ?? AUTOMOD_LIMITS.spamCount.default;
    if (times.length >= limit) {
      spamTimes.delete(key); // depois de pegar, a contagem recomeça
      hit(spam, `spam (${limit} mensagens em ${spam.windowSec ?? AUTOMOD_LIMITS.spamWindowSec.default} s)`);
    }
  }

  const fresh = ruleOf(group, "new-users");
  if (fresh && kind === "text" && text.trim().length > 0 && input.accountAgeMs !== null) {
    const hours = fresh.hours ?? AUTOMOD_LIMITS.newUserHours.default;
    if (input.accountAgeMs < hours * 3_600_000) hits.push({ rule: "new-users", action: "hold", reason: `conta com menos de ${hours} h` });
  }
  return hits;
}

// ---- Aplicar o resultado -----------------------------------------------------------------------------------------

export type AutomodOutcome =
  | { kind: "pass" }
  | { kind: "blocked"; message: string; timedOut: boolean }
  | { kind: "held"; message: string };

const lastLogged = new Map<string, number>();

function preview(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, 100);
}

const ACTION_LABEL: Record<AutomodHit["action"], string> = {
  delete: "apagada",
  alert: "só aviso",
  timeout: "timeout",
  hold: "retida",
};

export interface AutomodContext {
  groupId: string;
  subjectId: string;
  authorName: string;
  channelId: string;
  channelName: string;
  text: string;
  now: number;
}

/**
 * Faz o que as regras mandam: registra, dá timeout, retém ou só avisa. Devolve se a mensagem pode seguir.
 * (Quem tem timeout dado aqui perde também as chamadas: a rota chama `applyGroupCallAccess` quando `timedOut`.)
 */
export async function enforceAutomod(db: DbStore, hits: AutomodHit[], ctx: AutomodContext): Promise<AutomodOutcome> {
  if (hits.length === 0) return { kind: "pass" };
  const timeoutHit = hits.find((h) => h.action === "timeout");
  const deleteHit = hits.find((h) => h.action === "delete");
  const holdHit = hits.find((h) => h.action === "hold");
  const blocking = timeoutHit ?? deleteHit ?? null;

  await db.update((data) => {
    const group = data.groups.find((g) => g.id === ctx.groupId);
    if (!group) return;
    for (const h of hits) {
      if (h.action === "hold" && blocking) continue; // retida só se nada a barrou
      const logKey = `${ctx.groupId}|${ctx.subjectId}|${h.rule}|${h.action}`;
      const last = lastLogged.get(logKey);
      const quiet = last !== undefined && ctx.now - last < AUTOMOD_LIMITS.logEveryMs;
      if (!quiet) {
        lastLogged.set(logKey, ctx.now);
        pushAudit(data, group, {
          at: ctx.now,
          action: h.action === "alert" ? "automod.alert" : "automod.trigger",
          actorId: AUTOMOD_ACTOR,
          targetId: ctx.subjectId,
          detail: `${RULE_LABEL[h.rule]} · ${ACTION_LABEL[h.action]} · «${preview(ctx.text)}»`.slice(0, 200),
        });
      }
    }
    if (timeoutHit) {
      const ms = timeoutHit.durationMs ?? AUTOMOD_LIMITS.defaultTimeoutMs;
      writeTimeout(group, ctx.subjectId, ctx.now + ms, AUTOMOD_ACTOR, `AutoMod: ${timeoutHit.reason}`, ctx.now);
    }
    if (!blocking && holdHit) {
      const current = automodOf(group);
      const held: HeldMessageRecord = {
        id: newId("held"),
        at: ctx.now,
        authorId: ctx.subjectId,
        authorName: ctx.authorName,
        channelId: ctx.channelId,
        channelName: ctx.channelName,
        body: ctx.text,
      };
      const queue = [...current.held, held];
      group.automod = { ...current, held: queue.length > AUTOMOD_LIMITS.held ? queue.slice(queue.length - AUTOMOD_LIMITS.held) : queue };
    }
  });

  if (timeoutHit) {
    return { kind: "blocked", timedOut: true, message: `AutoMod: ${timeoutHit.reason}. Você ficou em timeout por ${formatDuration(timeoutHit.durationMs ?? AUTOMOD_LIMITS.defaultTimeoutMs)}.` };
  }
  if (deleteHit) return { kind: "blocked", timedOut: false, message: `Sua mensagem foi bloqueada pelo AutoMod (${deleteHit.reason}).` };
  if (holdHit) return { kind: "held", message: "Sua conta é nova: a mensagem foi enviada para a revisão dos moderadores e aparece no canal se for aprovada." };
  return { kind: "pass" }; // só avisos
}

// ---- Fila de mensagens retidas -----------------------------------------------------------------------------------

/** A fila de uma constelação (da mais antiga para a mais nova). Exige "messages.moderate". */
export function listHeld(db: DbStore, actorId: string, groupId: string): GroupResult<HeldMessageRecord[]> {
  const found = authorizedGroup(db.get().groups, actorId, groupId, "messages.moderate");
  if (!found.ok) return found;
  return ok(automodOf(found.value.group).held);
}

/** Procura uma mensagem retida (sem tirar da fila). */
export function findHeld(db: DbStore, actorId: string, groupId: string, heldId: string): GroupResult<HeldMessageRecord> {
  const list = listHeld(db, actorId, groupId);
  if (!list.ok) return list;
  const held = list.value.find((h) => h.id === heldId);
  return held ? ok(held) : fail("not-found");
}

/** Tira da fila e registra a decisão. */
export async function finishHeld(db: DbStore, actorId: string, groupId: string, heldId: string, approved: boolean, now: number = Date.now()): Promise<GroupResult<HeldMessageRecord>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "messages.moderate");
    if (!found.ok) return found;
    const group = found.value.group;
    const current = automodOf(group);
    const held = current.held.find((h) => h.id === heldId);
    if (!held) return fail("not-found");
    group.automod = { ...current, held: current.held.filter((h) => h.id !== heldId) };
    pushAudit(data, group, { at: now, action: "automod.review", actorId, targetId: held.authorId, detail: `${approved ? "aprovada" : "recusada"} · #${held.channelName}`.slice(0, 120) });
    return ok(held);
  });
}
