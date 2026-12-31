import { useEffect, useRef } from "react";
import { useAchievements } from "../../hooks/useAchievements";
import { useAuth } from "../../hooks/useAuth";
import { usePresent } from "../../hooks/usePresent";
import Avatar from "../Avatar";
import { HeadphonesIcon } from "../icons";
import AccountTab from "./AccountTab";
import AppTab from "./AppTab";
import AppearanceTab from "./AppearanceTab";
import AudioVideoTab from "./AudioVideoTab";
import CollectionTab from "./CollectionTab";
import NotificationsTab from "./NotificationsTab";
import ProfileTab from "./ProfileTab";
import ScreenShareTab from "./ScreenShareTab";
import SoundsTab from "./SoundsTab";
import { SETTINGS_TABS, scopeOfTab, type SettingsScope, type SettingsTabId } from "./settingsTabs";

const SCOPE_TITLE: Record<SettingsScope, string> = { app: "Configurações", call: "Configurações da chamada" };
const SCOPE_GROUP: Record<SettingsScope, string> = { app: "Configurações do app", call: "Chamada e transmissão" };

interface SettingsDialogProps {
  open: boolean;
  tab: SettingsTabId;
  onTabChange: (tab: SettingsTabId) => void;
  onClose: () => void;
}

/**
 * A janela de Configurações: lista de seções à esquerda, conteúdo à direita (no celular, as seções viram uma faixa no alto).
 * Mostra só as seções do escopo aberto: o geral (Perfil, Temas, Coleção) ou o da chamada (Áudio e vídeo, Compartilhamento de tela).
 */
export default function SettingsDialog({ open, tab, onTabChange, onClose }: SettingsDialogProps) {
  const { state } = useAuth();
  const { unseen: unseenAchievements } = useAchievements();
  const user = state.status === "authenticated" ? state.user : null;
  const tabListRef = useRef<HTMLDivElement>(null);
  // Depois de fechar, continua na tela por um instante para a animação de saída tocar.
  const { present, state: motionState } = usePresent(open);

  // No celular as abas formam uma faixa rolável: a aba aberta nunca pode ficar escondida na ponta (ex.: "Aplicativo").
  useEffect(() => {
    if (!open) return;
    tabListRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [open, tab]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  // Fechada, a janela não existe: nada de listar dispositivos em segundo plano.
  if (!present) return null;

  const scope = scopeOfTab(tab);
  // Senha e e-mail são só de contas: convidado não tem as abas Conta e Notificações.
  const tabs = SETTINGS_TABS.filter((t) => t.scope === scope && ((t.id !== "account" && t.id !== "notifications") || user?.kind === "user"));
  const current = tabs.find((t) => t.id === tab) ?? tabs[0];

  return (
    <div
      data-state={motionState}
      className="ui-backdrop fixed inset-0 z-50 flex items-stretch justify-center bg-surface-900/75 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        data-state={motionState}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onClick={(e) => e.stopPropagation()}
        className="ui-dialog flex w-full max-w-5xl flex-col overflow-hidden panel bg-surface-700 sm:h-[min(85vh,50rem)] sm:rounded-2xl md:flex-row"
      >
        <h2 id="settings-title" className="sr-only">
          {SCOPE_TITLE[scope]}
        </h2>

        {/* seções: coluna à esquerda no computador, faixa rolável no alto no celular */}
        <aside className="flex shrink-0 flex-col bg-surface-800 md:w-64 md:border-r md:border-surface-600">
          {/* quem está configurando (só no computador) */}
          <div className="hidden items-center gap-3 px-4 pb-3 pt-5 md:flex">
            {scope === "app" && user ? (
              <>
                <Avatar avatar={user.avatar} name={user.displayName} frame={user.frame} className="h-12 w-12 text-sm" />
                <div className="min-w-0">
                  <p className="truncate font-semibold leading-tight">{user.displayName}</p>
                  <button
                    type="button"
                    onClick={() => onTabChange("profile")}
                    className="text-xs text-gray-400 outline-none transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    Editar perfil ✎
                  </button>
                </div>
              </>
            ) : (
              <>
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-600 text-accent-hover">
                  <HeadphonesIcon className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-semibold leading-tight">Sua chamada</p>
                  <p className="text-xs text-gray-400">Vale para todas as salas</p>
                </div>
              </>
            )}
          </div>

          <p className="hidden px-5 pb-1 pt-3 text-xs font-semibold text-gray-400 md:block">{SCOPE_GROUP[scope]}</p>

          {/* Faixa e abas nunca encolhem (shrink-0): numa aba comprida (Perfil), o flexbox as espremia até sumirem. */}
          <div
            ref={tabListRef}
            role="tablist"
            aria-label={SCOPE_GROUP[scope]}
            aria-orientation="vertical"
            className="flex shrink-0 gap-1 overflow-x-auto border-b border-surface-600 px-3 py-2 md:flex-col md:overflow-x-visible md:border-b-0 md:px-3 md:pb-3 md:pt-0"
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => onTabChange(t.id)}
                className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-accent md:whitespace-normal ${
                  tab === t.id ? "bg-surface-600 font-semibold text-ink" : "text-gray-300 hover:bg-surface-700 hover:text-ink"
                }`}
              >
                {t.label}
                {t.id === "collection" && unseenAchievements.length > 0 && (
                  <span className="ml-2 rounded-full bg-accent px-1.5 py-px align-middle text-[10px] font-bold leading-none text-surface-900">
                    Novo<span className="sr-only">: {unseenAchievements.length} conquista(s) nova(s)</span>
                  </span>
                )}
              </button>
            ))}
          </div>
        </aside>

        {/* conteúdo da seção */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="flex shrink-0 items-center justify-between border-b border-surface-600 px-4 py-3 md:px-8">
            <h3 className="text-lg font-semibold">{current.label}</h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar configurações"
              title="Fechar (Esc)"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-surface-600 text-2xl leading-none text-gray-400 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
              autoFocus
            >
              ×
            </button>
          </header>

          <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-8 md:py-6">
            <div className="mx-auto max-w-2xl">
              {current.id === "profile" ? (
                <ProfileTab />
              ) : current.id === "account" ? (
                <AccountTab />
              ) : current.id === "notifications" ? (
                <NotificationsTab />
              ) : current.id === "appearance" ? (
                <AppearanceTab />
              ) : current.id === "collection" ? (
                <CollectionTab />
              ) : current.id === "sounds" ? (
                <SoundsTab />
              ) : current.id === "app" ? (
                <AppTab />
              ) : current.id === "audio-video" ? (
                <AudioVideoTab />
              ) : (
                <ScreenShareTab />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
