import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { getDesktopBridge, type ScreenSelection, type ScreenSourceInfo } from "../lib/desktop";
import Modal from "./Modal";

interface ScreenSourcePickerProps {
  onPick: (selection: ScreenSelection) => void;
  onClose: () => void;
}

type Tab = "screen" | "window";

const TAB_LABELS: Record<Tab, string> = { screen: "Telas", window: "Janelas" };

/**
 * Seletor de tela/janela do app desktop (no navegador quem faz isso é o próprio Chrome).
 * Também decide se o áudio do sistema entra na transmissão.
 */
export default function ScreenSourcePicker({ onPick, onClose }: ScreenSourcePickerProps) {
  const [sources, setSources] = useState<ScreenSourceInfo[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [systemAudio, setSystemAudio] = useState(false);
  const [withAudio, setWithAudio] = useState(true);
  const [tab, setTab] = useState<Tab>("screen");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Pergunta ao app se o sistema consegue capturar áudio
  useEffect(() => {
    let cancelled = false;
    void getDesktopBridge()
      ?.getInfo()
      .then((info) => {
        if (!cancelled) setSystemAudio(info?.systemAudio === true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Lista telas e janelas (de novo quando a pessoa toca em "Atualizar")
  useEffect(() => {
    let cancelled = false;
    const bridge = getDesktopBridge();
    if (!bridge) {
      setFailed(true);
      return;
    }
    bridge
      .listScreenSources()
      .then((list) => {
        if (cancelled) return;
        setSources(list);
        setFailed(false);
        // Se só há telas (ou janelas), abre direto na aba que tem algo
        if (!list.some((s) => s.kind === "screen") && list.some((s) => s.kind === "window")) setTab("window");
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const refresh = useCallback(() => {
    setSources(null);
    setSelectedId(null);
    setReloadKey((k) => k + 1);
  }, []);

  const visible = (sources ?? []).filter((s) => s.kind === tab);
  const audio = systemAudio && withAudio;

  function pick(id: string) {
    onPick({ id, audio });
  }

  // Portal: a janela fica fora da barra de controles, que tem seu próprio visual e overflow.
  return createPortal(
    <Modal title="Compartilhar tela" size="lg" onClose={onClose}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex gap-1 rounded-lg bg-surface-800 p-1" role="tablist" aria-label="Tipo de fonte">
          {(Object.keys(TAB_LABELS) as Tab[]).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => {
                setTab(id);
                setSelectedId(null);
              }}
              className={`rounded-md px-3 py-1 text-sm transition ${
                tab === id ? "bg-surface-600 text-white" : "text-gray-400 hover:text-white"
              }`}
            >
              {TAB_LABELS[id]}
            </button>
          ))}
        </div>
        <button type="button" onClick={refresh} className="text-sm text-accent transition hover:text-accent-hover">
          Atualizar
        </button>
      </div>

      <div className="min-h-[12rem]">
        {failed ? (
          <p className="py-10 text-center text-sm text-red-300">
            Não foi possível listar as telas. Confira a permissão de gravação de tela do sistema.
          </p>
        ) : sources === null ? (
          <p className="py-10 text-center text-sm text-gray-400">Procurando telas e janelas…</p>
        ) : visible.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-400">
            {tab === "screen" ? "Nenhuma tela encontrada." : "Nenhuma janela aberta para compartilhar."}
          </p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {visible.map((source) => (
              <li key={source.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(source.id)}
                  onDoubleClick={() => pick(source.id)}
                  aria-pressed={selectedId === source.id}
                  className={`block w-full overflow-hidden rounded-xl border bg-surface-800 text-left transition hover:border-accent/60 ${
                    selectedId === source.id ? "border-accent ring-2 ring-accent/40" : "border-surface-600"
                  }`}
                >
                  <div className="flex aspect-video items-center justify-center bg-surface-900">
                    {source.thumbnail ? (
                      <img src={source.thumbnail} alt="" className="h-full w-full object-contain" draggable={false} />
                    ) : (
                      <span className="text-xs text-gray-500">Sem prévia</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 px-2 py-1.5">
                    {source.appIcon && <img src={source.appIcon} alt="" className="h-4 w-4 shrink-0" draggable={false} />}
                    <span className="truncate text-xs text-gray-200" title={source.name}>
                      {source.name}
                    </span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-4 border-t border-surface-600 pt-3">
        <label className={`flex items-start gap-2 text-sm ${systemAudio ? "cursor-pointer" : "opacity-60"}`}>
          <input
            type="checkbox"
            className="mt-0.5 accent-accent"
            checked={audio}
            disabled={!systemAudio}
            onChange={(e) => setWithAudio(e.target.checked)}
          />
          <span>
            Compartilhar o áudio do sistema
            <span className="mt-0.5 block text-xs text-gray-400">
              {systemAudio
                ? "Envia tudo o que toca no computador. Use fones de ouvido, senão a voz dos amigos volta na transmissão."
                : "Indisponível neste sistema (precisa de Windows ou macOS 14.2 ou mais novo)."}
            </span>
          </span>
        </label>

        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm text-gray-300 transition hover:text-white"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={selectedId === null}
            onClick={() => selectedId && pick(selectedId)}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-surface-900 transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            Compartilhar
          </button>
        </div>
      </div>
    </Modal>,
    document.body
  );
}
