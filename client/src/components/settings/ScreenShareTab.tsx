import { useSettings } from "../../hooks/useSettings";
import { saveQuietWhileSharing, useQuietWhileSharing } from "../../lib/notify/sharingQuiet";
import ScreenShareQualityOptions from "../ScreenShareQualityOptions";

export default function ScreenShareTab() {
  const { screenShare, setScreenShare } = useSettings();
  const quietWhileSharing = useQuietWhileSharing();

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-300">
        Quanto maior a qualidade, mais o seu computador e a sua internet trabalham. Em caso de dúvida, fique no
        Leve. A escolha vale na próxima vez que você compartilhar a tela.
      </p>

      <fieldset>
        <legend className="mb-1 text-xs font-semibold uppercase text-gray-300">Quando um amigo transmitir a tela</legend>
        <label className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 hover:bg-surface-700">
          <input
            type="radio"
            name="watch-mode"
            className="mt-1"
            checked={screenShare.watchMode === "ask"}
            onChange={() => setScreenShare({ ...screenShare, watchMode: "ask" })}
          />
          <span>
            Exigir clique para assistir
            <span className="block text-xs text-gray-400">
              Aparece só um aviso com o botão Assistir. O vídeo e o áudio da tela só são baixados depois do clique: poupa internet e CPU.
            </span>
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 hover:bg-surface-700">
          <input
            type="radio"
            name="watch-mode"
            className="mt-1"
            checked={screenShare.watchMode === "auto"}
            onChange={() => setScreenShare({ ...screenShare, watchMode: "auto" })}
          />
          <span>
            Assistir transmissões automaticamente
            <span className="block text-xs text-gray-400">A tela do amigo abre sozinha assim que ele começa a transmitir.</span>
          </span>
        </label>
        <p className="mt-1 text-xs text-gray-400">
          Vale na hora. Se a sua chamada atual foi aberta no outro modo, a economia total de internet começa na próxima vez que você entrar numa sala.
        </p>
      </fieldset>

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

      <label className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 hover:bg-surface-700">
        <input type="checkbox" className="mt-1" checked={quietWhileSharing} onChange={(e) => saveQuietWhileSharing(e.target.checked)} />
        <span>
          Silenciar os avisos enquanto eu transmito
          <span className="block text-xs text-gray-400">
            O som de mensagem nova, o de conquista e os avisos do app de computador esperam você parar de transmitir. Assim o "plim" não vai junto com o áudio da sua tela.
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
