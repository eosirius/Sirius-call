//! Atalho `sirius-call://` (deep link).
//!
//!   sirius-call://join/<canal>   entra no canal de voz
//!   sirius-call://stage/<canal>  entra no palco
//!   sirius-call://call/<pessoa>  liga para um amigo
//!
//! Qualquer site ou programa pode disparar um desses links, então: (1) só aceitamos esses três formatos e
//! ids simples; (2) o app NÃO age sozinho: a página mostra uma janela "Abrir este link?" e só depois de o
//! usuário confirmar entra na chamada ou liga. O link fica guardado aqui até a página (já com o login feito) buscá-lo.

use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_deep_link::DeepLinkExt;

const SCHEME_PREFIX: &str = "sirius-call://";

#[derive(Default)]
pub struct PendingLink(Mutex<Option<String>>);

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 80 && id.chars().all(|c| c.is_ascii_alphanumeric() || "_.:-".contains(c))
}

/// "sirius-call://join/abc?x=1" -> Some("join/abc"). Qualquer outra coisa -> None.
pub fn parse(raw: &str) -> Option<String> {
    let rest = raw.trim().strip_prefix(SCHEME_PREFIX)?;
    let rest = rest.split(['?', '#']).next()?.trim_end_matches('/');
    let (kind, id) = rest.split_once('/')?;
    if !matches!(kind, "join" | "stage" | "call") || !valid_id(id) {
        return None;
    }
    Some(format!("{kind}/{id}"))
}

fn store(app: &AppHandle, raw: &str) {
    let Some(link) = parse(raw) else { return };
    if let Some(state) = app.try_state::<PendingLink>() {
        if let Ok(mut pending) = state.0.lock() {
            *pending = Some(link);
        }
    }
    // O evento não leva o link: a página busca com `take_pending_deep_link` (um caminho só, sem duplicar).
    let _ = app.emit_to("main", "sirius-deep-link", ());
}

pub fn init(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    app.manage(PendingLink::default());

    // Instalado, o instalador registra o atalho. Em desenvolvimento (e AppImage) registramos na hora.
    #[cfg(all(any(windows, target_os = "linux"), debug_assertions))]
    {
        let _ = app.deep_link().register_all();
    }

    // O app foi aberto pelo link (inicialização a frio).
    if let Ok(Some(urls)) = app.deep_link().get_current() {
        for url in urls {
            store(app, url.as_str());
        }
    }

    // O app já estava aberto (a segunda instância repassa o link por aqui).
    let handle = app.clone();
    app.deep_link().on_open_url(move |event| {
        for url in event.urls() {
            store(&handle, url.as_str());
        }
        crate::tray::show_main(&handle);
    });
    Ok(())
}

#[tauri::command]
pub fn take_pending_deep_link(state: State<PendingLink>) -> Option<String> {
    state.0.lock().ok().and_then(|mut pending| pending.take())
}

/// Registra `sirius-call://` agora (útil em desenvolvimento e no AppImage). Nos instaladores o registro já vem pronto.
#[tauri::command]
pub fn register_protocol(app: AppHandle) -> Result<(), String> {
    #[cfg(any(windows, target_os = "linux"))]
    {
        app.deep_link().register("sirius-call").map_err(|e| e.to_string())?;
    }
    #[cfg(not(any(windows, target_os = "linux")))]
    {
        let _ = app;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::parse;

    #[test]
    fn aceita_os_tres_formatos() {
        assert_eq!(parse("sirius-call://join/chn_abc").as_deref(), Some("join/chn_abc"));
        assert_eq!(parse("sirius-call://stage/abc-1/").as_deref(), Some("stage/abc-1"));
        assert_eq!(parse("sirius-call://call/u123?x=1#y").as_deref(), Some("call/u123"));
    }

    #[test]
    fn recusa_o_resto() {
        assert_eq!(parse("sirius-call://evil/abc"), None);
        assert_eq!(parse("sirius-call://join/"), None);
        assert_eq!(parse("sirius-call://join/a b"), None);
        assert_eq!(parse("sirius-call://join/../x"), None);
        assert_eq!(parse("sirius-call://join/a/b"), None);
        assert_eq!(parse("https://join/abc"), None);
    }
}
