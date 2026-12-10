import { useSettings } from "../../hooks/useSettings";
import ScreenShareQualityOptions from "../ScreenShareQualityOptions";

export default function ScreenShareTab() {
  const { screenShare, setScreenShare } = useSettings();

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-300">
        Quanto maior a qualidade, mais o seu computador e a sua internet trabalham. Em caso de dúvida, fique no
        Leve. A escolha vale na próxima vez que você compartilhar a tela.
      </p>

      <ScreenShareQualityOptions settings={screenShare} onChange={setScreenShare} name="settings" />

      <label className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 hover:bg-surface-700">
        <input
          type="checkbox"
          className="mt-1"
          checked={screenShare.pauseAnimations}
          onChange={(e) => setScreenShare({ ...screenShare, pauseAnimations: e.target.checked })}
        />
        <span>
          Pausar as animações do app enquanto eu transmito
          <span className="block text-xs text-gray-400">
            Recomendado para jogos: banners e molduras animados deixam de se mexer e sobra mais placa de vídeo para o jogo.
            Voltam ao normal quando você para de transmitir.
          </span>
        </span>
      </label>

      <p className="text-xs text-gray-400">
        Enquanto você estiver compartilhando, aparece um botão de estatísticas ao lado do botão de compartilhar tela,
        mostrando o que o codificador está fazendo com a sua transmissão.
      </p>
    </div>
  );
}
