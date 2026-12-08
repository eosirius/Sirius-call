import {
  SCREEN_SHARE_PRESETS,
  SCREEN_SHARE_PRESET_IDS,
  SELECTABLE_CODECS,
  type ScreenSharePresetId,
} from "../lib/screenShare/presets";
import type { ScreenShareSettings } from "../lib/screenShare/settings";

interface ScreenShareQualityOptionsProps {
  settings: ScreenShareSettings;
  onChange: (settings: ScreenShareSettings) => void;
  /** Evita conflito entre os grupos de opções quando houver mais de um na tela. */
  name: string;
}

/** Ao escolher um preset de 60 fps, quem está no VP8 (só CPU) passa para o codec sugerido (H.264). */
function selectPreset(settings: ScreenShareSettings, presetId: ScreenSharePresetId): ScreenShareSettings {
  const preset = SCREEN_SHARE_PRESETS[presetId];
  const codec = preset.frameRate >= 60 && settings.codec === "vp8" ? preset.codec : settings.codec;
  return { ...settings, presetId, codec };
}

// As escolhas de qualidade e codec. Usado no menu rápido da barra e na janela de Configurações.
export default function ScreenShareQualityOptions({ settings, onChange, name }: ScreenShareQualityOptionsProps) {
  const is60fps = SCREEN_SHARE_PRESETS[settings.presetId].frameRate >= 60;

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-1 text-xs font-semibold uppercase text-gray-300">Qualidade</legend>
        {SCREEN_SHARE_PRESET_IDS.map((id) => (
          <label key={id} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-surface-700">
            <input
              type="radio"
              name={`${name}-preset`}
              checked={settings.presetId === id}
              onChange={() => onChange(selectPreset(settings, id))}
            />
            {SCREEN_SHARE_PRESETS[id].label}
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend className="mb-1 text-xs font-semibold uppercase text-gray-300">Codec</legend>
        {is60fps && (
          <p className="mb-1 rounded bg-surface-900 px-2 py-1 text-xs text-gray-300">
            60 fps pesa bastante: o H.264 costuma usar a placa de vídeo e aguenta melhor (por isso o escolhemos ao selecionar estes presets). Acompanhe pelo botão de
            estatísticas durante a transmissão; se aparecer limite de CPU, baixe a qualidade.
          </p>
        )}
        {SELECTABLE_CODECS.map((codec) => (
          <label key={codec.id} className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 hover:bg-surface-700">
            <input
              type="radio"
              name={`${name}-codec`}
              className="mt-1"
              checked={settings.codec === codec.id}
              onChange={() => onChange({ ...settings, codec: codec.id })}
            />
            <span>
              {codec.label}
              <span className="block text-xs text-gray-400">{codec.description}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}
