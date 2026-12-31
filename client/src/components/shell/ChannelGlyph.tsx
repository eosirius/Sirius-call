import type { Channel } from "../../lib/api";
import { isTextOnly } from "../../lib/channels";
import { ChatIcon, HashIcon, LinkIcon, LockIcon, SpeakerIcon, StageIcon } from "../icons";

/**
 * O ícone de um canal na lista, por tipo:
 *  - voz = alto-falante; palco = palco;
 *  - chat embutido de um canal de voz = "#" (como sempre foi);
 *  - canal de texto casual = balão de conversa;
 *  - canal de texto vinculado a uma voz = "#" com um elo no canto;
 *  - canal privado = cadeado no canto (por cima do balão).
 * O texto de dica (`title`) mora na linha, não aqui.
 */
export default function ChannelGlyph({ channel, chat = false, className = "h-4 w-4 shrink-0 opacity-80" }: { channel: Channel; /** true = o ícone do CHAT do canal (lista de texto); false = o do canal em si (lista de voz) */ chat?: boolean; className?: string }) {
  if (!chat) {
    return channel.type === "stage" ? <StageIcon className={className} /> : <SpeakerIcon className={className} />;
  }
  if (!isTextOnly(channel)) return <HashIcon className={className} />;
  const linked = !!channel.linkedChannelId;
  return (
    <span className="relative flex shrink-0" data-kind={linked ? "linked" : channel.private ? "private" : "text"}>
      {linked ? <HashIcon className={className} /> : <ChatIcon className={className} />}
      {linked && <LinkIcon className="absolute -bottom-1 -right-1.5 h-2.5 w-2.5 text-accent" aria-hidden="true" />}
      {channel.private && <LockIcon className="absolute -bottom-1 -right-1.5 h-2.5 w-2.5 text-amber-400" aria-hidden="true" />}
    </span>
  );
}
