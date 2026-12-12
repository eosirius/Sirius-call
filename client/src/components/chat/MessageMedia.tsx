import { useState } from "react";
import { chatMediaUrl, type ChatAttachment } from "../../lib/api";
import { formatSize } from "../../lib/chat/media";
import Modal from "../Modal";

/** A foto ou o vídeo de uma mensagem: foto com ampliação ao clicar, vídeo com os controles do navegador. */
export default function MessageMedia({ attachment }: { attachment: ChatAttachment }) {
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const url = chatMediaUrl(attachment.key);
  const what = attachment.kind === "video" ? "vídeo" : "foto";

  if (failed) {
    return (
      <p className="mt-1 inline-block max-w-xs rounded-xl bg-surface-700 px-3 py-2 text-xs text-gray-400">
        Este {what} não está mais disponível (foi apagado ou passou do prazo de guarda do servidor).
      </p>
    );
  }

  if (attachment.kind === "video") {
    return (
      <figure className="mt-1">
        <video
          controls
          preload="metadata"
          playsInline
          width={attachment.width}
          height={attachment.height}
          src={url}
          onError={() => setFailed(true)}
          aria-label="Vídeo enviado no chat"
          className="h-auto max-h-72 w-auto max-w-full rounded-xl bg-black sm:max-w-sm"
        />
        <figcaption className="mt-0.5 text-[11px] text-gray-500">Vídeo · {formatSize(attachment.size)}</figcaption>
      </figure>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Ampliar a foto"
        className="mt-1 block max-w-full rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <img
          src={url}
          alt="Foto enviada no chat"
          width={attachment.width}
          height={attachment.height}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-auto max-h-72 w-auto max-w-full rounded-xl bg-surface-700 object-contain sm:max-w-sm"
        />
      </button>
      {open && (
        <Modal title="Foto" size="lg" onClose={() => setOpen(false)}>
          <img src={url} alt="Foto enviada no chat, ampliada" className="mx-auto max-h-[70vh] w-auto max-w-full rounded-lg object-contain" />
          <p className="mt-3 text-center text-xs text-gray-400">
            {formatSize(attachment.size)} ·{" "}
            <a href={url} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2 hover:text-accent-hover">
              abrir o arquivo
            </a>
          </p>
        </Modal>
      )}
    </>
  );
}
