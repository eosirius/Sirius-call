//! Qual servidor o app abre, e para onde a janela pode navegar.
//!
//! Como no app Electron, o Tauri não carrega uma cópia do client: ele abre o site do servidor. Assim a tela
//! sempre é a versão que está no ar (sem lançar instalador novo a cada mudança) e as chamadas à API continuam
//! na mesma origem. Só o que precisa de sistema operacional (bandeja, aviso nativo, atalho `sirius-call://`)
//! vive aqui.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};
use url::Url;

/// Servidor padrão. Precisa ser o mesmo endereço de `capabilities/remote.json`, senão a página não recebe os
/// comandos nativos (aviso, bandeja...). Para outro servidor, defina `SIRIUS_DEFAULT_URL` ao compilar
/// E troque a URL da capability.
const FALLBACK_SERVER: &str = "https://sirius-call.onrender.com";

/// Em `tauri dev` o app abre o site do Vite (`npm run dev` na raiz do projeto).
const DEV_SERVER: &str = "http://localhost:5173";

#[derive(Serialize, Deserialize, Default)]
struct StoredConfig {
    #[serde(rename = "serverUrl", skip_serializing_if = "Option::is_none")]
    server_url: Option<String>,
}

fn config_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|dir| dir.join("config.json"))
}

fn read_stored(app: &AppHandle) -> StoredConfig {
    config_file(app)
        .and_then(|path| fs::read_to_string(path).ok())
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn is_local_host(host: &str) -> bool {
    host == "localhost" || host == "127.0.0.1" || host == "[::1]" || host == "::1"
}

/// Transforma o que a pessoa digitou na origem do servidor. Só https (ou http em localhost, porque o navegador
/// embutido só libera microfone e câmera em https ou localhost). Caminho, busca e `#` são descartados.
pub fn normalize_server_url(input: &str) -> Option<Url> {
    let mut raw = input.trim().to_string();
    if raw.is_empty() {
        return None;
    }
    if !raw.contains("://") {
        let lower = raw.to_lowercase();
        let local = ["localhost", "127.0.0.1", "[::1]"].iter().any(|h| lower.starts_with(h));
        raw = format!("{}{}", if local { "http://" } else { "https://" }, raw);
    }
    let url = Url::parse(&raw).ok()?;
    let host = url.host_str()?.to_string();
    let ok = url.scheme() == "https" || (url.scheme() == "http" && is_local_host(&host));
    if !ok {
        return None;
    }
    Url::parse(&url.origin().ascii_serialization()).ok()
}

/// O endereço que a janela abre ao iniciar, ou `None` para mostrar a tela local de conectar.
pub fn start_url(app: &AppHandle) -> Option<Url> {
    if cfg!(dev) {
        return Url::parse(DEV_SERVER).ok();
    }
    if let Ok(from_env) = std::env::var("SIRIUS_URL") {
        if let Some(url) = normalize_server_url(&from_env) {
            return Some(url);
        }
    }
    if let Some(saved) = read_stored(app).server_url.as_deref().and_then(normalize_server_url) {
        return Some(saved);
    }
    normalize_server_url(option_env!("SIRIUS_DEFAULT_URL").unwrap_or(FALLBACK_SERVER))
}

pub fn save_server_url(app: &AppHandle, url: &Url) -> Result<(), String> {
    let path = config_file(app).ok_or("Sem pasta de configuração.")?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let stored = StoredConfig { server_url: Some(url.origin().ascii_serialization()) };
    let text = serde_json::to_string_pretty(&stored).map_err(|e| e.to_string())?;
    fs::write(path, text).map_err(|e| e.to_string())
}

/// Endereço da tela local de conectar (empacotada em `ui/`). No Windows o WebView2 serve os arquivos do app em
/// `http://tauri.localhost`; nos outros sistemas, em `tauri://localhost`.
pub fn connect_page_url() -> Url {
    let raw = if cfg!(windows) { "http://tauri.localhost/index.html" } else { "tauri://localhost/index.html" };
    Url::parse(raw).expect("URL fixa válida")
}

fn is_connect_page(url: &Url) -> bool {
    match url.scheme() {
        "tauri" => url.host_str() == Some("localhost"),
        "http" => url.host_str() == Some("tauri.localhost"),
        _ => false,
    }
}

/// A janela só navega dentro do servidor configurado (e na tela de conectar). O resto vai para o navegador do sistema.
pub fn allow_navigation(app: &AppHandle, target: &Url) -> bool {
    if is_connect_page(target) {
        return true;
    }
    if let Some(server) = start_url(app) {
        if target.origin() == server.origin() {
            return true;
        }
    }
    // Depois de "Trocar servidor", o servidor novo ainda não é o `start_url` até salvar: `connect_server` salva antes de navegar.
    open_in_browser(app, target);
    false
}

/// Links externos abrem no navegador do sistema, e só http/https (nunca file:, ms-*: etc.).
pub fn open_in_browser(app: &AppHandle, target: &Url) {
    use tauri_plugin_opener::OpenerExt;
    if target.scheme() == "https" || target.scheme() == "http" {
        let _ = app.opener().open_url(target.as_str(), None::<&str>);
    }
}

#[derive(Serialize)]
pub struct ConnectInfo {
    current: Option<String>,
}

/// Só a tela local de conectar chama (veja `capabilities/local.json`).
#[tauri::command]
pub fn get_connect_info(app: AppHandle) -> ConnectInfo {
    ConnectInfo { current: start_url(&app).map(|u| u.origin().ascii_serialization()) }
}

#[derive(Serialize)]
pub struct ConnectResult {
    ok: bool,
    error: Option<String>,
}

/// Valida o endereço, guarda e abre o servidor na janela principal.
#[tauri::command]
pub fn connect_server(app: AppHandle, url: String) -> ConnectResult {
    let Some(parsed) = normalize_server_url(&url) else {
        return ConnectResult {
            ok: false,
            error: Some("Endereço inválido. Use https:// (ou http://localhost para testar).".into()),
        };
    };
    if let Err(error) = save_server_url(&app, &parsed) {
        return ConnectResult { ok: false, error: Some(format!("Não consegui guardar o endereço: {error}")) };
    }
    if let Some(window) = app.get_webview_window("main") {
        if let Err(error) = window.navigate(parsed) {
            return ConnectResult { ok: false, error: Some(error.to_string()) };
        }
    }
    ConnectResult { ok: true, error: None }
}
