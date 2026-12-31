import { useSettings } from "../../hooks/useSettings";
import { playSound } from "../../lib/sounds/engine";
import { SOUND_PROFILES } from "../../lib/sounds/settings";

const listenButton =
  "shrink-0 rounded-lg bg-surface-600 px-3 py-1.5 text-xs font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Os sons do app, num lugar só (aparece em Configurações → Sons e também em Áudio e vídeo, dentro da chamada):
 * efeitos (entrar, sair, mutar, compartilhar), o volume, o pacote de sons (Espacial, Suave, Grave, Retrô, Minimalista ou Nenhum) e o som de
 * notificação, que começa desligado e só toca se a pessoa ligar aqui.
 */
export default function SoundsSection() {
  const { sounds, setSounds } = useSettings();

  return (
    <div className="space-y-6">
      <section aria-labelledby="sounds-effects">
        <h3 id="sounds-effects" className="mb-2 text-xs font-semibold uppercase text-gray-300">
          Efeitos sonoros
        </h3>
        <label className="flex cursor-pointer items-start gap-3 rounded px-1 py-1 hover:bg-surface-600">
          <input type="checkbox" className="mt-1" checked={sounds.enabled} onChange={(e) => setSounds({ ...sounds, enabled: e.target.checked })} />
          <span>
            Tocar sons do Sirius-call
            <span className="block text-xs text-gray-400">
              Entrar e sair da chamada, alguém chegar ou sair, mutar, ensurdecer, compartilhar a tela e o toque das ligações. Desmarque para silenciar tudo.
            </span>
          </span>
        </label>

        <div className={`mt-2 flex items-center gap-3 px-1 ${sounds.enabled || sounds.notify ? "" : "opacity-50"}`}>
          <label htmlFor="setting-sound-volume" className="shrink-0 text-sm text-gray-300">
            Volume dos sons
          </label>
          <input
            id="setting-sound-volume"
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(sounds.volume * 100)}
            onChange={(e) => setSounds({ ...sounds, volume: Number(e.target.value) / 100 })}
            onPointerUp={() => playSound("peerJoin", { force: true })}
            onKeyUp={() => playSound("peerJoin", { force: true })}
            className="min-w-0 flex-1 accent-accent"
          />
          <span className="w-10 shrink-0 text-right text-sm tabular-nums text-gray-400">{Math.round(sounds.volume * 100)}%</span>
        </div>
      </section>

      <section aria-labelledby="sounds-style">
        <h3 id="sounds-style" className="mb-1 text-xs font-semibold uppercase text-gray-300">
          Pacote de sons
        </h3>
        <p className="mb-2 px-1 text-xs text-gray-400">Vale para os efeitos e para o som de notificação. Toque em Ouvir para escutar cada pacote.</p>
        <div role="radiogroup" aria-labelledby="sounds-style" className="space-y-2">
          {SOUND_PROFILES.map((p) => {
            const active = sounds.profile === p.id;
            return (
              <div key={p.id} className={`flex items-center gap-3 rounded-xl bg-surface-800 p-3 ${active ? "ring-2 ring-accent" : ""}`}>
                <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                  <input
                    type="radio"
                    name="sound-profile"
                    className="mt-1"
                    checked={active}
                    onChange={() => {
                      setSounds({ ...sounds, profile: p.id });
                      playSound("selfJoin", { force: true, profile: p.id });
                    }}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{p.name}</span>
                    <span className="block text-xs text-gray-400">{p.description}</span>
                  </span>
                </label>
                <button
                  type="button"
                  disabled={p.id === "none"}
                  onClick={() => playSound("selfJoin", { force: true, profile: p.id })}
                  className={listenButton}
                  aria-label={p.id === "none" ? "Sem som para ouvir" : `Ouvir o pacote ${p.name}`}
                >
                  Ouvir
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="sounds-notify">
        <h3 id="sounds-notify" className="mb-2 text-xs font-semibold uppercase text-gray-300">
          Notificação
        </h3>
        <div className="flex items-start gap-3 rounded-xl bg-surface-800 p-3">
          <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
            <input type="checkbox" className="mt-1" checked={sounds.notify} onChange={(e) => setSounds({ ...sounds, notify: e.target.checked })} />
            <span className="min-w-0">
              <span className="block text-sm font-semibold">Tocar um som de notificação</span>
              <span className="block text-xs text-gray-400">
                Um toque bem suave, quase imperceptível, quando chega uma mensagem de um chat que não está na tela, um pedido de amizade ou
                uma solicitação de mensagem. Vem desligado: só toca se você ligar aqui.
              </span>
            </span>
          </label>
          <button type="button" onClick={() => playSound("notify", { force: true })} className={listenButton}>
            Ouvir
          </button>
        </div>
      </section>
    </div>
  );
}
