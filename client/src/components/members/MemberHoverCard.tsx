import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import type { Role } from "../../lib/api";
import ProfileCard from "../profile/ProfileCard";
import { MessageIcon, SendIcon } from "../icons";

export interface HoverTarget {
  id: string;
  name: string;
  avatar: string | null;
  banner: string | null;
  frame: string | null;
  badge: string | null;
  role: Role | null;
  subtitle: string;
  joined: string;
  /** A linha do membro na lista (a posição do cartão sai daqui). */
  rect: { top: number; left: number; bottom: number };
  /** Dá para mandar mensagem a esta pessoa (conta, não é você, amigos ligados). */
  canMessage: boolean;
  isFriend: boolean;
}

const WIDTH = 288;
const GAP = 12;

/**
 * O cartão que aparece ao passar o mouse num membro: abre à ESQUERDA da lista (como na lista de amigos do Riot Client), com
 * banner, avatar, nome, status e uma caixinha para mandar mensagem na hora. Continua aberto enquanto o mouse está nele.
 * Para quem não é amigo, a mensagem vira uma solicitação de mensagem (o servidor decide).
 */
export default function MemberHoverCard({
  target,
  onSend,
  onOpenChat,
  onEnter,
  onLeave,
}: {
  target: HoverTarget;
  onSend: (text: string) => Promise<void>;
  onOpenChat: () => void;
  onEnter: () => void;
  onLeave: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Posiciona à esquerda da linha (ou à direita se não couber) e mantém dentro da janela.
  useLayoutEffect(() => {
    const height = box.current?.offsetHeight ?? 320;
    const left = target.rect.left - WIDTH - GAP;
    const top = Math.max(8, Math.min(target.rect.top - 8, window.innerHeight - height - 8));
    setPos({ top, left: Math.max(8, left) });
  }, [target.rect.left, target.rect.top, target.id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      await onSend(body);
      setText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar a mensagem.");
    } finally {
      setSending(false);
    }
  }

  return createPortal(
    <div
      ref={box}
      role="dialog"
      aria-label={`Cartão de ${target.name}`}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      style={{ top: pos?.top ?? target.rect.top, left: pos?.left ?? target.rect.left - WIDTH - GAP, width: WIDTH, visibility: pos ? "visible" : "hidden" }}
      className="ui-pop fixed z-40 max-w-[calc(100vw-1rem)] origin-right overflow-hidden rounded-2xl bg-surface-700 panel"
    >
      <ProfileCard name={target.name} avatar={target.avatar} banner={target.banner} frame={target.frame} badge={target.badge} role={target.role} subtitle={target.subtitle} className="rounded-none bg-surface-700" />
      <div className="space-y-2 px-3 pb-3">
        <p className="rounded-lg bg-surface-900/50 px-3 py-2 text-xs text-gray-300">{target.joined}</p>
        {target.canMessage && (
          <form onSubmit={(e) => void submit(e)} className="space-y-1.5">
            <label className="relative block">
              <span className="sr-only">Mensagem para {target.name}</span>
              <input
                value={text}
                maxLength={2000}
                autoComplete="off"
                disabled={sending}
                onChange={(e) => {
                  setText(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={target.isFriend ? `Enviar mensagem para ${target.name}` : "Enviar solicitação de mensagem"}
                className="w-full rounded-lg bg-surface-800 py-2 pl-3 pr-10 text-sm text-gray-100 outline-none placeholder:text-gray-500 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={sending || text.trim().length === 0}
                aria-label="Enviar mensagem"
                title="Enviar (Enter)"
                className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-accent outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40"
              >
                <SendIcon className="h-4 w-4" />
              </button>
            </label>
            {!target.isFriend && <p className="text-[11px] leading-snug text-gray-400">Vocês ainda não são amigos: a primeira mensagem vai como solicitação, só texto, até a pessoa aceitar.</p>}
            {error && (
              <p role="alert" className="rounded bg-red-500/10 px-2 py-1 text-xs text-red-400">
                {error}
              </p>
            )}
            <button
              type="button"
              onClick={onOpenChat}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-surface-600 px-3 py-1.5 text-xs font-medium text-gray-100 outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent"
            >
              <MessageIcon className="h-4 w-4" />
              Abrir conversa
            </button>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}
