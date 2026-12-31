//! Ícone na bandeja do sistema: Abrir, Nova chamada, Status (Online/Invisível), Trocar servidor e Sair.
//!
//! Fechar a janela só a esconde (o app segue na bandeja, para os avisos continuarem chegando). "Sair" encerra de verdade.

use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Wry};

/// Os dois itens marcáveis do submenu de status, para o app web poder acertar a marca.
pub struct TrayState {
    online: CheckMenuItem<Wry>,
    invisible: CheckMenuItem<Wry>,
}

pub fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn mark_presence(app: &AppHandle, presence: &str) {
    if let Some(state) = app.try_state::<TrayState>() {
        let _ = state.online.set_checked(presence != "invisible");
        let _ = state.invisible.set_checked(presence == "invisible");
    }
}

/// O app web (que é quem fala com o servidor) avisa o status atual para a marca do menu ficar certa.
#[tauri::command]
pub fn set_tray_presence(app: AppHandle, presence: String) {
    mark_presence(&app, &presence);
}

pub fn build(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Abrir o Sirius-call", true, None::<&str>)?;
    let new_call = MenuItem::with_id(app, "new_call", "Nova chamada…", true, None::<&str>)?;
    let online = CheckMenuItem::with_id(app, "presence_online", "Online", true, true, None::<&str>)?;
    let invisible = CheckMenuItem::with_id(app, "presence_invisible", "Invisível", true, false, None::<&str>)?;
    let status = Submenu::with_items(app, "Status", true, &[&online, &invisible])?;
    let change_server = MenuItem::with_id(app, "change_server", "Trocar servidor…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &new_call, &status, &separator, &change_server, &quit])?;

    app.manage(TrayState { online, invisible });

    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("Sirius-call")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main(app),
            "new_call" => {
                show_main(app);
                let _ = app.emit_to("main", "sirius-new-call", ());
            }
            "presence_online" | "presence_invisible" => {
                let presence = if event.id().as_ref() == "presence_invisible" { "invisible" } else { "online" };
                mark_presence(app, presence);
                // Quem troca o status no servidor é a página (ela tem a sessão); aqui só avisamos.
                let _ = app.emit_to("main", "sirius-tray-presence", presence);
            }
            "change_server" => {
                show_main(app);
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.navigate(crate::config::connect_page_url());
                }
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}
