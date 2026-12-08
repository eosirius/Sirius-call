import { useState } from "react";
import { useMaybeRoomContext } from "@livekit/components-react";
import { supportsOutputSelection, useMediaDevices } from "../../hooks/useMediaDevices";
import { useSettings } from "../../hooks/useSettings";
import { useNoiseFilterState, type NoiseFilterState } from "../../lib/audio/noiseFilterStatus";
import { playSound } from "../../lib/sounds/engine";
import {
  toAudioProcessing,
  withDevice,
  withProcessing,
  type DeviceKind,
  type ProcessingKey,
} from "../../lib/devices/prefs";
import DeviceSelect from "./DeviceSelect";

const PROCESSING_OPTIONS: { key: ProcessingKey; label: string; description: string }[] = [
  { key: "noiseSuppression", label: "Supressão de ruído", description: "Reduz barulho de fundo, como ventilador e teclado." },
  { key: "echoCancellation", label: "Cancelamento de eco", description: "Evita que o som das caixas volte pelo seu microfone." },
  { key: "autoGainControl", label: "Controle automático de volume", description: "Mantém o volume da sua voz mais estável." },
];

const NOISE_FILTER_STATUS: Record<NoiseFilterState, string | null> = {
  off: null,
  loading: "Carregando o filtro…",
  active: "Ativo no seu microfone.",
  error: "Não foi possível ativar neste computador. Seu microfone segue só com o filtro do navegador.",
};

export default function AudioVideoTab() {
  // Fora de uma chamada (lobby) não há sala: as escolhas só são salvas e valem ao entrar.
  const room = useMaybeRoomContext();
  const { devices: prefs, setDevices: setPrefs, sounds, setSounds } = useSettings();
  const [error, setError] = useState<string | null>(null);
  const noiseFilterState = useNoiseFilterState();
  const noiseFilterStatus = prefs.advancedNoiseFilter ? NOISE_FILTER_STATUS[noiseFilterState] : null;

  const microphone = useMediaDevices("audioinput", prefs.audioinput);
  const speaker = useMediaDevices("audiooutput", prefs.audiooutput);
  const camera = useMediaDevices("videoinput", prefs.videoinput);
  const outputSupported = supportsOutputSelection();

  async function chooseDevice(kind: DeviceKind, deviceId: string) {
    try {
      setError(null);
      await room?.switchActiveDevice(kind, deviceId);
      setPrefs(withDevice(prefs, kind, deviceId));
    } catch {
      setError("Não foi possível usar esse dispositivo. Ele pode estar em uso por outro programa.");
    }
  }

  async function changeProcessing(key: ProcessingKey, value: boolean) {
    const next = withProcessing(prefs, key, value);
    setPrefs(next);
    const localParticipant = room?.localParticipant;
    if (!localParticipant?.isMicrophoneEnabled) return; // Vale na próxima vez que o microfone for ligado.

    // O navegador só aplica esses ajustes ao abrir o microfone, então reiniciamos rapidinho.
    try {
      setError(null);
      await localParticipant.setMicrophoneEnabled(false);
      await localParticipant.setMicrophoneEnabled(true, toAudioProcessing(next));
    } catch {
      setError("Não foi possível reiniciar o microfone com o novo ajuste.");
    }
  }

  return (
    <div className="space-y-5">
      {!room && (
        <p className="rounded bg-surface-900 px-3 py-2 text-sm text-gray-300">
          Estas escolhas ficam salvas e valem na próxima chamada em que você entrar.
        </p>
      )}

      {error && (
        <p role="alert" className="rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {error}
        </p>
      )}

      <section className="space-y-4">
        <DeviceSelect
          id="setting-microphone"
          label="Microfone"
          fallbackName="Microfone"
          devices={microphone.devices}
          value={microphone.selectedId}
          onChange={(id) => void chooseDevice("audioinput", id)}
        />

        <div>
          <DeviceSelect
            id="setting-speaker"
            label="Saída de som (fone ou caixa)"
            fallbackName="Saída"
            devices={speaker.devices}
            value={speaker.selectedId}
            disabled={!outputSupported}
            emptyText={outputSupported ? "Nenhum dispositivo encontrado" : "Não disponível neste navegador"}
            onChange={(id) => void chooseDevice("audiooutput", id)}
          />
          {!outputSupported && (
            <p className="mt-1 text-xs text-gray-400">
              Este navegador não deixa escolher a saída de som. O áudio sai pelo dispositivo padrão do sistema.
            </p>
          )}
        </div>

        <div>
          <DeviceSelect
            id="setting-camera"
            label="Câmera"
            fallbackName="Câmera"
            devices={camera.devices}
            value={camera.selectedId}
            onChange={(id) => void chooseDevice("videoinput", id)}
          />
          {camera.devices.length > 0 && !camera.hasLabels && (
            <button
              type="button"
              onClick={() => void camera.refresh(true)}
              className="mt-2 rounded bg-surface-600 px-3 py-1 text-xs transition hover:bg-surface-700"
            >
              Permitir acesso à câmera para mostrar os nomes
            </button>
          )}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-xs font-semibold uppercase text-gray-300">Processamento do microfone</h3>
        <ul className="space-y-2">
          {PROCESSING_OPTIONS.map((option) => (
            <li key={option.key}>
              <label className="flex cursor-pointer items-start gap-3 rounded px-1 py-1 hover:bg-surface-600">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={prefs[option.key]}
                  onChange={(e) => void changeProcessing(option.key, e.target.checked)}
                />
                <span>
                  {option.label}
                  <span className="block text-xs text-gray-400">{option.description}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>

        <label className="mt-3 flex cursor-pointer items-start gap-3 rounded border border-surface-600 px-2 py-2 hover:bg-surface-600">
          <input
            type="checkbox"
            className="mt-1"
            checked={prefs.advancedNoiseFilter}
            onChange={(e) => setPrefs({ ...prefs, advancedNoiseFilter: e.target.checked })}
          />
          <span>
            Supressão de ruído avançada (RNNoise)
            <span className="block text-xs text-gray-400">
              Filtro de inteligência artificial que roda no seu computador (nada é enviado para fora) e corta teclado,
              ventilador, rua e vozes ao fundo. Usa um pouco mais de processador. Vale na hora, sem reiniciar.
            </span>
            {noiseFilterStatus && (
              <span
                className={`mt-1 block text-xs ${noiseFilterState === "error" ? "text-red-400" : "text-accent"}`}
              >
                {noiseFilterStatus}
              </span>
            )}
          </span>
        </label>

        <p className="mt-2 text-xs text-gray-400">
          Dica: com o filtro avançado ligado, mantenha também o cancelamento de eco. Se a sua voz sair "abafada" ou
          cortada, desligue a supressão de ruído do navegador (a de cima) e deixe só a avançada.
        </p>
      </section>

      <section>
        <h3 className="mb-2 text-xs font-semibold uppercase text-gray-300">Efeitos sonoros</h3>
        <label className="flex cursor-pointer items-start gap-3 rounded px-1 py-1 hover:bg-surface-600">
          <input
            type="checkbox"
            className="mt-1"
            checked={sounds.enabled}
            onChange={(e) => setSounds({ ...sounds, enabled: e.target.checked })}
          />
          <span>
            Tocar sons do Sirius-call
            <span className="block text-xs text-gray-400">
              Entrar e sair da chamada, alguém chegar ou sair, mutar, ensurdecer e compartilhar a tela. Desmarque para silenciar tudo.
            </span>
          </span>
        </label>

        <div className={`mt-2 flex items-center gap-3 px-1 ${sounds.enabled ? "" : "opacity-50"}`}>
          <label htmlFor="setting-sound-volume" className="shrink-0 text-sm text-gray-300">
            Volume dos efeitos
          </label>
          <input
            id="setting-sound-volume"
            type="range"
            min={0}
            max={100}
            step={5}
            disabled={!sounds.enabled}
            value={Math.round(sounds.volume * 100)}
            onChange={(e) => setSounds({ ...sounds, volume: Number(e.target.value) / 100 })}
            onPointerUp={() => playSound("peerJoin")}
            onKeyUp={() => playSound("peerJoin")}
            className="min-w-0 flex-1 accent-accent"
          />
          <span className="w-10 shrink-0 text-right text-sm tabular-nums text-gray-400">
            {Math.round(sounds.volume * 100)}%
          </span>
        </div>

        <button
          type="button"
          disabled={!sounds.enabled}
          onClick={() => playSound("selfJoin")}
          className="mt-2 rounded bg-surface-600 px-3 py-1 text-xs transition hover:bg-surface-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Ouvir exemplo
        </button>
      </section>
    </div>
  );
}
