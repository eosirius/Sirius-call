import { linkify } from "../../lib/chat/linkify";

/** O texto de uma mensagem: sempre texto puro (nunca HTML), com links http/https clicáveis e quebras de linha mantidas. */
// Uma mensagem só de 1 a 3 emojis aparece grande, como nos outros chats.
const ONLY_EMOJI = /^(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*\uFE0F?\s*){1,3}$/u;

export default function MessageText({ text }: { text: string }) {
  if (text.length <= 24 && ONLY_EMOJI.test(text.trim())) {
    return <p className="whitespace-pre-wrap break-words text-4xl leading-tight">{text.trim()}</p>;
  }
  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-100">
      {linkify(text).map((part, i) =>
        part.kind === "link" ? (
          <a
            key={i}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="text-accent underline decoration-accent/40 underline-offset-2 hover:text-accent-hover"
          >
            {part.text}
          </a>
        ) : (
          <span key={i}>{part.text}</span>
        )
      )}
    </p>
  );
}
