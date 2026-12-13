/** Abas da janela de Configurações. */
export type SettingsTabId = "profile" | "account" | "notifications" | "appearance" | "collection" | "sounds" | "app" | "audio-video" | "screen";

/**
 * A janela de Configurações tem dois escopos, cada um com as suas abas:
 * - "app": o geral (engrenagem da barra lateral): Perfil, Conta, Notificações, Temas (id "appearance"), Coleção, Sons e Aplicativo;
 * - "call": só chamada e transmissão (engrenagem do dock da chamada): Áudio e vídeo e Compartilhamento de tela.
 */
export type SettingsScope = "app" | "call";

export const SETTINGS_TABS: { id: SettingsTabId; label: string; scope: SettingsScope }[] = [
  { id: "profile", label: "Perfil", scope: "app" },
  { id: "account", label: "Conta", scope: "app" },
  { id: "notifications", label: "Notificações", scope: "app" },
  { id: "appearance", label: "Temas", scope: "app" },
  { id: "collection", label: "Coleção", scope: "app" },
  { id: "sounds", label: "Sons", scope: "app" },
  { id: "app", label: "Aplicativo", scope: "app" },
  { id: "audio-video", label: "Áudio e vídeo", scope: "call" },
  { id: "screen", label: "Compartilhamento de tela", scope: "call" },
];

/** O escopo a que uma aba pertence. */
export function scopeOfTab(tab: SettingsTabId): SettingsScope {
  return SETTINGS_TABS.find((t) => t.id === tab)?.scope ?? "app";
}
