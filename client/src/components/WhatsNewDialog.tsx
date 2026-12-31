import { LATEST_WHATS_NEW } from "../lib/whatsNew/entries";
import Modal from "./Modal";
import { PrimaryButton } from "./account/controls";

/** A janela "Novidades": o que mudou, por assunto. Abre sozinha uma vez por novidade e também em Configurações → Aplicativo. */
export default function WhatsNewDialog({ onClose }: { onClose: () => void }) {
  const entry = LATEST_WHATS_NEW;
  return (
    <Modal title={entry.title} size="md" onClose={onClose}>
      <div className="max-h-[70vh] space-y-4 overflow-y-auto p-4">
        {entry.groups.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-accent">{group.title}</h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-gray-200">
              {group.items.map((item) => (
                <li key={item} className="break-words">
                  {item}
                </li>
              ))}
            </ul>
          </section>
        ))}
        <div className="flex justify-end">
          <PrimaryButton onClick={onClose}>Entendi</PrimaryButton>
        </div>
      </div>
    </Modal>
  );
}
