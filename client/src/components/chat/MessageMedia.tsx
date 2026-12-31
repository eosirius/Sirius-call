import { useContext, useEffect, useState } from "react";
import { chatMediaUrl, type ChatAttachment } from "../../lib/api";
import { formatSize } from "../../lib/chat/media";
import { GalleryContext } from "../../contexts/galleryContext";
import { galleryStep, neighborPhoto, photoPosition } from "../../lib/chat/gallery";
import { formatMessageTime } from "../../lib/chat/format";
import Modal from "../Modal";

/** A foto ou o vídeo de uma mensagem: foto com ampliação ao clicar, vídeo com os controles do navegador. */
export default function MessageMedia({ attachment }: { attachment: ChatAttachment }) {
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  // A foto que está ampliada agora: começa nesta e muda com ← e → pelas fotos do chat.
  const [shownKey, setShownKey] = useState(attachment.key);
  const photos = useContext(GalleryContext);
  const url = chatMediaUrl(attachment.key);
  const what = attachment.kind === "video" ? "vídeo" : "foto";

  const prev = neighborPhoto(photos, shownKey, -1);
  const next = neighborPhoto(photos, shownKey, 1);
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      const step = galleryStep(e);
      if (step === null) return;
      const target = step < 0 ? prev : next;
      if (!target) return;
      e.preventDefault();
      setShownKey(target.key);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, prev, next]);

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
        onClick={() => {
          setShownKey(attachment.key);
          setOpen(true);
        }}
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
        <Modal title={photoPosition(photos, shownKey) ? `Foto · ${photoPosition(photos, shownKey)}` : "Foto"} size="lg" onClose={() => setOpen(false)}>
          <div className="relative">
            <img src={chatMediaUrl(shownKey)} alt="Foto enviada no chat, ampliada" className="mx-auto max-h-[70vh] w-auto max-w-full rounded-lg object-contain" />
            {prev && (
              <button type="button" onClick={() => setShownKey(prev.key)} aria-label="Foto anterior" title="Foto anterior (←)" className="absolute left-1 top-1/2 -translate-y-1/2 rounded-full bg-surface-900/70 px-3 py-2 text-xl leading-none text-ink outline-none transition hover:bg-surface-900 focus-visible:ring-2 focus-visible:ring-accent">
                ‹
              </button>
            )}
            {next && (
              <button type="button" onClick={() => setShownKey(next.key)} aria-label="Próxima foto" title="Próxima foto (→)" className="absolute right-1 top-1/2 -translate-y-1/2 rounded-full bg-surface-900/70 px-3 py-2 text-xl leading-none text-ink outline-none transition hover:bg-surface-900 focus-visible:ring-2 focus-visible:ring-accent">
                ›
              </button>
            )}
          </div>
          <p className="mt-3 text-center text-xs text-gray-400">
            {(() => {
              const current = photos.find((p) => p.key === shownKey);
              return current ? `${current.authorName} · ${formatMessageTime(current.createdAt)} · ${formatSize(current.size)}` : formatSize(attachment.size);
            })()}{" "}
            ·{" "}
            <a href={chatMediaUrl(shownKey)} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2 hover:text-accent-hover">
              abrir o arquivo
            </a>{" "}
            ·{" "}
            <a href={chatMediaUrl(shownKey)} download className="text-accent underline underline-offset-2 hover:text-accent-hover">
              baixar
            </a>
          </p>
        </Modal>
      )}
    </>
  );
}
