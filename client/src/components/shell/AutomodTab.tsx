import { useCallback, useEffect, useState } from "react";
import {
  decideHeldMessage,
  fetchAutomod,
  saveAutomodRule,
  type AutomodAction,
  type AutomodRule,
  type AutomodRuleType,
  type AutomodState,
  type Group,
  type HeldMessage,
} from "../../lib/api";
import { formatSpan } from "../../lib/moderation";
import { formatAuditTime } from "../../lib/audit";
import Toggle from "../roles/Toggle";

const RULES: readonly { type: AutomodRuleType; title: string; hint: string }[] = [
  { type: "words", title: "Palavras bloqueadas", hint: "Uma por linha, sem diferenciar maiúsculas nem acentos. Use * como curinga (ex.: fest*)." },
  { type: "links", title: "Links", hint: "Barra links, menos os domínios permitidos (um por linha). Vazio = nenhum link passa." },
  { type: "spam", title: "Spam", hint: "Muitas mensagens em pouco tempo." },
  { type: "mentions", title: "Menções demais", hint: "Mais @menções numa mensagem do que o limite." },
  { type: "new-users", title: "Contas novas", hint: "Mensagens de texto de contas recentes ficam retidas até um moderador aprovar." },
];

const TIMEOUTS = [60_000, 5 * 60_000, 10 * 60_000, 60 * 60_000, 24 * 60 * 60_000];

function defaults(type: AutomodRuleType): AutomodRule {
  const base: AutomodRule = { type, enabled: false, action: type === "spam" ? "timeout" : "delete", durationMs: 10 * 60_000 };
  if (type === "words") return { ...base, words: [] };
  if (type === "links") return { ...base, allowedDomains: [] };
  if (type === "spam") return { ...base, count: 5, windowSec: 10 };
  if (type === "mentions") return { ...base, max: 5 };
  return { ...base, hours: 24 };
}

const field = "rounded-lg bg-surface-800 px-2 py-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-accent";

function RuleCard({ groupId, spec, saved, onSaved }: { groupId: string; spec: (typeof RULES)[number]; saved: AutomodRule | undefined; onSaved: (rule: AutomodRule) => void }) {
  const [rule, setRule] = useState<AutomodRule>(saved ?? defaults(spec.type));
  const [text, setText] = useState((spec.type === "words" ? saved?.words : saved?.allowedDomains)?.join("\n") ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const patch = (changes: Partial<AutomodRule>) => {
    setRule((r) => ({ ...r, ...changes }));
    setMessage(null);
  };
  const num = (value: string) => (value === "" ? undefined : Number(value));

  async function save(next: AutomodRule) {
    setBusy(true);
    setMessage(null);
    try {
      const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
      const body: AutomodRule = { ...next, ...(spec.type === "words" ? { words: lines } : {}), ...(spec.type === "links" ? { allowedDomains: lines } : {}) };
      const result = await saveAutomodRule(groupId, body);
      setRule(result);
      onSaved(result);
      setMessage({ ok: true, text: "Salvo." });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Não foi possível salvar." });
    } finally {
      setBusy(false);
    }
  }

  const hasAction = spec.type !== "new-users";
  return (
    <section aria-label={spec.title} className="rounded-xl bg-surface-800 p-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h4 className="text-sm font-semibold">{spec.title}</h4>
          <p className="text-xs text-gray-400">{spec.hint}</p>
        </div>
        <Toggle label={`${spec.title}: ligada`} checked={rule.enabled} disabled={busy} onChange={(value) => void save({ ...rule, enabled: value })} />
      </div>

      <div className="mt-2 space-y-2">
        {(spec.type === "words" || spec.type === "links") && (
          <textarea
            value={text}
            rows={3}
            onChange={(e) => {
              setText(e.target.value);
              setMessage(null);
            }}
            aria-label={spec.type === "words" ? "Palavras bloqueadas, uma por linha" : "Domínios permitidos, um por linha"}
            placeholder={spec.type === "words" ? "banana\nfest*" : "youtube.com\ngithub.com"}
            className={`${field} w-full resize-y`}
          />
        )}
        {spec.type === "spam" && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <input type="number" min={2} max={20} value={rule.count ?? ""} onChange={(e) => patch({ count: num(e.target.value) })} aria-label="Quantas mensagens" className={`${field} w-14`} />
            <span>mensagens em</span>
            <input type="number" min={3} max={120} value={rule.windowSec ?? ""} onChange={(e) => patch({ windowSec: num(e.target.value) })} aria-label="Em quantos segundos" className={`${field} w-14`} />
            <span>segundos</span>
          </div>
        )}
        {spec.type === "mentions" && (
          <label className="flex items-center gap-1.5 text-xs">
            Máximo de menções por mensagem
            <input type="number" min={1} max={50} value={rule.max ?? ""} onChange={(e) => patch({ max: num(e.target.value) })} className={`${field} w-14`} />
          </label>
        )}
        {spec.type === "new-users" && (
          <label className="flex items-center gap-1.5 text-xs">
            Conta com menos de
            <input type="number" min={1} max={168} value={rule.hours ?? ""} onChange={(e) => patch({ hours: num(e.target.value) })} className={`${field} w-16`} />
            horas
          </label>
        )}
        {hasAction && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <label className="flex items-center gap-1.5">
              Ao pegar:
              <select value={rule.action} onChange={(e) => patch({ action: e.target.value as AutomodAction })} className={field}>
                <option value="delete">Apagar a mensagem</option>
                <option value="alert">Só avisar no registro</option>
                <option value="timeout">Dar timeout</option>
              </select>
            </label>
            {rule.action === "timeout" && (
              <select value={rule.durationMs ?? 600_000} onChange={(e) => patch({ durationMs: Number(e.target.value) })} aria-label="Duração do timeout" className={field}>
                {TIMEOUTS.map((ms) => (
                  <option key={ms} value={ms}>
                    {formatSpan(ms)}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      <div className="mt-2 flex items-center justify-end gap-2">
        {message && (
          <span role={message.ok ? "status" : "alert"} className={`text-xs ${message.ok ? "text-accent" : "text-red-400"}`}>
            {message.text}
          </span>
        )}
        <button type="button" disabled={busy} onClick={() => void save(rule)} className="rounded-lg bg-surface-600 px-2.5 py-1 text-xs font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60">
          Salvar
        </button>
      </div>
    </section>
  );
}

function HeldList({ groupId, held, onDecided }: { groupId: string; held: HeldMessage[]; onDecided: (id: string) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(id: string, approve: boolean) {
    setBusy(id);
    setError(null);
    try {
      await decideHeldMessage(groupId, id, approve);
      onDecided(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível decidir agora.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Mensagens retidas" className="mb-3 rounded-xl bg-surface-800 p-3">
      <h4 className="text-sm font-semibold">Aguardando revisão · {held.length}</h4>
      {error && (
        <p role="alert" className="mt-1 rounded bg-red-500/10 px-2 py-1 text-xs text-red-400">
          {error}
        </p>
      )}
      <ul className="mt-2 space-y-2">
        {held.map((h) => (
          <li key={h.id} className="rounded-lg bg-surface-700 p-2">
            <p className="text-xs text-gray-400">
              <span className="font-semibold text-gray-200">{h.authorName}</span> em # {h.channelName} · {formatAuditTime(h.at)}
            </p>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm">{h.body}</p>
            <div className="mt-1.5 flex justify-end gap-1.5">
              <button type="button" disabled={busy === h.id} onClick={() => void decide(h.id, false)} className="rounded-lg px-2.5 py-1 text-xs text-gray-400 outline-none transition hover:bg-surface-600 hover:text-red-400 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60">
                Recusar
              </button>
              <button type="button" disabled={busy === h.id} onClick={() => void decide(h.id, true)} className="rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink disabled:opacity-60">
                Aprovar e publicar
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A aba "AutoMod" da Tripulação (quem tem "messages.moderate"): regras automáticas e a fila de mensagens de contas novas. */
export default function AutomodTab({ group }: { group: Group }) {
  const [state, setState] = useState<AutomodState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const groupId = group.id;

  const load = useCallback(async () => {
    try {
      setState(await fetchAutomod(groupId));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar o AutoMod.");
    }
  }, [groupId]);

  // Carrega ao abrir e atualiza a fila de vez em quando enquanto a aba está à vista.
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (!state) {
    return error ? (
      <p role="alert" className="text-sm text-red-400">
        {error}
      </p>
    ) : (
      <p className="text-sm text-gray-400">Carregando...</p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-400">Quem modera mensagens (Comandante, Oficiais e cargos com a permissão) nunca é barrado pelo AutoMod. Tudo o que ele faz aparece no Registro.</p>
      {state.held.length > 0 && <HeldList groupId={groupId} held={state.held} onDecided={(id) => setState((s) => (s ? { ...s, held: s.held.filter((h) => h.id !== id) } : s))} />}
      {RULES.map((spec) => (
        <RuleCard
          key={spec.type}
          groupId={groupId}
          spec={spec}
          saved={state.rules.find((r) => r.type === spec.type)}
          onSaved={(rule) => setState((s) => (s ? { ...s, rules: [...s.rules.filter((r) => r.type !== rule.type), rule] } : s))}
        />
      ))}
    </div>
  );
}
