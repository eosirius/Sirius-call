//! Avisos nativos do sistema (Toast do Windows, Central de Notificações do macOS, libnotify no Linux).
//!
//! Importante: o aviso só existe enquanto o processo do app está de pé. Por isso fechar a janela só a esconde
//! (o app continua na bandeja, veja `lib.rs`), e é assim que o aviso funciona "com o app fechado".
//! O plugin de notificação do Tauri não entrega o clique do aviso no desktop; para abrir o canal certo, guardamos
//! o último aviso e, se a janela receber o foco logo depois, avisamos a página (`sirius-open-channel`).

use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_notification::NotificationExt;

/// Depois deste tempo, um foco na janela já não é considerado "clique no aviso".
const CLICK_WINDOW: Duration = Duration::from_secs(20);
const TITLE_MAX: usize = 100;
const BODY_MAX: usize = 300;

#[derive(Default)]
pub struct NotifyState {
    last: Mutex<Option<(String, Instant)>>,
}

fn clip(text: &str, max: usize) -> String {
    text.chars().take(max).collect()
}

fn valid_channel_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 80 && id.chars().all(|c| c.is_ascii_alphanumeric() || "_.:-".contains(c))
}

#[tauri::command]
pub fn show_notification(
    app: AppHandle,
    state: State<NotifyState>,
    title: String,
    body: String,
    channel_id: Option<String>,
) -> Result<(), String> {
    app.notification()
        .builder()
        .title(clip(&title, TITLE_MAX))
        .body(clip(&body, BODY_MAX))
        .show()
        .map_err(|e| e.to_string())?;
    if let Some(id) = channel_id.filter(|id| valid_channel_id(id)) {
        if let Ok(mut last) = state.last.lock() {
            *last = Some((id, Instant::now()));
        }
    }
    Ok(())
}

/// Chamado quando a janela ganha o foco: se foi logo depois de um aviso, a página abre aquele canal.
pub fn on_window_focused(app: &AppHandle) {
    let Some(state) = app.try_state::<NotifyState>() else { return };
    let taken = match state.last.lock() {
        Ok(mut last) => last.take(),
        Err(_) => None,
    };
    if let Some((channel_id, at)) = taken {
        if at.elapsed() <= CLICK_WINDOW {
            let _ = app.emit_to("main", "sirius-open-channel", channel_id);
        }
    }
}

/// "granted" | "denied" | "prompt". No desktop o sistema não pergunta: o aviso é liberado (e o usuário o
/// silencia nas configurações do sistema).
pub fn permission_label(app: &AppHandle) -> String {
    match app.notification().permission_state() {
        Ok(tauri_plugin_notification::PermissionState::Granted) => "granted".into(),
        Ok(tauri_plugin_notification::PermissionState::Denied) => "denied".into(),
        _ => "prompt".into(),
    }
}
