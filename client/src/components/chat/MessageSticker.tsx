import { stickerTitle } from "../../lib/stickers/catalog";
import StickerArt from "../stickers/StickerArt";

/** Uma figurinha numa mensagem: grande, sem balão, como nos outros chats. */
export default function MessageSticker({ id }: { id: string }) {
  return (
    <span className="mt-1 inline-block" title={stickerTitle(id)}>
      <StickerArt id={id} className="h-36 w-36 sm:h-40 sm:w-40" />
    </span>
  );
}
