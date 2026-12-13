import { useCallback, useEffect, useState } from "react";
import { fetchSessions, revokeOtherSessions, revokeSessionById, type SessionInfo } from "../../lib/api";
import { describeDevice, timeAgo } from "../../lib/auth/device";
import ConfirmButton from "../groups/ConfirmButton";
import { FormError } from "../auth/Field";
import { Notice, SecondaryButton } from "./controls";

/** Sessões ativas: os aparelhos em que a conta está aberta. Dá para encerrar um ou todos os outros (a atual fica). */
export default function SessionsSection() {
  const [sessions, setSessions] = useState<SessionInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setSessions(await fetchSessions());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar as sessões.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function revoke(id: string) {
    setInfo(null);
    try {
      await revokeSessionById(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível encerrar a sessão.");
    }
  }

  async function revokeOthers() {
    setInfo(null);
    try {
      const count = await revokeOtherSessions();
      setInfo(count === 0 ? "Não havia outras sessões abertas." : `${count} ${count === 1 ? "sessão encerrada" : "sessões encerradas"}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível encerrar as sessões.");
    }
  }

  const others = (sessions ?? []).filter((s) => !s.current).length;

  return (
    <section aria-labelledby="sessions-title" className="space-y-3">
      <div>
        <h3 id="sessions-title" className="text-xs font-semibold uppercase text-gray-400">
          Sessões ativas
        </h3>
        <p className="mt-1 text-sm text-gray-300">Os aparelhos em que a sua conta está aberta. Se algum não for seu, encerre e troque a senha.</p>
      </div>

      {info && !error && <Notice>{info}</Notice>}
      <FormError message={error} />

      <ul className="space-y-2">
        {sessions === null && !error && <li className="text-sm text-gray-400">Carregando...</li>}
        {(sessions ?? []).map((s) => (
          <li key={s.id} className="flex items-center gap-3 rounded-xl bg-surface-800 px-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">
                {describeDevice(s.userAgent)}
                {s.current && <span className="ml-2 rounded-full bg-accent/20 px-2 py-0.5 text-xs font-semibold text-accent">Este aparelho</span>}
              </span>
              <span className="block truncate text-xs text-gray-400">
                {s.current ? "Ativa agora" : `Ativa ${timeAgo(s.lastSeenAt)}`}
                {s.ipHint ? ` · rede ${s.ipHint}` : ""} · entrou {timeAgo(s.createdAt)}
              </span>
            </span>
            {!s.current && <ConfirmButton label="Encerrar" confirmLabel="Encerrar mesmo?" onConfirm={() => void revoke(s.id)} />}
          </li>
        ))}
      </ul>

      {others > 0 && (
        <SecondaryButton onClick={() => void revokeOthers()}>
          Encerrar todas as outras ({others})
        </SecondaryButton>
      )}
    </section>
  );
}
