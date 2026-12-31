//! Permissões nativas e "iniciar com o sistema".
//!
//! Microfone, câmera e tela NÃO são pedidos por aqui: quem pede é o próprio navegador embutido, no momento do uso
//! (WebView2 no Windows, WKWebView no macOS, WebKitGTK no Linux), e a decisão fica guardada por ele.
//! No macOS o sistema também exige as descrições de uso (`Info.plist`) e os direitos (`entitlements.plist`),
//! que estão nesta pasta. Aqui o comando só informa o estado e de quem é a decisão.

use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_autostart::ManagerExt;

#[derive(Serialize)]
pub struct PermissionStatus {
    permission: String,
    /// "granted" | "denied" | "prompt" | "webview" (o navegador embutido pergunta quando for usar) | "unknown"
    state: String,
}

#[tauri::command]
pub fn request_permissions(app: AppHandle, permissions: Vec<String>) -> Vec<PermissionStatus> {
    permissions
        .into_iter()
        .take(8)
        .map(|permission| {
            let state = match permission.as_str() {
                "mic" | "camera" | "screen" => "webview".to_string(),
                "notifications" => crate::notifications::permission_label(&app),
                _ => "unknown".to_string(),
            };
            PermissionStatus { permission, state }
        })
        .collect()
}

#[tauri::command]
pub fn get_autostart(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let manager = app.autolaunch();
    let result = if enabled { manager.enable() } else { manager.disable() };
    result.map_err(|e| e.to_string())?;
    Ok(manager.is_enabled().unwrap_or(enabled))
}
