import { useContext, useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { CallGroupContext } from "../../contexts/callGroupContext";
import { muteMember } from "../../lib/api";
import { can, roleOfId, roleRank } from "../../lib/roles";
import { accountIdOfIdentity, setVoicePref, useVoicePref, VOICE_MAX } from "../../lib/voice/prefs";
import ConfirmButton from "../groups/ConfirmButton";
import Modal from "../Modal";

interface VoiceMenuProps {
  identity: string;
  name: string;
  onClose: () => void;
}

/** O volume da voz de UMA pessoa só para mim, "mutar para mim" e (para quem tem cargo) "mutar para todos". */
export default function VoiceMenu({ identity, name, onClose }: VoiceMenuProps) {
  const accountId = accountIdOfIdentity(identity);
  const pref = useVoicePref(accountId);
  const group = useContext(CallGroupContext);
  const muteAll = useAsyncAction();
  const [done, setDone] = useState(false);
  // Mesma regra de "Tirar da chamada": precisa da permissão e de um cargo acima do da pessoa (o servidor confere de novo).
  const canMuteAll = !!group && can(group, "calls.disconnect") && roleRank(group.role) > roleRank(roleOfId(group, accountId));
  const percent = Math.round(pref.volume * 100);

  return (
    <Modal title={`Voz de ${name}`} onClose={onClose}>
      <div className="space-y-4">
        <section aria-label="Só para mim" className="space-y-3">
          <p className="text-xs text-gray-400">O que você muda aqui vale só para você; ninguém mais percebe.</p>
          <label className="block text-sm">
            <span className="mb-1 flex items-center justify-between">
              <span>Volume</span>
              <span className="tabular-nums text-gray-300">{pref.muted ? "mutada" : `${percent}%`}</span>
            </span>
            <input
              type="range"
              min={0}
              max={VOICE_MAX * 100}
              step={5}
              value={percent}
              disabled={pref.muted}
              onChange={(e) => setVoicePref(accountId, { volume: Number(e.target.value) / 100 })}
              className="w-full accent-accent"
            />
            <span className="mt-0.5 flex justify-between text-[11px] text-gray-400">
              <span>0%</span>
              <span>100%</span>
              <span>200%</span>
            </span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={pref.muted}
              onClick={() => setVoicePref(accountId, { muted: !pref.muted })}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
                pref.muted ? "bg-accent text-surface-900 hover:bg-accent-hover" : "bg-surface-600 text-ink hover:bg-surface-500"
              }`}
            >
              {pref.muted ? "Tirar o mudo para mim" : "Mutar para mim"}
            </button>
            <button
              type="button"
              onClick={() => setVoicePref(accountId, { volume: 1, muted: false })}
              disabled={pref.volume === 1 && !pref.muted}
              className="rounded-lg px-3 py-1.5 text-sm text-gray-300 transition hover:bg-surface-600 hover:text-ink disabled:opacity-40 disabled:hover:bg-transparent"
            >
              Voltar ao normal
            </button>
          </div>
        </section>

        {canMuteAll && group && (
          <section aria-label="Para todos" className="space-y-2 border-t border-surface-600 pt-3">
            <p className="text-xs text-gray-400">
              Silencia o microfone dela para todo mundo na chamada. Ela continua na sala e pode ligar o microfone de novo.
            </p>
            {muteAll.error && (
              <p role="alert" className="rounded bg-red-500/10 px-2 py-1 text-xs text-red-400">
                {muteAll.error}
              </p>
            )}
            {done && <p role="status" className="text-xs text-accent">Microfone mutado para todos.</p>}
            <ConfirmButton
              label="Mutar para todos"
              confirmLabel="Mutar para todos?"
              className="border border-surface-600"
              onConfirm={() => {
                setDone(false);
                void muteAll.run(async () => {
                  await muteMember(group.id, accountId);
                  setDone(true);
                }, "Não foi possível mutar agora.");
              }}
            />
          </section>
        )}
      </div>
    </Modal>
  );
}
