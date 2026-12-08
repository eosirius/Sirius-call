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

      <p className="text-xs text-gray-400">
        Enquanto você estiver compartilhando, aparece um botão de estatísticas ao lado do botão de compartilhar tela,
        mostrando o que o codificador está fazendo com a sua transmissão.
      </p>
    </div>
  );
}
