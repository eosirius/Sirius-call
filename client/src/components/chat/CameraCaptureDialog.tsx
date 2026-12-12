import { useCallback, useEffect, useRef, useState } from "react";
import Modal from "../Modal";
import { CameraIcon } from "../icons";

interface CameraCaptureDialogProps {
  /** A câmera escolhida em Configurações (null = a padrão). */
  deviceId: string | null;
  onClose: () => void;
  /** A foto tirada. `sendNow` = true no envio rápido; false = só vai para a prévia do chat (para pôr legenda). */
  onPhoto: (file: File, sendNow: boolean) => void;
}

type Status = "starting" | "live" | "error";

function describeError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "O acesso à câmera foi negado. Libere a câmera nas permissões do navegador (ou do app) e tente de novo.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "Nenhuma câmera foi encontrada. Conecte uma câmera, ou escolha outra em Configurações → Áudio e vídeo.";
  if (name === "NotReadableError") return "A câmera está em uso por outro programa. Feche-o e tente de novo.";
  return "Não foi possível abrir a câmera.";
}

const mirror = "[transform:scaleX(-1)]";
const secondary =
  "rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50";
const primary =
  "rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink disabled:cursor-not-allowed disabled:opacity-50";

/**
 * "Tirar foto": abre a câmera, mostra o que ela vê e tira a foto (JPEG, sem espelhar). A foto tirada aparece como prévia, com
 * três saídas: Refazer, "Adicionar legenda" (vai para a prévia do chat) e "Enviar" (envio rápido). A câmera só fica ligada
 * enquanto a janelinha está aberta; a imagem nunca sai do aparelho antes de a pessoa enviar.
 */
export default function CameraCaptureDialog({ deviceId, onClose, onPhoto }: CameraCaptureDialogProps) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<Status>("starting");
  const [error, setError] = useState<string | null>(null);
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null);
  // Trocar de câmera (frontal/traseira em celulares): alterna entre as duas.
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [flash, setFlash] = useState(false);

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  const start = useCallback(async () => {
    stop();
    setStatus("starting");
    setError(null);
    try {
      const base = { width: { ideal: 1280 }, height: { ideal: 960 } };
      const constraints: MediaStreamConstraints = {
        audio: false,
        video: deviceId ? { ...base, deviceId: { exact: deviceId } } : { ...base, facingMode: facing },
      };
      let media: MediaStream;
      try {
        media = await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err) {
        // A câmera salva nas Configurações pode não existir mais: tenta a padrão antes de desistir.
        if (deviceId && err instanceof DOMException && err.name === "OverconstrainedError") {
          media = await navigator.mediaDevices.getUserMedia({ audio: false, video: base });
        } else {
          throw err;
        }
      }
      stream.current = media;
      const el = video.current;
      if (el) {
        el.srcObject = media;
        await el.play().catch(() => undefined);
      }
      setStatus("live");
    } catch (err) {
      setError(describeError(err));
      setStatus("error");
    }
  }, [deviceId, facing, stop]);

  useEffect(() => {
    void start();
    return stop;
  }, [start, stop]);

  // A prévia da foto tirada libera o endereço temporário ao sair.
  useEffect(
    () => () => {
      if (shot) URL.revokeObjectURL(shot.url);
    },
    [shot]
  );

  function capture() {
    const el = video.current;
    if (!el || status !== "live" || el.videoWidth === 0) return;
    const canvas = document.createElement("canvas");
    canvas.width = el.videoWidth;
    canvas.height = el.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
    setFlash(true);
    window.setTimeout(() => setFlash(false), 140);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError("Não foi possível tirar a foto.");
          return;
        }
        const file = new File([blob], `foto-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.jpg`, { type: "image/jpeg" });
        setShot({ file, url: URL.createObjectURL(blob) });
        stop(); // com a foto tirada, a câmera já pode desligar
      },
      "image/jpeg",
      0.9
    );
  }

  function retake() {
    setShot(null);
    void start();
  }

  function use(sendNow: boolean) {
    if (!shot) return;
    onPhoto(shot.file, sendNow);
    onClose();
  }

  return (
    <Modal title="Tirar foto" size="md" onClose={onClose}>
      <div className="space-y-3">
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-surface-900">
          {shot && <img src={shot.url} alt="A foto que você tirou" className="h-full w-full object-contain" />}
          {/* O vídeo continua montado mesmo com a foto na tela: "Refazer" reabre a câmera nele. */}
          <video ref={video} muted playsInline aria-label="Imagem da câmera" className={`h-full w-full object-cover ${facing === "user" ? mirror : ""} ${shot ? "hidden" : ""}`} />
          {!shot && status === "starting" && <p className="absolute inset-0 flex items-center justify-center text-sm text-gray-300">Abrindo a câmera...</p>}
          {!shot && status === "error" && (
            <p role="alert" className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-red-300">
              {error}
            </p>
          )}
          {flash && <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-ink/70" />}
        </div>

        {shot ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={retake} className={secondary}>
              Refazer
            </button>
            <button type="button" onClick={() => use(false)} className={secondary}>
              Adicionar legenda
            </button>
            <button type="button" onClick={() => use(true)} className={primary}>
              Enviar
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            {/* Em celular com duas câmeras: alterna frontal e traseira (sem câmera escolhida nas Configurações). */}
            <button
              type="button"
              onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))}
              disabled={deviceId !== null || status === "starting"}
              title={deviceId ? "Você escolheu uma câmera nas Configurações" : "Alternar entre a câmera da frente e a de trás"}
              className={secondary}
            >
              Virar câmera
            </button>
            <button
              type="button"
              onClick={capture}
              disabled={status !== "live"}
              aria-label="Tirar a foto"
              className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-surface-900 outline-none ring-4 ring-surface-600 transition hover:bg-accent-hover focus-visible:ring-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              <CameraIcon className="h-6 w-6" />
            </button>
            <button type="button" onClick={onClose} className={secondary}>
              Cancelar
            </button>
          </div>
        )}
        <p className="text-xs text-gray-400">A foto só sai do seu aparelho quando você tocar em Enviar.</p>
      </div>
    </Modal>
  );
}
