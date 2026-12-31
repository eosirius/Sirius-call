import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useClosing } from "../../hooks/useClosing";
import type { MessageAction, MessageMenuItem } from "../../lib/chat/messageMenu";

const WIDTH = 220;
const ITEMS = '[role="menuitem"]';
const base = "flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-accent";

/**
 * O menu do botão direito numa mensagem (como no Discord). Os itens vêm de `messageMenuItems`; quem abriu faz a ação.
 * Fecha com Esc, clicando fora ou ao escolher; item perigoso (Apagar) pede um segundo clique.
 */
export default function MessageContextMenu({ items, x, y, onChoose, onClose }: { items: MessageMenuItem[]; x: number; y: number; onChoose: (action: MessageAction) => void; onClose: () => void }) {
  const { close, state } = useClosing(onClose);
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [armed, setArmed] = useState<MessageAction | null>(null);
  // Item com escolhas ("Lembrar-me disto…"): clicar troca a lista pelas escolhas, com "Voltar" no alto.
  const [openGroup, setOpenGroup] = useState<MessageMenuItem | null>(null);

  useLayoutEffect(() => {
    const height = box.current?.offsetHeight ?? 240;
    const left = x + WIDTH + 8 > window.innerWidth ? Math.max(8, window.innerWidth - WIDTH - 8) : x;
    const top = y + height + 8 > window.innerHeight ? Math.max(8, window.innerHeight - height - 8) : y;
    setPos({ top, left });
  }, [x, y]);

  useEffect(() => {
    box.current?.querySelector<HTMLElement>(ITEMS)?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End", "Tab"].includes(e.key)) return;
      const nodes = Array.from(box.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []);
      if (nodes.length === 0) return;
      e.preventDefault();
      const at = nodes.indexOf(document.activeElement as HTMLElement);
      const next = e.key === "Home" ? 0 : e.key === "End" ? nodes.length - 1 : e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey) ? (at <= 0 ? nodes.length - 1 : at - 1) : at === nodes.length - 1 ? 0 : at + 1;
      nodes[next].focus();
    }
    function onDown(e: PointerEvent) {
      if (box.current && !box.current.contains(e.target as Node)) close();
    }
    const dismiss = () => close();
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("blur", dismiss);
    window.addEventListener("resize", dismiss);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("blur", dismiss);
      window.removeEventListener("resize", dismiss);
    };
  }, [close]);

  // Ao trocar de lista, o foco vai para o primeiro item da nova.
  useEffect(() => {
    box.current?.querySelector<HTMLElement>(ITEMS)?.focus();
  }, [openGroup]);

  function choose(item: MessageMenuItem) {
    if (item.children) {
      setOpenGroup(item);
      return;
    }
    if (item.danger && armed !== item.action) {
      setArmed(item.action);
      return;
    }
    close();
    onChoose(item.action);
  }

  return createPortal(
    <div
      ref={box}
      role="menu"
      aria-label="Ações da mensagem"
      data-state={state}
      style={{ top: pos?.top ?? y, left: pos?.left ?? x, width: WIDTH, visibility: pos ? "visible" : "hidden" }}
      className="ui-pop fixed z-50 origin-top-left rounded-xl bg-surface-700 p-1.5 shadow-lg panel"
    >
      {openGroup && (
        <button type="button" role="menuitem" onClick={() => setOpenGroup(null)} className={`${base} text-gray-400 hover:bg-surface-600 focus-visible:bg-surface-600`}>
          ← Voltar
        </button>
      )}
      {(openGroup?.children ?? items).map((item) => (
        <button
          key={item.action}
          type="button"
          role="menuitem"
          onClick={() => choose(item)}
          className={`${base} ${item.danger ? "text-red-400 hover:bg-red-500/15 focus-visible:bg-red-500/15" : "text-gray-100 hover:bg-surface-600 focus-visible:bg-surface-600"}`}
        >
          {item.danger && armed === item.action ? `${item.label} mesmo?` : item.label}
        </button>
      ))}
    </div>,
    document.body
  );
}
