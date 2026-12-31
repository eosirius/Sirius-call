import { useEffect, useState, type FormEvent } from "react";
import { copyText } from "../../lib/clipboard";
import { createWebhook, deleteWebhook, fetchWebhooks, regenerateWebhook, webhookUrl, WEBHOOK_LIMITS, type Group, type WebhookSecret, type WebhookView } from "../../lib/api";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import ConfirmButton from "./ConfirmButton";

const field = "w-full rounded bg-surface-900 px-2 py-1.5 text-sm text-ink outline-none focus:ring-2 focus:ring-accent";
const label = "mb-1 block text-xs font-semibold uppercase text-gray-400";
const smallButton =
  "rounded-lg bg-surface-600 px-2.5 py-1 text-xs font-medium text-ink outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50";

/** Webhooks de entrada de uma constelação: criar, ver o endereço (uma vez só), gerar de novo e apagar. Só o Comandante chega aqui. */
export default function WebhooksEditor({ group }: { group: Group }) {
  const [hooks, setHooks] = useState<WebhookView[] | null>(null);
  const [channelId, setChannelId] = useState(group.channels[0]?.id ?? "");
  const [name, setName] = useState("");
  const [secret, setSecret] = useState<WebhookSecret | null>(null);
  const [copied, setCopied] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { loading, error, run } = useAsyncAction();

  useEffect(() => {
    let alive = true;
    fetchWebhooks(group.id)
      .then((list) => alive && setHooks(list))
      .catch((err: unknown) => alive && setLoadError(err instanceof Error ? err.message : "Não foi possível carregar os webhooks."));
    return () => {
      alive = false;
    };
  }, [group.id]);

  const channelName = (id: string) => group.channels.find((c) => c.id === id)?.name ?? "canal apagado";

  function reveal(next: WebhookSecret) {
    setSecret(next);
    setCopied(false);
  }

  function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !channelId || loading) return;
    void run(async () => {
      const made = await createWebhook(group.id, channelId, trimmed);
      setHooks((list) => [...(list ?? []), made.webhook]);
      setName("");
      reveal(made);
    }, "Não foi possível criar o webhook.");
  }

  async function copy(text: string) {
    setCopied(await copyText(text));
  }

  if (loadError) return <p role="alert" className="rounded bg-red-500/10 px-2 py-1 text-sm text-red-400">{loadError}</p>;
  if (!hooks) return <p className="py-6 text-center text-sm text-gray-400">Carregando...</p>;

  const url = secret ? webhookUrl(secret.path) : "";

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-300">
        Um webhook é um endereço secreto que posta texto num canal. Serve para ligar outros serviços (avisos de deploy, GitHub, scripts). Quem tem o endereço consegue escrever no canal: trate como uma senha.
      </p>

      {secret && (
        <div role="status" className="space-y-2 rounded-xl bg-accent/10 p-3">
          <p className="text-sm font-semibold text-ink">Endereço de “{secret.webhook.name}”: copie agora, ele não aparece de novo.</p>
          <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Endereço do webhook" className={`${field} font-mono text-xs`} />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void copy(url)} className={smallButton}>
              {copied ? "Copiado!" : "Copiar endereço"}
            </button>
            <button type="button" onClick={() => setSecret(null)} className={smallButton}>
              Já copiei
            </button>
          </div>
          <p className="text-xs text-gray-400">
            Como usar: envie um POST para esse endereço com o JSON {`{"content": "texto", "username": "nome opcional"}`}. A mensagem aparece com “[bot]” no nome.
          </p>
        </div>
      )}

      <form onSubmit={handleCreate} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div>
          <label htmlFor="wh-name" className={label}>
            Nome
          </label>
          <input id="wh-name" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Deploys" className={field} />
        </div>
        <div>
          <label htmlFor="wh-channel" className={label}>
            Canal
          </label>
          <select id="wh-channel" value={channelId} onChange={(e) => setChannelId(e.target.value)} className={field}>
            {group.channels.map((c) => (
              <option key={c.id} value={c.id}>
                # {c.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={loading || !name.trim() || hooks.length >= WEBHOOK_LIMITS.perGroup}
          className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-surface-900 outline-none transition hover:bg-accent/90 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
        >
          Criar
        </button>
      </form>
      {error && (
        <p role="alert" className="rounded bg-red-500/10 px-2 py-1 text-xs text-red-400">
          {error}
        </p>
      )}

      {hooks.length === 0 ? (
        <p className="py-3 text-center text-sm text-gray-400">Nenhum webhook ainda.</p>
      ) : (
        <ul className="divide-y divide-surface-600 rounded-xl bg-surface-700">
          {hooks.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">{h.name}</span>
                <span className="block truncate text-xs text-gray-400">
                  # {channelName(h.channelId)} · {h.lastUsedAt ? `usado em ${new Date(h.lastUsedAt).toLocaleString("pt-BR")}` : "nunca usado"}
                </span>
              </span>
              <button
                type="button"
                disabled={loading}
                onClick={() => void run(async () => reveal(await regenerateWebhook(group.id, h.id)), "Não foi possível gerar o token.")}
                className={smallButton}
              >
                Gerar token novo
              </button>
              <ConfirmButton
                label="Apagar"
                onConfirm={() =>
                  void run(async () => {
                    await deleteWebhook(group.id, h.id);
                    setHooks((list) => (list ?? []).filter((x) => x.id !== h.id));
                    setSecret((s) => (s?.webhook.id === h.id ? null : s));
                  }, "Não foi possível apagar o webhook.")
                }
              />
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-gray-400">
        Até {WEBHOOK_LIMITS.perChannel} por canal e {WEBHOOK_LIMITS.perGroup} por constelação. Cada webhook manda no máximo 10 mensagens por minuto. Quem modera pode apagar as mensagens deles.
      </p>
    </div>
  );
}
