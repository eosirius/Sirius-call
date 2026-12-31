import { useEffect, useState } from "react";
import { fetchWelcome, submitWelcomeAnswers, WELCOME_LIMITS, type Group, type WelcomeMemberView } from "../../lib/api";
import { uiMotionEnabled } from "../../lib/motion/ui";
import { SkipIcon, WelcomeIcon } from "../icons";
import Modal from "../Modal";
import GroupIcon from "./GroupIcon";

interface WelcomeScreenProps {
  group: Group;
  /** "Agora não" / fechar: nada é enviado; a tela volta na próxima vez que o app abrir. */
  onClose: () => void;
  /** Respondeu (ou pulou). Recebe o canal que a pessoa escolheu, se houve. */
  onDone: (channelId: string | null) => void | Promise<void>;
}

type Answers = Record<string, string | string[]>;

const optionClass = (on: boolean) =>
  `flex w-full min-h-[2.5rem] items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
    on ? "bg-accent/20 text-ink ring-1 ring-accent" : "bg-surface-800 text-gray-200 hover:bg-surface-600"
  }`;

/**
 * O Acolhimento: aparece uma vez para quem acabou de entrar na constelação, antes do chat. O Comandante monta as perguntas
 * (Configurações da constelação → Acolhimento). Pergunta opcional tem "Pular"; se todas forem opcionais dá para pular a tela toda.
 */
export default function WelcomeScreen({ group, onClose, onDone }: WelcomeScreenProps) {
  const [welcome, setWelcome] = useState<WelcomeMemberView | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [missing, setMissing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchWelcome(group.id)
      .then((data) => {
        if (!alive) return;
        if (!data.welcome || !data.pending) {
          onClose();
          return;
        }
        setWelcome(data.welcome);
        // O canal sugerido já vem marcado.
        const start: Answers = {};
        for (const q of data.welcome.questions) if (q.type === "channel_select" && q.channelId) start[q.id] = q.channelId;
        setAnswers(start);
      })
      .catch(() => alive && onClose()); // sem rede agora: tenta de novo na próxima vez
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir
  }, [group.id]);

  function set(id: string, value: string | string[] | null) {
    setMissing(null);
    setAnswers((current) => {
      const next = { ...current };
      if (value === null || value === "" || (Array.isArray(value) && value.length === 0)) delete next[id];
      else next[id] = value;
      return next;
    });
  }

  async function send(body: { answers: Answers } | { skip: true }) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await submitWelcomeAnswers(group.id, body);
      await onDone(result.channelId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar.");
      setBusy(false);
    }
  }

  function submit() {
    if (!welcome) return;
    const first = welcome.questions.find((q) => q.required && answers[q.id] === undefined);
    if (first) {
      setMissing(first.id);
      document.getElementById(`welcome-q-${first.id}`)?.scrollIntoView({ block: "center", behavior: uiMotionEnabled() ? "smooth" : "auto" });
      return;
    }
    void send({ answers });
  }

  if (!welcome) {
    return (
      <Modal title="Bem-vindo" size="md" onClose={onClose}>
        <p className="py-6 text-center text-sm text-gray-400">Carregando...</p>
      </Modal>
    );
  }

  return (
    <Modal title={welcome.title || `Bem-vindo à ${group.name}`} size="md" onClose={onClose}>
      <div className="space-y-5">
        <div className="flex items-start gap-3">
          {welcome.image ? (
            <GroupIcon groupId={group.id} icon={welcome.image} glyphClassName="h-10 w-10 text-accent-hover" boxClassName="h-16 w-16 shrink-0" />
          ) : (
            <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent">
              <WelcomeIcon className="h-7 w-7" />
            </span>
          )}
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-accent">{group.name}</p>
            {welcome.description && <p className="mt-1 whitespace-pre-line text-sm text-gray-300">{welcome.description}</p>}
          </div>
        </div>

        {welcome.questions.map((q) => {
          const value = answers[q.id];
          const picked = Array.isArray(value) ? value : value ? [value] : [];
          return (
            <fieldset key={q.id} id={`welcome-q-${q.id}`} className="space-y-2">
              <legend className="mb-1 text-sm font-semibold">
                {q.text}
                {q.required ? <span className="ml-1 text-red-400" aria-label="obrigatória">*</span> : <span className="ml-2 text-xs font-normal text-gray-400">opcional</span>}
              </legend>

              {q.type === "single_choice" && (
                <div role="radiogroup" aria-label={q.text} className="space-y-1.5">
                  {q.options.map((o) => (
                    <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => set(q.id, o.id)} className={optionClass(value === o.id)}>
                      <span aria-hidden="true" className={`h-4 w-4 shrink-0 rounded-full border-2 ${value === o.id ? "border-accent bg-accent" : "border-gray-500"}`} />
                      {o.label}
                    </button>
                  ))}
                </div>
              )}

              {q.type === "multiple_choice" && (
                <div role="group" aria-label={q.text} className="space-y-1.5">
                  {q.options.map((o) => {
                    const on = picked.includes(o.id);
                    return (
                      <button key={o.id} type="button" role="checkbox" aria-checked={on} onClick={() => set(q.id, on ? picked.filter((x) => x !== o.id) : [...picked, o.id])} className={optionClass(on)}>
                        <span aria-hidden="true" className={`h-4 w-4 shrink-0 rounded border-2 ${on ? "border-accent bg-accent" : "border-gray-500"}`} />
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {q.type === "text" && (
                <textarea
                  aria-label={q.text}
                  value={typeof value === "string" ? value : ""}
                  onChange={(e) => set(q.id, e.target.value)}
                  maxLength={WELCOME_LIMITS.textAnswer}
                  rows={3}
                  className="w-full resize-none rounded-xl bg-surface-900 px-3 py-2 text-sm text-ink outline-none focus:ring-2 focus:ring-accent"
                />
              )}

              {q.type === "channel_select" && (
                <div role="radiogroup" aria-label={q.text} className="space-y-1.5">
                  {group.channels.map((c) => (
                    <button key={c.id} type="button" role="radio" aria-checked={value === c.id} onClick={() => set(q.id, c.id)} className={optionClass(value === c.id)}>
                      <span aria-hidden="true" className={`h-4 w-4 shrink-0 rounded-full border-2 ${value === c.id ? "border-accent bg-accent" : "border-gray-500"}`} />
                      <span className="truncate"># {c.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {!q.required && picked.length > 0 && (
                <button type="button" onClick={() => set(q.id, null)} className="inline-flex items-center gap-1 rounded text-xs text-gray-400 underline outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-accent">
                  <SkipIcon className="h-3 w-3" />
                  Pular esta pergunta
                </button>
              )}
              {missing === q.id && (
                <p role="alert" className="text-xs text-red-400">
                  Responda esta pergunta para continuar.
                </p>
              )}
            </fieldset>
          );
        })}

        {error && (
          <p role="alert" className="text-xs text-red-400">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-surface-600 pt-4">
          <button type="button" onClick={onClose} disabled={busy} className="rounded text-xs text-gray-400 underline outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-accent">
            Agora não
          </button>
          <div className="flex gap-2">
            {welcome.canSkipAll && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void send({ skip: true })}
                className="inline-flex items-center gap-1.5 rounded-lg bg-surface-600 px-3 py-1.5 text-sm font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
              >
                <SkipIcon className="h-4 w-4" />
                Pular tudo
              </button>
            )}
            <button type="button" disabled={busy} onClick={submit} className="rounded-lg bg-accent px-4 py-1.5 text-sm font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink disabled:opacity-60">
              {busy ? "Enviando..." : "Continuar"}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
