//! Sirius-call desktop (Tauri 2). A janela abre o site do servidor (como o app Electron); este código só traz
//! o que precisa de sistema operacional. Veja o `CLAUDE.md` (seção do app desktop) para o mapa.

mod config;
mod notifications;
mod permissions;
mod protocol;
mod screen_share;
mod tray;
mod updater;

use serde::Serialize;
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;

/// Argumento que o "iniciar com o sistema" passa: abre direto na bandeja, sem mostrar a janela.
const HIDDEN_FLAG: &str = "--hidden";

#[derive(Serialize)]
struct DesktopInfo {
    runtime: &'static str,
    platform: &'static str,
    version: String,
    #[serde(rename = "systemAudio")]
    system_audio: bool,
}

/// Quem sou eu: a página usa para saber que está no app Tauri e o que ele sabe fazer.
#[tauri::command]
fn get_desktop_bridge(app: AppHandle) -> DesktopInfo {
    DesktopInfo {
        runtime: "tauri",
        platform: std::env::consts::OS,
        version: app.package_info().version.to_string(),
        system_audio: screen_share::supported(),
    }
}

/// "minimized" | "maximized" | "unmaximized" | "fullscreen" | "windowed" | "hidden" | "shown"
#[tauri::command]
fn set_window_state(app: AppHandle, state: String) -> Result<(), String> {
    let window = app.get_webview_window("main").ok_or("Janela não encontrada.")?;
    let result = match state.as_str() {
        "minimized" => window.minimize(),
        "maximized" => window.maximize(),
        "unmaximized" => window.unmaximize(),
        "fullscreen" => window.set_fullscreen(true),
        "windowed" => window.set_fullscreen(false),
        "hidden" => window.hide(),
        "shown" => window.show(),
        _ => return Err("Estado de janela desconhecido.".into()),
    };
    result.map_err(|e| e.to_string())
}

fn create_main_window(app: &AppHandle, start_hidden: bool) -> tauri::Result<()> {
    let target = match config::start_url(app) {
        Some(url) => WebviewUrl::External(url),
        None => WebviewUrl::App("index.html".into()),
    };
    let nav_app = app.clone();
    let mut builder = WebviewWindowBuilder::new(app, "main", target)
        .title("Sirius-call")
        .inner_size(1200.0, 800.0)
        .min_inner_size(900.0, 600.0)
        .center()
        .visible(false) // evita o flash branco: aparece quando a primeira tela termina de carregar
        .on_navigation(move |url| config::allow_navigation(&nav_app, url))
        .on_page_load(move |window, payload| {
            if payload.event() == PageLoadEvent::Finished && !start_hidden {
                let _ = window.show();
            }
        });

    // Mesmos ajustes do app Electron: numa chamada, a janela minimizada ou coberta por um jogo não pode ter
    // timers, renderização e áudio "freados" pelo navegador embutido.
    #[cfg(windows)]
    {
        builder = builder.additional_browser_args(
            "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion \
             --disable-renderer-backgrounding --disable-background-timer-throttling --disable-backgrounding-occluded-windows",
        );
    }
    let _ = &mut builder;
    builder.build()?;
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        // O plugin de instância única precisa ser o primeiro. Com a feature "deep-link" ele repassa o link
        // `sirius-call://` da segunda instância para a primeira (veja protocol.rs).
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| tray::show_main(app)))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![HIDDEN_FLAG])))
        .manage(notifications::NotifyState::default())
        .manage(screen_share::LoopbackState::default())
        .invoke_handler(tauri::generate_handler![
            config::get_connect_info,
            config::connect_server,
            get_desktop_bridge,
            set_window_state,
            notifications::show_notification,
            tray::set_tray_presence,
            protocol::register_protocol,
            protocol::take_pending_deep_link,
            permissions::request_permissions,
            permissions::get_autostart,
            permissions::set_autostart,
            updater::check_updates,
            updater::install_update,
            screen_share::start_screen_share_loopback,
            screen_share::stop_screen_share_loopback,
        ])
        .on_window_event(|window, event| match event {
            // Fechar a janela só a esconde: o app continua na bandeja (é o que mantém os avisos vivos). "Sair" fica no menu da bandeja.
            WindowEvent::CloseRequested { api, .. } if window.label() == "main" => {
                api.prevent_close();
                let _ = window.hide();
            }
            WindowEvent::Focused(true) if window.label() == "main" => {
                notifications::on_window_focused(window.app_handle());
            }
            _ => {}
        })
        .setup(|app| {
            let handle = app.handle().clone();
            let start_hidden = std::env::args().any(|arg| arg == HIDDEN_FLAG);
            updater::init(&handle);
            protocol::init(&handle)?;
            tray::build(&handle)?;
            create_main_window(&handle, start_hidden)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Sirius-call");
}
