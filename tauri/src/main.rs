// Sem janela de console no Windows em produção.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    sirius_call_lib::run()
}
