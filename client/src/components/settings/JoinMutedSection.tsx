import { saveJoinMuted, useJoinMuted } from "../../lib/call/joinPrefs";
import { saveConfirmLeave, useConfirmLeave } from "../../lib/call/leaveGuard";

/** "Entrar com o microfone desligado": você liga quando quiser, pelo botão do dock. Vale na próxima vez que entrar numa chamada. */
export default function JoinMutedSection() {
  const joinMuted = useJoinMuted();
  const confirmLeave = useConfirmLeave();
  return (
    <section aria-labelledby="join-muted-title" className="mt-4">
      <h3 id="join-muted-title" className="text-sm font-semibold text-ink">
        Ao entrar na chamada
      </h3>
      <label className="mt-2 flex cursor-pointer items-start gap-3 rounded border border-surface-600 px-2 py-2 hover:bg-surface-600">
        <input type="checkbox" className="mt-1" checked={joinMuted} onChange={(e) => saveJoinMuted(e.target.checked)} />
        <span>
          Entrar com o microfone desligado
          <span className="block text-xs text-gray-400">Ninguém te ouve até você ligar o microfone. Vale na próxima chamada em que você entrar.</span>
        </span>
      </label>
      <label className="mt-1.5 flex cursor-pointer items-start gap-3 rounded border border-surface-600 px-2 py-2 hover:bg-surface-600">
        <input type="checkbox" className="mt-1" checked={confirmLeave} onChange={(e) => saveConfirmLeave(e.target.checked)} />
        <span>
          Avisar antes de fechar a aba durante uma chamada
          <span className="block text-xs text-gray-400">Evita derrubar a chamada sem querer. Só vale no navegador (os apps não usam esse aviso).</span>
        </span>
      </label>
    </section>
  );
}
