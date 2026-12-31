import Modal from "../Modal";

interface Shortcut {
  keys: string[];
  /** "ou" entre teclas alternativas (ex.: Ctrl ou Cmd). */
  what: string;
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const MOD = isMac ? "Cmd" : "Ctrl";

/** Só o que existe de verdade no app (se criar um atalho novo, acrescente aqui). */
const SECTIONS: { title: string; items: Shortcut[] }[] = [
  {
    title: "Em qualquer tela",
    items: [
      { keys: [MOD, "K"], what: "Abrir ou fechar a busca e os comandos" },
      { keys: [MOD, "Shift", "F"], what: "Buscar só no canal que está aberto" },
      { keys: ["Shift", "?"], what: "Mostrar esta lista de atalhos" },
      { keys: ["Alt", "↑", "↓"], what: "Ir para o canal anterior ou o próximo (no Mac, fora dos campos de texto)" },
      { keys: ["Alt", "Shift", "↑", "↓"], what: "Ir para o canal anterior ou o próximo que tenha mensagens não lidas" },
      { keys: ["Esc"], what: "Fechar a janela, o menu ou o painel aberto" },
      { keys: ["Shift", "Esc"], what: "Marcar todas as mensagens como lidas" },
      { keys: ["Tab"], what: "Passar para o próximo botão ou campo" },
    ],
  },
  {
    title: "Na chamada",
    items: [
      { keys: [MOD, "Shift", "M"], what: "Mutar ou desmutar o microfone" },
      { keys: [MOD, "Shift", "D"], what: "Ensurdecer ou voltar a ouvir" },
      { keys: [MOD, "Shift", "V"], what: "Ligar ou desligar a câmera" },
      { keys: ["V"], what: "Falar (só no modo Apertar para falar; a tecla muda em Áudio e vídeo)" },
    ],
  },
  {
    title: "Na busca (Ctrl+K)",
    items: [
      { keys: ["↑", "↓"], what: "Escolher um resultado" },
      { keys: ["Enter"], what: "Abrir o resultado escolhido" },
      { keys: ["de:", "em:", "depois:", "antes:", "tem:"], what: "Filtros: de:nome em:canal depois:2026-12-01 tem:link (ou codigo, fixada)" },
    ],
  },
  {
    title: "No chat",
    items: [
      { keys: ["Enter"], what: "Enviar a mensagem" },
      { keys: ["Shift", "Enter"], what: "Quebrar a linha sem enviar" },
      { keys: [MOD, "B"], what: "Negrito na seleção (ou abre o par ** ** no cursor)" },
      { keys: [MOD, "I"], what: "Itálico na seleção" },
      { keys: [MOD, "Shift", "X"], what: "Riscado na seleção" },
      { keys: ["@"], what: "Mencionar alguém, um cargo ou todos" },
      { keys: ["↑", "↓", "Enter"], what: "Escolher na lista de menções (Tab também escolhe)" },
      { keys: ["↑"], what: "Com o campo vazio, editar a sua última mensagem" },
      { keys: ["Esc"], what: "Cancelar a resposta ou a edição em andamento" },
    ],
  },
];

/** A janela de atalhos de teclado. Abre com Shift+? ou pela busca (Ctrl+K → "Atalhos de teclado"). */
export default function ShortcutsHelp({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Atalhos de teclado" size="md" onClose={onClose}>
      <div className="space-y-5">
        {SECTIONS.map((section) => (
          <section key={section.title} aria-label={section.title}>
            <h3 className="mb-2 text-xs font-semibold uppercase text-gray-400">{section.title}</h3>
            <ul className="space-y-1.5">
              {section.items.map((item) => (
                <li key={`${item.keys.join("+")}:${item.what}`} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 text-gray-200">{item.what}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {item.keys.map((k, i) => (
                      <kbd key={`${k}-${i}`} className="rounded bg-surface-900 px-1.5 py-0.5 text-xs font-semibold text-ink ring-1 ring-surface-600">
                        {k}
                      </kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}
