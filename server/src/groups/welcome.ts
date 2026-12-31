import { isPrivateChannel } from "./channelAccess.js";
import { randomUUID } from "node:crypto";
import { isGuestId } from "../auth/sessions.js";
import type { DbStore } from "../storage/database.js";
import type {
  GroupRecord,
  WelcomeAnswerRecord,
  WelcomeOptionRecord,
  WelcomeQuestionRecord,
  WelcomeQuestionType,
  WelcomeScreenRecord,
} from "../storage/types.js";
import { displayNameOf } from "./audit.js";
import { authorizedGroup } from "./groups.js";
import { parseGalleryIcon } from "./icons.js";
import { fail, ok, type GroupResult } from "./result.js";
import { standingOf } from "./roles.js";

/**
 * Acolhimento da constelação (como o "Acolhimento" do Discord): uma tela com perguntas que quem acabou de entrar responde
 * antes de abrir o chat. O Comandante monta (groups.edit); cada resposta pode dar um cargo personalizado (escolha) ou levar a
 * pessoa a um canal (`channel_select`). Quem já estava na constelação quando a tela foi ligada nunca a vê.
 */

export const WELCOME_LIMITS = {
  titleMax: 100,
  descriptionMax: 500,
  questionMax: 200,
  optionMax: 80,
  textAnswerMax: 500,
  questions: 10,
  optionsPerQuestion: 10,
} as const;

/** Resultado das operações do Acolhimento: o de sempre, mais "invalid" (preenchimento errado, com a mensagem para a pessoa). */
export type WelcomeResult<T> = GroupResult<T> | { ok: false; error: "invalid"; message: string };

const QUESTION_TYPES: readonly WelcomeQuestionType[] = ["single_choice", "multiple_choice", "text", "channel_select"];
const ID = /^[A-Za-z0-9_-]{1,40}$/;

function clean(value: unknown, max: number, { multiline = false }: { multiline?: boolean } = {}): string | null {
  if (typeof value !== "string") return null;
  const text = (multiline ? value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "") : value.replace(/[\u0000-\u001f\u007f]/g, ""))
    .replace(multiline ? /[ \t]+/g : /\s+/g, " ")
    .trim();
  return text.length > max ? null : text;
}

const shortId = (): string => randomUUID().replace(/-/g, "").slice(0, 12);

// ---- Configuração (Comandante) ------------------------------------------------------------------

/** Lê e confere a configuração vinda do app. Devolve a mensagem de erro (para a pessoa) ou o registro novo. */
export function parseWelcomeInput(body: unknown, group: GroupRecord, previous: WelcomeScreenRecord | undefined, now: number): WelcomeScreenRecord | string {
  const input = (body ?? {}) as Record<string, unknown>;
  if (typeof input.enabled !== "boolean") return "Informe se o Acolhimento está ligado.";
  const title = clean(input.title ?? "", WELCOME_LIMITS.titleMax);
  const description = clean(input.description ?? "", WELCOME_LIMITS.descriptionMax, { multiline: true });
  if (title === null) return `O título pode ter até ${WELCOME_LIMITS.titleMax} caracteres.`;
  if (description === null) return `A descrição pode ter até ${WELCOME_LIMITS.descriptionMax} caracteres.`;
  const rawImage = input.image;
  const image = rawImage === undefined || rawImage === null || rawImage === "" ? null : parseGalleryIcon(rawImage);
  if (rawImage !== undefined && rawImage !== null && rawImage !== "" && image === null) return "Imagem inválida (use uma da galeria).";

  const rawQuestions: unknown = input.questions ?? [];
  if (!Array.isArray(rawQuestions)) return "Perguntas inválidas.";
  if (rawQuestions.length > WELCOME_LIMITS.questions) return `No máximo ${WELCOME_LIMITS.questions} perguntas.`;
  const roleIds = new Set((group.roles ?? []).map((r) => r.id));
  const channelIds = new Set(group.channels.map((c) => c.id));
  const usedQuestionIds = new Set<string>();
  const questions: WelcomeQuestionRecord[] = [];

  for (const [index, raw] of rawQuestions.entries()) {
    const q = (raw ?? {}) as Record<string, unknown>;
    const label = `Pergunta ${index + 1}`;
    const text = clean(q.text, WELCOME_LIMITS.questionMax);
    if (!text) return `${label}: escreva o texto (até ${WELCOME_LIMITS.questionMax} caracteres).`;
    if (!QUESTION_TYPES.includes(q.type as WelcomeQuestionType)) return `${label}: tipo inválido.`;
    const type = q.type as WelcomeQuestionType;
    let id = typeof q.id === "string" && ID.test(q.id) ? q.id : shortId();
    if (usedQuestionIds.has(id)) id = shortId();
    usedQuestionIds.add(id);
    const required = q.required === undefined ? true : q.required === true;

    const options: WelcomeOptionRecord[] = [];
    if (type === "single_choice" || type === "multiple_choice") {
      const rawOptions: unknown = q.options ?? [];
      if (!Array.isArray(rawOptions) || rawOptions.length < 2 || rawOptions.length > WELCOME_LIMITS.optionsPerQuestion) {
        return `${label}: use de 2 a ${WELCOME_LIMITS.optionsPerQuestion} opções.`;
      }
      const labels = new Set<string>();
      const usedOptionIds = new Set<string>();
      for (const rawOption of rawOptions) {
        const o = (rawOption ?? {}) as Record<string, unknown>;
        const optionLabel = clean(o.label, WELCOME_LIMITS.optionMax);
        if (!optionLabel) return `${label}: cada opção precisa de um texto (até ${WELCOME_LIMITS.optionMax} caracteres).`;
        if (labels.has(optionLabel.toLowerCase())) return `${label}: há opções repetidas.`;
        labels.add(optionLabel.toLowerCase());
        let optionId = typeof o.id === "string" && ID.test(o.id) ? o.id : shortId();
        if (usedOptionIds.has(optionId)) optionId = shortId();
        usedOptionIds.add(optionId);
        const roleId = o.roleId === undefined || o.roleId === null || o.roleId === "" ? null : o.roleId;
        if (roleId !== null && (typeof roleId !== "string" || !roleIds.has(roleId))) return `${label}: o cargo da opção "${optionLabel}" não existe mais.`;
        options.push({ id: optionId, label: optionLabel, ...(roleId ? { roleId } : {}) });
      }
    }

    let channelId: string | null = null;
    if (type === "channel_select" && q.channelId !== undefined && q.channelId !== null && q.channelId !== "") {
      if (typeof q.channelId !== "string" || !channelIds.has(q.channelId)) return `${label}: o canal sugerido não existe.`;
      channelId = q.channelId;
    }
    questions.push({ id, text, type, options, required, ...(type === "channel_select" ? { channelId } : {}) });
  }

  if (input.enabled && !title) return "Escreva um título para o Acolhimento.";
  if (input.enabled && questions.length === 0) return "Crie pelo menos uma pergunta para ligar o Acolhimento.";

  // "Desde quando": só recomeça quando o Acolhimento é ligado de novo (editar texto não chama ninguém de volta).
  const wasOn = previous?.enabled === true;
  return { enabled: input.enabled, title, description, image, questions, since: input.enabled && !wasOn ? now : (previous?.since ?? now), updatedAt: now };
}

export async function saveWelcomeScreen(db: DbStore, actorId: string, groupId: string, body: unknown, now: number = Date.now()): Promise<WelcomeResult<WelcomeScreenRecord>> {
  return db.update((data): WelcomeResult<WelcomeScreenRecord> => {
    const found = authorizedGroup(data.groups, actorId, groupId, "group.edit");
    if (!found.ok) return found;
    const parsed = parseWelcomeInput(body, found.value.group, found.value.group.welcomeScreen, now);
    if (typeof parsed === "string") return { ok: false, error: "invalid", message: parsed };
    found.value.group.welcomeScreen = parsed;
    return ok(parsed);
  });
}

// ---- O que o membro vê ---------------------------------------------------------------------------

export interface WelcomeMemberView {
  title: string;
  description: string;
  image: string | null;
  questions: { id: string; text: string; type: WelcomeQuestionType; required: boolean; channelId: string | null; options: { id: string; label: string }[] }[];
  /** Quando as perguntas são todas opcionais, a pessoa pode pular a tela inteira. */
  canSkipAll: boolean;
}

/** Esta pessoa ainda deve ver o Acolhimento? Só quem entrou depois de ele ser ligado, e ainda não respondeu nem pulou. */
export function welcomePending(group: GroupRecord, subjectId: string): boolean {
  const screen = group.welcomeScreen;
  if (!screen || !screen.enabled || screen.questions.length === 0) return false;
  const standing = standingOf(group, subjectId);
  if (!standing || standing.role === "owner") return false;
  if (group.welcomeAnswers?.[subjectId]) return false;
  const joinedAt = group.memberInfo?.[subjectId]?.joinedAt;
  return typeof joinedAt === "number" && joinedAt >= screen.since;
}

/** A tela para o membro (sem os cargos que cada opção dá: isso é segredo do Comandante). */
export function memberWelcomeView(group: GroupRecord): WelcomeMemberView | null {
  const screen = group.welcomeScreen;
  if (!screen || !screen.enabled) return null;
  return {
    title: screen.title,
    description: screen.description,
    image: screen.image,
    questions: screen.questions.map((q) => ({
      id: q.id,
      text: q.text,
      type: q.type,
      required: q.required,
      channelId: q.channelId ?? null,
      options: q.options.map((o) => ({ id: o.id, label: o.label })),
    })),
    canSkipAll: screen.questions.every((q) => !q.required),
  };
}

// ---- Responder -----------------------------------------------------------------------------------

export interface WelcomeSubmitResult {
  /** O canal que a pessoa escolheu (o app abre este canal), ou null. */
  channelId: string | null;
  /** Cargos que a pessoa recebeu (ids). */
  roleIds: string[];
}

/**
 * Salva as respostas (ou o "pular tudo"), dá os cargos das opções escolhidas e devolve o canal escolhido. Só uma vez por pessoa
 * (inclusive depois de sair e voltar). Erros de preenchimento voltam como mensagem para a pessoa.
 */
export async function submitWelcomeAnswers(
  db: DbStore,
  subjectId: string,
  groupId: string,
  body: unknown,
  now: number = Date.now()
): Promise<WelcomeResult<WelcomeSubmitResult>> {
  return db.update((data): WelcomeResult<WelcomeSubmitResult> => {
    const group = data.groups.find((g) => g.id === groupId);
    const standing = group ? standingOf(group, subjectId) : null;
    if (!group || !standing) return fail("not-found");
    const screen = group.welcomeScreen;
    if (!screen || !screen.enabled) return fail("not-found");
    if (group.welcomeAnswers?.[subjectId]) return fail("duplicate");

    const input = (body ?? {}) as Record<string, unknown>;
    const record: WelcomeAnswerRecord = { at: now, answers: {} };
    const result: WelcomeSubmitResult = { channelId: null, roleIds: [] };

    if (input.skip === true) {
      if (screen.questions.some((q) => q.required)) return { ok: false, error: "invalid", message: "Há perguntas obrigatórias: responda para continuar." };
      record.skipped = true;
    } else {
      const raw = input.answers;
      if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return fail("bad-input");
      const given = raw as Record<string, unknown>;
      if (Object.keys(given).some((k) => !screen.questions.some((q) => q.id === k))) return fail("bad-input");
      const wanted = new Set<string>();

      for (const q of screen.questions) {
        const value = given[q.id];
        const empty = value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);
        if (empty) {
          if (q.required) return { ok: false, error: "invalid", message: `Responda: ${q.text}` };
          continue;
        }
        if (q.type === "single_choice") {
          const option = typeof value === "string" ? q.options.find((o) => o.id === value) : undefined;
          if (!option) return fail("bad-input");
          record.answers[q.id] = option.id;
          if (option.roleId) wanted.add(option.roleId);
        } else if (q.type === "multiple_choice") {
          if (!Array.isArray(value) || value.some((v) => typeof v !== "string") || new Set(value).size !== value.length) return fail("bad-input");
          const picked = (value as string[]).map((id) => q.options.find((o) => o.id === id));
          if (picked.some((o) => !o)) return fail("bad-input");
          record.answers[q.id] = (value as string[]).slice();
          for (const o of picked) if (o?.roleId) wanted.add(o.roleId);
        } else if (q.type === "text") {
          const text = clean(value, WELCOME_LIMITS.textAnswerMax, { multiline: true });
          if (typeof value !== "string" || text === null) return { ok: false, error: "invalid", message: `Resposta longa demais (até ${WELCOME_LIMITS.textAnswerMax} caracteres).` };
          if (text) record.answers[q.id] = text;
          else if (q.required) return { ok: false, error: "invalid", message: `Responda: ${q.text}` };
        } else {
          if (typeof value !== "string" || !group.channels.some((c) => c.id === value && !isPrivateChannel(c))) return fail("bad-input");
          record.answers[q.id] = value;
          result.channelId ??= value;
        }
      }

      // Cargos: só contas têm cargo personalizado; um cargo apagado no meio do caminho é simplesmente ignorado.
      if (!isGuestId(subjectId) && wanted.size > 0) {
        const known = group.roles ?? [];
        const current = new Set(group.roleAssignments?.[subjectId] ?? []);
        for (const id of wanted) if (known.some((r) => r.id === id)) current.add(id);
        const next = known.filter((r) => current.has(r.id)).map((r) => r.id); // na ordem da hierarquia
        if (next.length > 0) group.roleAssignments = { ...(group.roleAssignments ?? {}), [subjectId]: next };
        result.roleIds = next.filter((id) => wanted.has(id));
      }
    }

    group.welcomeAnswers = { ...(group.welcomeAnswers ?? {}), [subjectId]: record };
    return ok(result);
  });
}

// ---- Respostas, para o Comandante ----------------------------------------------------------------

export interface WelcomeAnswerView {
  userId: string;
  name: string;
  at: number;
  skipped: boolean;
  answers: { question: string; answer: string }[];
}

/** O que cada pessoa respondeu, do mais novo para o mais antigo (só o Comandante). */
export function listWelcomeAnswers(db: DbStore, actorId: string, groupId: string): GroupResult<WelcomeAnswerView[]> {
  const found = authorizedGroup(db.get().groups, actorId, groupId, "group.edit");
  if (!found.ok) return found;
  const { group } = found.value;
  const questions = group.welcomeScreen?.questions ?? [];
  const label = (q: WelcomeQuestionRecord, value: string): string => {
    if (q.type === "text") return value;
    if (q.type === "channel_select") return `# ${group.channels.find((c) => c.id === value)?.name ?? "canal apagado"}`;
    return q.options.find((o) => o.id === value)?.label ?? "(opção removida)";
  };
  const views = Object.entries(group.welcomeAnswers ?? {}).map(([userId, record]) => ({
    userId,
    name: displayNameOf(db.get(), userId),
    at: record.at,
    skipped: record.skipped === true,
    answers: questions.flatMap((q) => {
      const value = record.answers[q.id];
      if (value === undefined) return [];
      const text = Array.isArray(value) ? value.map((v) => label(q, v)).join(", ") : label(q, value);
      return [{ question: q.text, answer: text }];
    }),
  }));
  return ok(views.sort((a, b) => b.at - a.at));
}
