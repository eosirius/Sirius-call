import { useEffect } from "react";
import AppearanceTab from "./AppearanceTab";
import AudioVideoTab from "./AudioVideoTab";
import CollectionTab from "./CollectionTab";
import ProfileTab from "./ProfileTab";
import ScreenShareTab from "./ScreenShareTab";
import type { SettingsTabId } from "./settingsTabs";

const TABS: { id: SettingsTabId; label: string }[] = [
  { id: "profile", label: "Perfil" },
  { id: "appearance", label: "Aparência" },
  { id: "collection", label: "Coleção" },
  { id: "audio-video", label: "Áudio e vídeo" },
  { id: "screen", label: "Compartilhamento de tela" },
];

interface SettingsDialogProps {
  open: boolean;
  tab: SettingsTabId;
  onTabChange: (tab: SettingsTabId) => void;
  onClose: () => void;
}

export default function SettingsDialog({ open, tab, onTabChange, onClose }: SettingsDialogProps) {
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  // Fechada, a janela não existe: nada de listar dispositivos em segundo plano.
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-surface-900/75 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-xl flex-col overflow-hidden panel bg-surface-700 sm:max-h-[85vh] sm:rounded-2xl"
      >
        <header className="flex shrink-0 items-center justify-between border-b border-surface-600 px-4 py-3">
          <h2 id="settings-title" className="text-lg font-semibold">
            Configurações
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="rounded px-2 text-2xl leading-none text-gray-400 transition hover:text-white"
            autoFocus
          >
            ×
          </button>
        </header>

        {/* Cabeçalho e abas nunca encolhem (shrink-0): numa aba comprida (Perfil), o flexbox as espremia até sumirem. */}
        <div role="tablist" aria-label="Seções" className="flex shrink-0 gap-1 overflow-x-auto border-b border-surface-600 px-3 pt-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => onTabChange(t.id)}
              className={`shrink-0 whitespace-nowrap rounded-t px-3 py-2 text-sm transition ${
                tab === t.id ? "bg-surface-600 font-semibold" : "text-gray-400 hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto p-4">
          {tab === "profile" ? (
            <ProfileTab />
          ) : tab === "appearance" ? (
            <AppearanceTab />
          ) : tab === "collection" ? (
            <CollectionTab />
          ) : tab === "audio-video" ? (
            <AudioVideoTab />
          ) : (
            <ScreenShareTab />
          )}
        </div>
      </div>
    </div>
  );
}
