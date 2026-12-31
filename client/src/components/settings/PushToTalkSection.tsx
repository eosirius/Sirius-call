import { useEffect, useState } from "react";
import { usePttSettings } from "../../hooks/usePushToTalk";
import { isAllowedKey, keyLabel, RELEASE_OPTIONS, savePtt } from "../../lib/voice/ptt";

/** Modo do microfone: voz livre ou apertar para falar (tecla e atraso ao soltar). */
export default function PushToTalkSection() {
  const ptt = usePttSettings();
  const [recording, setRecording] = useState(false);
  const [rejected, setRejected] = useState<string | null>(null);

  // Gravando: a próxima tecla vira a tecla de falar (Esc cancela).
  useEffect(() => {
    if (!recording) return;
    function onKey(e: KeyboardEvent) {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "Escape") {
        setRecording(false);
        return;
      }
      if (!isAllowedKey(e.code)) {
        setRejected("Essa tecla não pode ser usada (Tab, Enter, Esc e a tecla do sistema ficam de fora). Escolha outra.");
        return;
      }
      setRejected(null);
      savePtt({ ...ptt, code: e.code });
      setRecording(false);
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording, ptt]);

  return (
    <section aria-labelledby="ptt-title" className="mt-4">
      <h3 id="ptt-title" className="text-sm font-semibold text-ink">
        Modo do microfone
      </h3>
      <div role="radiogroup" aria-labelledby="ptt-title" className="mt-2 space-y-1.5">
        {[
          { value: false, label: "Voz livre", hint: "O microfone fica aberto e o botão do dock liga e desliga." },
          { value: true, label: "Apertar para falar", hint: "O microfone só abre enquanto você segura a tecla. Precisa de teclado e vale com o app em primeiro plano." },
        ].map((option) => (
          <label key={option.label} className="flex cursor-pointer items-start gap-3 rounded border border-surface-600 px-2 py-2 hover:bg-surface-600">
            <input type="radio" name="mic-mode" className="mt-1" checked={ptt.enabled === option.value} onChange={() => savePtt({ ...ptt, enabled: option.value })} />
            <span>
              {option.label}
              <span className="block text-xs text-gray-400">{option.hint}</span>
            </span>
          </label>
        ))}
      </div>

      {ptt.enabled && (
        <div className="mt-3 space-y-3 rounded border border-surface-600 px-3 py-3 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-gray-300">Tecla para falar</span>
            <button
              type="button"
              onClick={() => {
                setRejected(null);
                setRecording((r) => !r);
              }}
              aria-pressed={recording}
              className="rounded-lg bg-surface-600 px-3 py-1.5 font-mono text-xs text-ink outline-none transition hover:bg-surface-500 focus-visible:ring-2 focus-visible:ring-accent"
            >
              {recording ? "Aperte uma tecla… (Esc cancela)" : keyLabel(ptt.code)}
            </button>
          </div>
          {rejected && (
            <p role="alert" className="text-xs text-red-400">
              {rejected}
            </p>
          )}
          <label className="flex flex-wrap items-center gap-3 text-gray-300">
            Continuar falando depois de soltar
            <select
              value={ptt.releaseMs}
              onChange={(e) => savePtt({ ...ptt, releaseMs: Number(e.target.value) })}
              className="rounded-lg bg-surface-600 px-2 py-1 text-xs text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {RELEASE_OPTIONS.map((ms) => (
                <option key={ms} value={ms}>
                  {ms === 0 ? "Na hora" : `${ms} ms`}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs text-gray-400">A tecla não vale enquanto você escreve num campo de texto e fecha o microfone se a janela perder o foco. O cargo e o palco continuam mandando em quem pode falar.</p>
        </div>
      )}
    </section>
  );
}
