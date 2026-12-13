import { useEffect, useRef, useState } from "react";
import { copyText } from "../../lib/clipboard";
import type { Group } from "../../lib/api";
import { richParts } from "../../lib/chat/richText";
import { roleTextClass } from "../../lib/roles";
import { CheckIcon, CopyIcon } from "../icons";

// Uma mensagem só de 1 a 3 emojis aparece grande, como nos outros chats.
const ONLY_EMOJI = /^(?:\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*️?\s*){1,3}$/u;

/** Bloco de código (```): fonte de largura fixa, rolagem na horizontal e botão de copiar. */
function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    if (!(await copyText(code))) return;
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="my-1 w-full min-w-0 overflow-hidden rounded-lg bg-surface-900 ring-1 ring-surface-600/70">
      <div className="flex items-center justify-between gap-2 border-b border-surface-600/60 px-2.5 py-1 text-[11px] text-gray-400">
        <span className="truncate font-mono">{lang || "código"}</span>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={copied ? "Código copiado" : "Copiar o código"}
          className="flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 outline-none transition hover:bg-surface-700 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
        >
          {copied ? <CheckIcon className="h-3.5 w-3.5 text-accent" /> : <CopyIcon className="h-3.5 w-3.5" />}
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
      <pre className="max-h-72 overflow-auto px-3 py-2 text-xs leading-relaxed text-gray-100">
        <code className="font-mono">{code}</code>
      </pre>
    </div>
  );
}

/**
 * O texto de uma mensagem: sempre texto puro (nunca HTML), com links http/https clicáveis, quebras de linha mantidas,
 * blocos de código (```), código no meio da frase (`x`) e @menções destacadas (`mentions` vem do servidor).
 */
export default function MessageText({
  text,
  mentions,
  tags,
  group,
  selfId,
}: {
  text: string;
  mentions?: { id: string; name: string }[];
  /** @todos e @cargo que valeram (o servidor manda); precisam de `group` para pegar a cor do cargo. */
  tags?: { name: string; roleId: string | null }[];
  group?: Group | null;
  selfId?: string;
}) {
  if (text.length <= 24 && ONLY_EMOJI.test(text.trim())) {
    return <p className="whitespace-pre-wrap break-words text-4xl leading-tight">{text.trim()}</p>;
  }
  const tagMentions = (tags ?? []).map((t) => ({ id: t.roleId ? `role:${t.roleId}` : "tag:todos", name: t.name }));
  const parts = richParts(text, [...(mentions ?? []), ...tagMentions]);
  const inlineParts = (items: typeof parts, keyBase: number) =>
    items.map((part, i) => {
      const key = `${keyBase}-${i}`;
      if (part.kind === "link") {
        return (
          <a
            key={key}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="text-accent underline decoration-accent/40 underline-offset-2 hover:text-accent-hover"
          >
            {part.text}
          </a>
        );
      }
      if (part.kind === "code") {
        return (
          <code key={key} className="rounded bg-surface-900 px-1 py-0.5 font-mono text-[0.85em] text-gray-100">
            {part.text}
          </code>
        );
      }
      if (part.kind === "mention" && part.id.startsWith("role:")) {
        const role = group?.roles.find((r) => `role:${r.id}` === part.id);
        const mineRole = !!selfId && !!group && !!role && (group.roleHolders[selfId] ?? []).includes(role.id);
        return (
          <span key={key} className={`rounded px-1 font-medium ${mineRole ? "bg-accent/30" : "bg-surface-600/70"} ${roleTextClass(role?.color) || "text-accent"}`}>
            {part.text}
          </span>
        );
      }
      if (part.kind === "mention") {
        const me = part.id === selfId;
        return (
          <span key={key} className={`rounded px-1 font-medium ${me ? "bg-accent text-surface-900" : "bg-accent/20 text-accent"}`}>
            {part.text}
          </span>
        );
      }
      return <span key={key}>{part.kind === "text" ? part.text : ""}</span>;
    });

  // Agrupa o que fica na mesma linha de texto entre um bloco de código e outro.
  const groups: ({ block: { code: string; lang: string } } | { items: typeof parts })[] = [];
  for (const part of parts) {
    if (part.kind === "block") groups.push({ block: part });
    else {
      const prev = groups[groups.length - 1];
      if (prev && "items" in prev) prev.items.push(part);
      else groups.push({ items: [part] });
    }
  }

  return (
    <div className="min-w-0 max-w-full">
      {groups.map((group, g) =>
        "block" in group ? (
          <CodeBlock key={g} code={group.block.code} lang={group.block.lang} />
        ) : (
          <p key={g} className="whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-100">
            {inlineParts(group.items, g)}
          </p>
        )
      )}
    </div>
  );
}
