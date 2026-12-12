import { useCallback, useEffect, useState } from "react";
import { useGroups } from "../../hooks/useGroups";
import { fetchNotifications, saveNotifyPrefs, type Group } from "../../lib/api";
import { NOTIFY_LEVELS, isLevel, type NotifyLevel } from "../../lib/notify/levels";
import { setNotifyPrefs, useNotifyPrefs } from "../../lib/notify/prefsStore";
import { currentPushState, disablePush, enablePush, type PushState } from "../../lib/push/subscribe";
import { FormError } from "../auth/Field";
import { Notice, PrimaryButton, SecondaryButton } from "../account/controls";

const selectClass = "rounded bg-surface-900 px-2 py-1.5 text-sm text-ink outline-none focus:ring-2 focus:ring-accent disabled:cursor-not-allowed disabled:opacity-60";

function LevelSelect({ id, value, onChange, inherit, label }: { id: string; value: NotifyLevel | ""; onChange: (v: NotifyLevel | null) => void; inherit?: string; label: string }) {
  return (
    <select
      id={id}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(isLevel(e.target.value) ? e.target.value : null)}
      className={selectClass}
    >
      {inherit && <option value="">{inherit}</option>}
      {NOTIFY_LEVELS.map((l) => (
        <option key={l.id} value={l.id}>
          {l.label}
        </option>
      ))}
    </select>
  );
}

function GroupRow({ group, save }: { group: Group; save: (patch: { groups?: Record<string, NotifyLevel | null>; channels?: Record<string, NotifyLevel | null> }) => void }) {
  const prefs = useNotifyPrefs();
  const [open, setOpen] = useState(false);
  const own = prefs.groups[group.id] ?? "all";
  const overrides = group.channels.filter((c) => prefs.channels[c.id]).length;
  return (
    <li className="rounded-xl bg-surface-800 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{group.name}</span>
        <LevelSelect id={`notify-group-${group.id}`} label={`Avisos da constelação ${group.name}`} value={own} onChange={(v) => save({ groups: { [group.id]: v } })} />
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="rounded text-xs text-gray-300 underline outline-none transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
        >
          {open ? "Esconder canais" : overrides > 0 ? `Canais (${overrides} com regra)` : "Canais"}
        </button>
      </div>
      {open && (
        <ul className="mt-2 space-y-1.5 border-t border-surface-600 pt-2">
          {group.channels.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm text-gray-300"># {c.name}</span>
              <LevelSelect
                id={`notify-channel-${c.id}`}
                label={`Avisos do canal ${c.name}`}
                value={prefs.channels[c.id] ?? ""}
                inherit="Igual à constelação"
                onChange={(v) => save({ channels: { [c.id]: v } })}
              />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Configurações → Notificações: quanto avisar (por constelação, canal e conversas diretas) e o aviso com o app fechado. */
export default function NotificationsTab() {
  const prefs = useNotifyPrefs();
  const { groups } = useGroups(30000);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [push, setPush] = useState<PushState | "loading">("loading");
  const [pushAvailable, setPushAvailable] = useState(false);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadPush = useCallback(async () => {
    try {
      const data = await fetchNotifications();
      setNotifyPrefs(data.prefs);
      setPushAvailable(data.push.available);
      setPublicKey(data.push.publicKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar as notificações.");
    }
    setPush(await currentPushState());
  }, []);

  useEffect(() => {
    void loadPush();
  }, [loadPush]);

  async function save(patch: Parameters<typeof saveNotifyPrefs>[0]) {
    setError(null);
    setInfo(null);
    try {
      setNotifyPrefs(await saveNotifyPrefs(patch));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
    }
  }

  async function togglePush() {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (push === "on") {
        await disablePush();
        setInfo("Aviso com o app fechado desligado neste aparelho.");
      } else if (publicKey) {
        await enablePush(publicKey);
        setInfo("Pronto: este aparelho vai avisar das mensagens mesmo com o app fechado.");
      }
      setPush(await currentPushState());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível mudar o aviso.");
      setPush(await currentPushState());
    } finally {
      setBusy(false);
    }
  }

  const pushNote: Record<string, string> = {
    unsupported: "Este navegador não oferece aviso com o app fechado.",
    "in-app": "Nos aplicativos de computador e de Android o aviso funciona com o app aberto. Para avisar com ele fechado, use o site instalado pelo navegador.",
    denied: "Os avisos estão bloqueados para este site no navegador. Libere nas configurações dele para ativar.",
  };

  return (
    <div className="space-y-8">
      <section aria-labelledby="notify-push" className="space-y-3">
        <div>
          <h3 id="notify-push" className="text-xs font-semibold uppercase text-gray-300">
            Aviso com o app fechado
          </h3>
          <p className="mt-1 text-sm text-gray-300">Receba um aviso no aparelho quando chegar uma mensagem e você não estiver com o Sirius-call aberto. Vale só para este aparelho.</p>
        </div>
        {info && !error && <Notice>{info}</Notice>}
        <FormError message={error} />
        {push === "loading" ? (
          <p className="text-sm text-gray-400">Carregando...</p>
        ) : !pushAvailable ? (
          <p className="rounded-lg bg-surface-800 px-3 py-2 text-sm text-gray-300">O servidor ainda não está configurado para este tipo de aviso (faltam as chaves VAPID).</p>
        ) : push === "off" || push === "on" ? (
          push === "on" ? (
            <SecondaryButton onClick={() => void togglePush()} disabled={busy}>
              Desligar neste aparelho
            </SecondaryButton>
          ) : (
            <PrimaryButton onClick={() => void togglePush()} disabled={busy}>
              Ativar neste aparelho
            </PrimaryButton>
          )
        ) : (
          <p className="rounded-lg bg-surface-800 px-3 py-2 text-sm text-gray-300">{pushNote[push]}</p>
        )}
      </section>

      <section aria-labelledby="notify-dm" className="space-y-2">
        <h3 id="notify-dm" className="text-xs font-semibold uppercase text-gray-300">
          Conversas diretas
        </h3>
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-800 px-3 py-2.5">
          <span className="min-w-0 flex-1 text-sm font-medium">Mensagens de amigos</span>
          <select
            aria-label="Avisos das conversas diretas"
            value={prefs.dm === "none" ? "none" : "all"}
            onChange={(e) => void save({ dm: e.target.value === "none" ? "none" : "all" })}
            className={selectClass}
          >
            <option value="all">Todas as mensagens</option>
            <option value="none">Nada</option>
          </select>
        </div>
      </section>

      <section aria-labelledby="notify-groups" className="space-y-2">
        <div>
          <h3 id="notify-groups" className="text-xs font-semibold uppercase text-gray-300">
            Constelações e canais
          </h3>
          <p className="mt-1 text-sm text-gray-300">
            Escolha o padrão de cada constelação e, se quiser, uma regra só para um canal (ela vale mais que a da constelação). "Só quando me mencionarem" avisa apenas com @seu-nome.
          </p>
        </div>
        {groups === null ? (
          <p className="text-sm text-gray-400">Carregando...</p>
        ) : groups.length === 0 ? (
          <p className="text-sm text-gray-400">Você ainda não está em nenhuma constelação.</p>
        ) : (
          <ul className="space-y-2">
            {groups.map((g) => (
              <GroupRow key={g.id} group={g} save={(patch) => void save(patch)} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
