// Gera as permissões dos comandos do app (`allow-<comando>`), que as capabilities em `capabilities/` usam
// para dizer QUEM pode chamar cada um: a tela local de "conectar" ou o site do servidor.
fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
            // Só a tela local de "conectar".
            "get_connect_info",
            "connect_server",
            // Só o site do servidor.
            "get_desktop_bridge",
            "show_notification",
            "set_tray_presence",
            "set_window_state",
            "register_protocol",
            "request_permissions",
            "take_pending_deep_link",
            "get_autostart",
            "set_autostart",
            "check_updates",
            "install_update",
            "start_screen_share_loopback",
            "stop_screen_share_loopback",
        ])),
    )
    .expect("falha ao gerar as permissões do Tauri");
}
