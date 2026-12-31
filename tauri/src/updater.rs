//! Atualização automática (plugin oficial do Tauri + GitHub Releases).
//!
//! O plugin só é ligado quando `tauri.updater.conf.json` está mesclado na configuração com a chave pública
//! preenchida (é o que o workflow `.github/workflows/tauri.yml` faz). Sem isso o app roda normal, sem atualizador.
//! Confere ao abrir e a cada 4 horas; ao achar versão nova mostra a janela nativa "Baixar e instalar" / "Depois".
//! O Tauri só instala pacote com assinatura válida (chave do `tauri signer`); se o download ou a assinatura falhar,
//! nada é trocado e a versão atual continua intacta (é isso o "rollback": a troca só acontece depois de tudo conferir).

use serde::Serialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_updater::{Update, UpdaterExt};

const CHECK_EVERY: Duration = Duration::from_secs(4 * 60 * 60);
const FIRST_CHECK_AFTER: Duration = Duration::from_secs(20);

#[derive(Default)]
pub struct UpdaterState {
    enabled: Mutex<bool>,
    pending: Mutex<Option<Update>>,
    /// Versão que já perguntamos (para o aviso automático não repetir a cada 4 h).
    asked: Mutex<Option<String>>,
}

fn configured(app: &AppHandle) -> bool {
    app.config()
        .plugins
        .0
        .get("updater")
        .and_then(|value| value.get("pubkey"))
        .and_then(|value| value.as_str())
        .map(|key| !key.is_empty() && !key.contains("COLE_AQUI"))
        .unwrap_or(false)
}

pub fn init(app: &AppHandle) {
    app.manage(UpdaterState::default());
    if !configured(app) {
        return;
    }
    if app.plugin(tauri_plugin_updater::Builder::new().build()).is_err() {
        return;
    }
    if let Some(state) = app.try_state::<UpdaterState>() {
        if let Ok(mut enabled) = state.enabled.lock() {
            *enabled = true;
        }
    }
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(FIRST_CHECK_AFTER).await;
        loop {
            automatic_check(&handle).await;
            tokio::time::sleep(CHECK_EVERY).await;
        }
    });
}

fn is_enabled(state: &UpdaterState) -> bool {
    state.enabled.lock().map(|enabled| *enabled).unwrap_or(false)
}

async fn find_update(app: &AppHandle) -> Result<Option<Update>, String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    updater.check().await.map_err(|e| e.to_string())
}

async fn automatic_check(app: &AppHandle) {
    let Ok(Some(update)) = find_update(app).await else { return };
    let Some(state) = app.try_state::<UpdaterState>() else { return };
    let version = update.version.clone();
    {
        let Ok(mut asked) = state.asked.lock() else { return };
        if asked.as_deref() == Some(version.as_str()) {
            return;
        }
        *asked = Some(version.clone());
    }
    if let Ok(mut pending) = state.pending.lock() {
        *pending = Some(update.clone());
    }

    let dialog_app = app.clone();
    let accepted = tauri::async_runtime::spawn_blocking(move || {
        dialog_app
            .dialog()
            .message(format!("A versão {version} do Sirius-call está disponível. Instalar agora? O app reinicia ao terminar."))
            .title("Nova versão disponível")
            .buttons(MessageDialogButtons::OkCancelCustom("Baixar e instalar".into(), "Depois".into()))
            .blocking_show()
    })
    .await
    .unwrap_or(false);

    if accepted {
        let _ = install(app, update).await;
    }
}

async fn install(app: &AppHandle, update: Update) -> Result<(), String> {
    update.download_and_install(|_chunk, _total| {}, || {}).await.map_err(|e| e.to_string())?;
    app.restart()
}

#[derive(Serialize)]
pub struct UpdateStatus {
    /// "unavailable" (atualizador desligado neste build) | "none" | "available" | "error"
    state: String,
    version: Option<String>,
    error: Option<String>,
}

fn status(state: &str, version: Option<String>, error: Option<String>) -> UpdateStatus {
    UpdateStatus { state: state.into(), version, error }
}

#[tauri::command]
pub async fn check_updates(app: AppHandle, state: State<'_, UpdaterState>) -> Result<UpdateStatus, String> {
    if !is_enabled(&state) {
        return Ok(status("unavailable", None, None));
    }
    match find_update(&app).await {
        Ok(Some(update)) => {
            let version = update.version.clone();
            if let Ok(mut pending) = state.pending.lock() {
                *pending = Some(update);
            }
            Ok(status("available", Some(version), None))
        }
        Ok(None) => Ok(status("none", None, None)),
        Err(error) => Ok(status("error", None, Some(error))),
    }
}

#[tauri::command]
pub async fn install_update(app: AppHandle, state: State<'_, UpdaterState>) -> Result<(), String> {
    let update = state.pending.lock().map_err(|e| e.to_string())?.take();
    match update {
        Some(update) => install(&app, update).await,
        None => Err("Nenhuma atualização encontrada. Procure atualizações primeiro.".into()),
    }
}
