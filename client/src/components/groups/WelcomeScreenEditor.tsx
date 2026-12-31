import { useEffect, useState } from "react";
import {
  fetchWelcome,
  fetchWelcomeAnswers,
  saveWelcome,
  WELCOME_LIMITS,
  type Group,
  type WelcomeAnswerView,
  type WelcomeConfig,
  type WelcomeQuestionType,
} from "../../lib/api";
import { UNIVERSE } from "../../lib/groups/universe";
import { PlusIcon, WelcomeIcon } from "../icons";
import GroupIcon from "./GroupIcon";

interface WelcomeScreenEditorProps {
  group: Group;
  /** Depois de salvar: o servidor muda o que cada membro vê, então a lista de grupos é consultada de novo. */
  onSaved: () => Promise<void>;
}

type Question = WelcomeConfig["questions"][number];

const TYPE_LABEL: Record<WelcomeQuestionType, string> = {
  single_choice: "Escolha única",
  multiple_choice: "Várias escolhas",
  text: "Resposta em texto",
  channel_select: "Escolher um canal",
};

const EMPTY: WelcomeConfig = { enabled: false, title: "", description: "", image: null, questions: [] };

const field = "w-full rounded bg-surface-900 px-2 py-1.5 text-sm text-ink outline-none focus:ring-2 focus:ring-accent";
const label = "mb-1 block text-xs font-semibold uppercase text-gray-400";
const smallButton =
  "rounded-lg bg-surface-600 px-2.5 py-1 text-xs font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50";

function newQuestion(type: WelcomeQuestionType): Question {
  const choice = type === "single_choice" || type === "multiple_choice";
  return { text: "", type, required: true, channelId: null, options: choice ? [{ label: "" }, { label: "" }] : [] };
}

/**
 * Montar o Acolhimento: título, texto, imagem e perguntas que quem entra na constelação responde uma vez. Só o Comandante
 * chega aqui (cada opção pode dar um cargo, então o servidor confere a permissão de novo ao salvar).
 */
export default function WelcomeScreenEditor({ group, onSaved }: WelcomeScreenEditorProps) {
  const [config, setConfig] = useState<WelcomeConfig | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [answers, setAnswers] = useState<WelcomeAnswerView[] | null>(null);
  const [showAnswers, setShowAnswers] = useState(false);
  const [pickingImage, setPickingImage] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchWelcome(group.id)
      .then((data) => alive && setConfig(data.config ?? EMPTY))
      .catch((err) => alive && (setError(err instanceof Error ? err.message : "Não foi possível carregar."), setConfig(EMPTY)));
    return () => {
      alive = false;
    };
  }, [group.id]);

  if (!config) return <p className="py-6 text-center text-sm text-gray-400">Carregando...</p>;

  function change(next: Partial<WelcomeConfig>) {
    setConfig((current) => (current ? { ...current, ...next } : current));
    setDirty(true);
    setSaved(false);
    setError(null);
  }

  function changeQuestion(index: number, patch: Partial<Question>) {
    change({ questions: config!.questions.map((q, i) => (i === index ? { ...q, ...patch } : q)) });
  }

  function move(index: number, delta: number) {
    const list = [...config!.questions];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    change({ questions: list });
  }

  async function save() {
    if (!config || saving) return;
    setSaving(true);
    setError(null);
    try {
      const result = await saveWelcome(group.id, config);
      setConfig(result);
      setDirty(false);
      setSaved(true);
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleAnswers() {
    const next = !showAnswers;
    setShowAnswers(next);
    if (next && answers === null) {
      try {
        setAnswers(await fetchWelcomeAnswers(group.id));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Não foi possível carregar as respostas.");
        setShowAnswers(false);
      }
    }
  }

  const canAdd = config.questions.length < WELCOME_LIMITS.questions;

  return (
    <div className="space-y-4">
      <label className="flex cursor-pointer items-center gap-3 rounded-xl bg-surface-800 px-3 py-2.5">
        <input type="checkbox" checked={config.enabled} onChange={(e) => change({ enabled: e.target.checked })} className="h-4 w-4 accent-accent" />
        <span className="min-w-0">
          <span className="block text-sm font-semibold">Mostrar o Acolhimento para quem entrar</span>
          <span className="block text-xs text-gray-400">Só quem entrar depois de ligar vê a tela. Quem já está aqui não é incomodado.</span>
        </span>
      </label>

      <div>
        <label htmlFor="welcome-title" className={label}>
          Título
        </label>
        <input id="welcome-title" type="text" value={config.title} maxLength={WELCOME_LIMITS.title} onChange={(e) => change({ title: e.target.value })} placeholder={`Bem-vindo à ${group.name}`} className={field} />
      </div>

      <div>
        <label htmlFor="welcome-description" className={label}>
          Mensagem
        </label>
        <textarea id="welcome-description" value={config.description} maxLength={WELCOME_LIMITS.description} rows={3} onChange={(e) => change({ description: e.target.value })} className={`${field} resize-none`} />
      </div>

      <div>
        <h3 className={label}>Imagem</h3>
        <div className="flex items-center gap-2">
          {config.image ? (
            <GroupIcon groupId={group.id} icon={config.image} glyphClassName="h-8 w-8" boxClassName="h-12 w-12" />
          ) : (
            <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <WelcomeIcon className="h-6 w-6" />
            </span>
          )}
          <button type="button" onClick={() => setPickingImage((v) => !v)} aria-expanded={pickingImage} className={smallButton}>
            {pickingImage ? "Fechar galeria" : "Escolher da galeria"}
          </button>
          {config.image && (
            <button type="button" onClick={() => change({ image: null })} className={smallButton}>
              Tirar
            </button>
          )}
        </div>
        {pickingImage && (
          <ul className="mt-2 grid max-h-40 grid-cols-6 gap-1.5 overflow-y-auto rounded-xl bg-surface-800 p-2 sm:grid-cols-8">
            {UNIVERSE.map((item) => {
              const value = `g:${item.id}`;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    title={item.name}
                    aria-label={item.name}
                    aria-pressed={config.image === value}
                    onClick={() => {
                      change({ image: value });
                      setPickingImage(false);
                    }}
                    className={`rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent ${config.image === value ? "ring-2 ring-accent" : "opacity-80 hover:opacity-100"}`}
                  >
                    <GroupIcon groupId={group.id} icon={value} boxClassName="h-10 w-10" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-3">
        <h3 className={label}>
          Perguntas ({config.questions.length}/{WELCOME_LIMITS.questions})
        </h3>
        {config.questions.length === 0 && <p className="text-sm text-gray-400">Sem perguntas: a tela mostra só o título e a mensagem.</p>}

        {config.questions.map((q, index) => {
          const choice = q.type === "single_choice" || q.type === "multiple_choice";
          const options = q.options;
          return (
            <section key={q.id ?? `new-${index}`} aria-label={`Pergunta ${index + 1}`} className="space-y-2 rounded-xl bg-surface-800 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-gray-400">{index + 1}.</span>
                <select
                  aria-label="Tipo da pergunta"
                  value={q.type}
                  onChange={(e) => {
                    const type = e.target.value as WelcomeQuestionType;
                    const nowChoice = type === "single_choice" || type === "multiple_choice";
                    changeQuestion(index, { type, options: nowChoice ? (options.length >= 2 ? options : newQuestion(type).options) : [], channelId: type === "channel_select" ? q.channelId ?? null : null });
                  }}
                  className="rounded bg-surface-900 px-2 py-1 text-xs text-ink outline-none focus:ring-2 focus:ring-accent"
                >
                  {(Object.keys(TYPE_LABEL) as WelcomeQuestionType[]).map((t) => (
                    <option key={t} value={t}>
                      {TYPE_LABEL[t]}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1.5 text-xs text-gray-300">
                  <input type="checkbox" checked={q.required} onChange={(e) => changeQuestion(index, { required: e.target.checked })} className="accent-accent" />
                  Obrigatória
                </label>
                <span className="ml-auto flex gap-1">
                  <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Subir pergunta" className={smallButton}>
                    ↑
                  </button>
                  <button type="button" onClick={() => move(index, 1)} disabled={index === config.questions.length - 1} aria-label="Descer pergunta" className={smallButton}>
                    ↓
                  </button>
                  <button type="button" onClick={() => change({ questions: config.questions.filter((_, i) => i !== index) })} aria-label="Remover pergunta" className={`${smallButton} text-red-400`}>
                    Remover
                  </button>
                </span>
              </div>

              <input type="text" aria-label="Texto da pergunta" value={q.text} maxLength={WELCOME_LIMITS.question} onChange={(e) => changeQuestion(index, { text: e.target.value })} placeholder="Escreva a pergunta" className={field} />

              {choice && (
                <ul className="space-y-1.5">
                  {options.map((o, oi) => (
                    <li key={o.id ?? `o-${oi}`} className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="text"
                        aria-label={`Opção ${oi + 1}`}
                        value={o.label}
                        maxLength={WELCOME_LIMITS.option}
                        onChange={(e) => changeQuestion(index, { options: options.map((x, xi) => (xi === oi ? { ...x, label: e.target.value } : x)) })}
                        placeholder={`Opção ${oi + 1}`}
                        className={`${field} min-w-0 flex-1`}
                      />
                      <select
                        aria-label={`Cargo dado pela opção ${oi + 1}`}
                        value={o.roleId ?? ""}
                        onChange={(e) => changeQuestion(index, { options: options.map((x, xi) => (xi === oi ? { ...x, roleId: e.target.value || null } : x)) })}
                        className="max-w-[9rem] rounded bg-surface-900 px-2 py-1.5 text-xs text-ink outline-none focus:ring-2 focus:ring-accent"
                      >
                        <option value="">Sem cargo</option>
                        {group.roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                      <button type="button" disabled={options.length <= 2} onClick={() => changeQuestion(index, { options: options.filter((_, xi) => xi !== oi) })} aria-label={`Remover opção ${oi + 1}`} className={smallButton}>
                        ×
                      </button>
                    </li>
                  ))}
                  {options.length < WELCOME_LIMITS.options && (
                    <li>
                      <button type="button" onClick={() => changeQuestion(index, { options: [...options, { label: "" }] })} className={`${smallButton} inline-flex items-center gap-1`}>
                        <PlusIcon className="h-3 w-3" />
                        Opção
                      </button>
                    </li>
                  )}
                </ul>
              )}

              {q.type === "channel_select" && (
                <div>
                  <label className="mb-1 block text-xs text-gray-400">
                    Canal já marcado (quem entra pode trocar)
                    <select value={q.channelId ?? ""} onChange={(e) => changeQuestion(index, { channelId: e.target.value || null })} className="mt-1 w-full rounded bg-surface-900 px-2 py-1.5 text-sm text-ink outline-none focus:ring-2 focus:ring-accent">
                      <option value="">Nenhum</option>
                      {group.channels.map((c) => (
                        <option key={c.id} value={c.id}>
                          # {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
            </section>
          );
        })}

        <div className="flex flex-wrap gap-2">
          {(Object.keys(TYPE_LABEL) as WelcomeQuestionType[]).map((t) => (
            <button key={t} type="button" disabled={!canAdd} onClick={() => change({ questions: [...config.questions, newQuestion(t)] })} className={`${smallButton} inline-flex items-center gap-1`}>
              <PlusIcon className="h-3 w-3" />
              {TYPE_LABEL[t]}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => void toggleAnswers()} aria-expanded={showAnswers} className="rounded text-xs text-gray-400 underline outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-accent">
          {showAnswers ? "Esconder respostas" : "Ver respostas recebidas"}
        </button>
        <div className="flex items-center gap-3">
          {saved && !dirty && <span role="status" className="text-xs text-speaking">Salvo</span>}
          <button type="button" onClick={() => void save()} disabled={saving || !dirty} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-surface-900 transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? "Salvando..." : "Salvar Acolhimento"}
          </button>
        </div>
      </div>

      {showAnswers && answers && (
        <ul className="max-h-56 space-y-2 overflow-y-auto rounded-xl bg-surface-800 p-3 text-sm">
          {answers.length === 0 && <li className="text-gray-400">Ninguém respondeu ainda.</li>}
          {answers.map((a) => (
            <li key={a.userId}>
              <p className="font-semibold">
                {a.name}
                {a.skipped && <span className="ml-2 text-xs font-normal text-gray-400">pulou</span>}
              </p>
              {a.answers.map((x, i) => (
                <p key={i} className="text-xs text-gray-300">
                  <span className="text-gray-400">{x.question}:</span> {x.answer}
                </p>
              ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
