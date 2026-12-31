import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useGroups } from "../../hooks/useGroups";
import { fetchNotifications, saveNotifyPrefs, type Group } from "../../lib/api";
import { NOTIFY_LEVELS, isLevel, type NotifyLevel } from "../../lib/notify/levels";
import { setNotifyPrefs, useNotifyPrefs } from "../../lib/notify/prefsStore";
import { getAndroidBridge } from "../../lib/android";
import { currentPushState, disablePush, enablePush, pushChannelLabel, pushNeedsIosInstall, pushSupport, type PushState } from "../../lib/push/subscribe";
import { isAutoAwayEnabled, setAutoAwayEnabled, subscribeAutoAway } from "../../lib/presence/autoAway";
import Toggle from "../roles/Toggle";
import { formatClock, parseClock } from "../../lib/notify/quiet";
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
  const autoAwayOn = useSyncExternalStore(subscribeAutoAway, isAutoAwayEnabled, () => true);
  const { groups } = useGroups(30000);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [push, setPush] = useState<PushState | "loading">("loading");
  const [pushAvailable, setPushAvailable] = useState(false);
  const [pushLabel, setPushLabel] = useState<string>("Web Push");
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadPush = useCallback(async () => {
    try {
      const data = await fetchNotifications();
      setNotifyPrefs(data.prefs);
      // O app Android nativo avisa pelo FCM; o navegador e o app instalado (PWA), pelo Web Push (VAPID).
      setPushAvailable(pushSupport() === "native" ? data.push.providers.fcm : data.push.available);
      setPublicKey(data.push.publicKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar as notificações.");
    }
    const state = await currentPushState();
    if (state === "on") setPushLabel(await pushChannelLabel());
    setPush(state);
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
      } else {
        await enablePush(publicKey);
        setInfo("Pronto: este aparelho vai avisar das mensagens mesmo com o app fechado.");
      }
      const state = await currentPushState();
      if (state === "on") setPushLabel(await pushChannelLabel());
      setPush(state);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível mudar o aviso.");
      setPush(await currentPushState());
    } finally {
      setBusy(false);
    }
  }

  const inAppNote = getAndroidBridge()
    ? "Este app Android foi gerado sem o aviso com o app fechado (falta o Firebase). Gere o app de novo com o google-services.json, ou use o site instalado pelo navegador."
    : "No aplicativo de computador o aviso funciona com o app aberto. Para avisar com ele fechado, use o site instalado pelo navegador.";
  const pushNote: Record<string, string> = {
    unsupported: pushNeedsIosInstall()
      ? "No iPhone e no iPad o aviso com o app fechado só funciona com o Sirius-call na Tela de Início: toque em Compartilhar, escolha Adicionar à Tela de Início, abra o app pelo novo ícone e volte aqui para ativar (precisa do iOS 16.4 ou mais novo)."
      : "Este navegador não oferece aviso com o app fechado.",
    "in-app": inAppNote,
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
          <p className="rounded-lg bg-surface-800 px-3 py-2 text-sm text-gray-300">O servidor ainda não está configurado para este tipo de aviso ({pushSupport() === "native" ? "falta FCM_SERVICE_ACCOUNT_JSON" : "faltam as chaves VAPID"}).</p>
        ) : push === "off" || push === "on" ? (
          push === "on" ? (
            <>
              <p role="status" className="rounded-lg bg-surface-800 px-3 py-2 text-sm text-ink">
                Push nativo ativo ({pushLabel})
              </p>
              <SecondaryButton onClick={() => void togglePush()} disabled={busy}>
                Desligar neste aparelho
              </SecondaryButton>
            </>
          ) : (
            <PrimaryButton onClick={() => void togglePush()} disabled={busy}>
              Ativar neste aparelho
            </PrimaryButton>
          )
        ) : (
          <p className="rounded-lg bg-surface-800 px-3 py-2 text-sm text-gray-300">{pushNote[push]}</p>
        )}
      </section>

      <section aria-labelledby="notify-away" className="space-y-2">
        <h3 id="notify-away" className="text-xs font-semibold uppercase text-gray-300">
          Status
        </h3>
        <div className="flex items-center gap-3 rounded-xl bg-surface-800 px-3 py-2.5">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">Ficar Ausente sozinho</span>
            <span className="block text-xs text-gray-400">Depois de 10 minutos sem usar o app (nunca durante uma chamada). Volta a Disponível assim que você mexer. Não muda Não perturbar nem Invisível.</span>
          </span>
          <Toggle checked={autoAwayOn} onChange={setAutoAwayEnabled} label="Ficar Ausente sozinho" />
        </div>
      </section>

      <section aria-labelledby="notify-quiet" className="space-y-2">
        <h3 id="notify-quiet" className="text-xs font-semibold uppercase text-gray-300">
          Horário silencioso
        </h3>
        <div className="space-y-2 rounded-xl bg-surface-800 px-3 py-2.5">
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">Sem avisos nesse horário</span>
              <span className="block text-xs text-gray-400">Sem som e sem aviso com o app fechado, nem de menção (horário de Brasília). As mensagens continuam chegando nos canais.</span>
            </span>
            <Toggle checked={!!prefs.quiet} onChange={(on) => void save({ quiet: on ? { from: 23 * 60, to: 7 * 60 } : null })} label="Horário silencioso" />
          </div>
          {prefs.quiet && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <label className="flex items-center gap-2">
                <span className="text-gray-300">Das</span>
                <input
                  type="time"
                  value={formatClock(prefs.quiet.from)}
                  onChange={(e) => {
                    const from = parseClock(e.target.value);
                    if (from === null || !prefs.quiet) return;
                    if (from === prefs.quiet.to) return setError("O início e o fim do horário silencioso não podem ser iguais.");
                    void save({ quiet: { from, to: prefs.quiet.to } });
                  }}
                  className="rounded-lg bg-surface-700 px-2 py-1 text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
              </label>
              <label className="flex items-center gap-2">
                <span className="text-gray-300">até</span>
                <input
                  type="time"
                  value={formatClock(prefs.quiet.to)}
                  onChange={(e) => {
                    const to = parseClock(e.target.value);
                    if (to === null || !prefs.quiet) return;
                    if (to === prefs.quiet.from) return setError("O início e o fim do horário silencioso não podem ser iguais.");
                    void save({ quiet: { from: prefs.quiet.from, to } });
                  }}
                  className="rounded-lg bg-surface-700 px-2 py-1 text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
              </label>
            </div>
          )}
        </div>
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
