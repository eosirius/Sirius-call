import { saveSendMode, useSendMode, type SendMode } from "../../lib/chat/sendKey";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

const OPTIONS: { id: SendMode; name: string; description: string }[] = [
  { id: "enter", name: "Enter envia", description: "Shift+Enter quebra a linha. É o padrão." },
  { id: "ctrl", name: `${isMac ? "Cmd" : "Ctrl"}+Enter envia`, description: "O Enter só quebra a linha: bom no celular e para textos compridos." },
];

/** Configurações → Temas: qual tecla envia a mensagem do chat. Vale só neste navegador (ou app). */
export default function SendKeySection() {
  const mode = useSendMode();
  return (
    <section aria-labelledby="send-key-title" className="space-y-2 pt-5">
      <div>
        <h3 id="send-key-title" className="text-xs font-semibold uppercase text-gray-400">
          Enviar mensagem
        </h3>
        <p className="mt-1 text-sm text-gray-300">Escolha a tecla que envia. Vale só neste navegador (ou app).</p>
      </div>
      <div role="radiogroup" aria-labelledby="send-key-title" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {OPTIONS.map((o) => {
          const active = o.id === mode;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => saveSendMode(o.id)}
              className={`rounded-xl border-2 bg-surface-800 p-2 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${active ? "border-accent" : "border-transparent hover:border-surface-600"}`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                {o.name}
                {active && <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[11px] font-semibold text-accent">Selecionado</span>}
              </span>
              <span className="block text-xs text-gray-400">{o.description}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
