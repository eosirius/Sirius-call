//! Áudio do sistema para a transmissão de tela (loopback). EXPERIMENTAL.
//!
//! Windows: captura o que sai pela caixa de som padrão usando o loopback do WASAPI (via `cpal`) e manda ao app web
//! blocos de PCM `f32` intercalado (little-endian) por um `Channel` binário. O lado web (`client/src/lib/desktop/loopback.ts`)
//! transforma isso numa faixa de áudio. Limite conhecido: o loopback comum captura TUDO o que toca, inclusive a voz dos
//! amigos na chamada, então quem assiste a ouve de volta com atraso (eco). Excluir só o próprio app exige a API de
//! "process loopback" do Windows 10 (build 20348+), que o `cpal` não expõe; fica como próximo passo.
//! macOS (CoreAudio taps) e Linux (PipeWire) ainda não têm captura nativa: devolvem erro claro e o app segue
//! com o `getDisplayMedia` do próprio navegador embutido.

use serde::Serialize;
use std::sync::Mutex;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::State;

#[derive(Serialize, Clone, Copy)]
pub struct LoopbackInfo {
    #[serde(rename = "sampleRate")]
    sample_rate: u32,
    channels: u16,
}

/// Guarda o "pare" da captura em andamento (a captura roda numa thread própria que é dona do stream).
#[derive(Default)]
pub struct LoopbackState {
    stop: Mutex<Option<std::sync::mpsc::Sender<()>>>,
}

/// Esta plataforma sabe capturar o áudio do sistema por conta própria?
pub fn supported() -> bool {
    cfg!(windows)
}

#[cfg(windows)]
mod imp {
    use super::*;
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use cpal::SampleFormat;
    use std::sync::mpsc;

    fn bytes_of(samples: &[f32]) -> Vec<u8> {
        let mut out = Vec::with_capacity(samples.len() * 4);
        for sample in samples {
            out.extend_from_slice(&sample.to_le_bytes());
        }
        out
    }

    pub fn start(channel: Channel<InvokeResponseBody>) -> Result<(LoopbackInfo, mpsc::Sender<()>), String> {
        let (ready_tx, ready_rx) = mpsc::channel::<Result<LoopbackInfo, String>>();
        let (stop_tx, stop_rx) = mpsc::channel::<()>();

        // O `Stream` do cpal não pode trocar de thread: uma thread só cria, segura e derruba o stream.
        std::thread::spawn(move || {
            let host = cpal::default_host();
            let Some(device) = host.default_output_device() else {
                let _ = ready_tx.send(Err("Nenhuma saída de som padrão encontrada.".into()));
                return;
            };
            let config = match device.default_output_config() {
                Ok(config) => config,
                Err(error) => {
                    let _ = ready_tx.send(Err(format!("Não consegui ler a saída de som: {error}")));
                    return;
                }
            };
            let info = LoopbackInfo { sample_rate: config.sample_rate().0, channels: config.channels() };
            let format = config.sample_format();
            let stream_config: cpal::StreamConfig = config.into();
            let on_error = |error: cpal::StreamError| eprintln!("loopback: {error}");

            // Construir um stream de ENTRADA em cima de um dispositivo de SAÍDA liga o loopback no WASAPI.
            let built = match format {
                SampleFormat::F32 => {
                    let channel = channel.clone();
                    device.build_input_stream(
                        &stream_config,
                        move |data: &[f32], _| {
                            let _ = channel.send(InvokeResponseBody::Raw(bytes_of(data)));
                        },
                        on_error,
                        None,
                    )
                }
                SampleFormat::I16 => {
                    let channel = channel.clone();
                    device.build_input_stream(
                        &stream_config,
                        move |data: &[i16], _| {
                            let converted: Vec<f32> = data.iter().map(|s| *s as f32 / 32768.0).collect();
                            let _ = channel.send(InvokeResponseBody::Raw(bytes_of(&converted)));
                        },
                        on_error,
                        None,
                    )
                }
                other => {
                    let _ = ready_tx.send(Err(format!("Formato de áudio sem suporte: {other:?}")));
                    return;
                }
            };
            let stream = match built {
                Ok(stream) => stream,
                Err(error) => {
                    let _ = ready_tx.send(Err(format!("Não consegui capturar o áudio do sistema: {error}")));
                    return;
                }
            };
            if let Err(error) = stream.play() {
                let _ = ready_tx.send(Err(format!("Não consegui iniciar a captura: {error}")));
                return;
            }
            let _ = ready_tx.send(Ok(info));
            // Fica aqui até pedirem para parar (ou o lado do app cair, o que também desperta o `recv`).
            let _ = stop_rx.recv();
            drop(stream);
        });

        match ready_rx.recv() {
            Ok(Ok(info)) => Ok((info, stop_tx)),
            Ok(Err(message)) => Err(message),
            Err(_) => Err("A captura de áudio não respondeu.".into()),
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use super::*;

    pub fn start(_channel: Channel<InvokeResponseBody>) -> Result<(LoopbackInfo, std::sync::mpsc::Sender<()>), String> {
        Err("A captura do áudio do sistema ainda não existe neste sistema operacional.".into())
    }
}

#[tauri::command]
pub fn start_screen_share_loopback(
    state: State<LoopbackState>,
    on_data: Channel<InvokeResponseBody>,
) -> Result<LoopbackInfo, String> {
    let mut guard = state.stop.lock().map_err(|e| e.to_string())?;
    if let Some(previous) = guard.take() {
        let _ = previous.send(());
    }
    let (info, stop) = imp::start(on_data)?;
    *guard = Some(stop);
    Ok(info)
}

#[tauri::command]
pub fn stop_screen_share_loopback(state: State<LoopbackState>) {
    if let Ok(mut guard) = state.stop.lock() {
        if let Some(stop) = guard.take() {
            let _ = stop.send(());
        }
    }
}
