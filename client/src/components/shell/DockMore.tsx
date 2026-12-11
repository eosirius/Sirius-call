import Presence from "../Presence";
import { useEffect, useState, type ReactNode } from "react";
import { MoreIcon } from "../icons";

export interface DockMoreItem {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  /** Número vermelho (ex.: pedidos de amizade). Some quando é 0. */
  badge?: number;
}

/**
 * O botão "Mais" do dock, só no celular (a partir de `sm` o dock tem espaço e mostra tudo): abre um menu pequeno
 * acima da barra com o que não cabe na linha. O ponto vermelho do botão soma os números dos itens.
 */
export default function DockMore({ items }: { items: DockMoreItem[] }) {
  const [open, setOpen] = useState(false);
  const total = items.reduce((sum, item) => sum + (item.badge ?? 0), 0);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="relative sm:hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={total > 0 ? `Mais opções (${total} ${total === 1 ? "nova" : "novas"})` : "Mais opções"}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Mais opções"
        className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full outline-none transition focus-visible:ring-2 focus-visible:ring-white min-[340px]:h-10 min-[340px]:w-10 min-[380px]:h-11 min-[380px]:w-11 ${
          open ? "bg-accent text-surface-900" : "text-gray-300 hover:bg-surface-700 hover:text-white"
        }`}
      >
        <MoreIcon />
        {total > 0 && <span aria-hidden="true" className="absolute right-1 top-1 h-3 w-3 rounded-full bg-red-500 ring-2 ring-surface-800" />}
      </button>

      <Presence show={open}>
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} aria-hidden="true" />
          <div role="menu" className="ui-pop-up absolute bottom-full right-0 z-40 mb-3 w-64 origin-bottom-right rounded-2xl bg-surface-700 p-1.5 panel">
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
                className="flex min-h-[2.75rem] w-full items-center gap-3 rounded-xl px-3 text-left text-sm outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-white"
              >
                <span className="shrink-0 text-gray-300">{item.icon}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
                {(item.badge ?? 0) > 0 && (
                  <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold leading-none text-white">
                    {(item.badge ?? 0) > 99 ? "99+" : item.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        </>
      </Presence>
    </div>
  );
}
