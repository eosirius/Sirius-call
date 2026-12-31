# Sirius-call desktop (Tauri 2)

App desktop em Rust + navegador do sistema (WebView2 / WKWebView / WebKitGTK). Fora dos workspaces do npm: o deploy do
Render não instala nem compila nada daqui. Como compilar, instalar, atualizar e assinar: `DEPLOY.md` (raiz), seção
"App desktop em Tauri". Mapa do código: `CLAUDE.md` (raiz).

```bash
npm run dev          # na raiz, em um terminal
npm run tauri:dev    # em outro: abre http://localhost:5173 na janela do Tauri
npm run tauri:build  # instaladores em tauri/target/release/bundle/
```

## O que é de quem

| Arquivo | Faz |
|---|---|
| `src/lib.rs` | janela, plugins, comandos (`get_desktop_bridge`, `set_window_state`), fechar = esconder |
| `src/config.rs` | servidor que o app abre, trava de navegação, tela "conectar" |
| `src/tray.rs` | bandeja: Abrir, Nova chamada, Status (Online/Invisível), Trocar servidor, Sair |
| `src/notifications.rs` | aviso nativo; "clique" = foco logo depois do aviso abre o canal |
| `src/protocol.rs` | `sirius-call://join|stage|call/<id>` (a página sempre confirma antes de agir) |
| `src/updater.rs` | atualização (plugin oficial + GitHub Releases), a cada 4 h |
| `src/permissions.rs` | estado das permissões e "iniciar com o sistema" |
| `src/screen_share.rs` | áudio do sistema: Windows (WASAPI), EXPERIMENTAL; macOS/Linux ainda não |
| `capabilities/` | quem pode chamar cada comando: `local` (tela conectar), `remote` (o site do servidor), `dev` (só `tauri:dev`) |
| `tauri.updater.conf.json` | mesclado só no CI, quando as chaves do atualizador existem |
| `ui/` | tela local "conectar" (a única coisa empacotada; o resto vem do servidor) |

## Áudio do sistema na transmissão (experimental)

No Windows, `screen_share.rs` captura o que toca na caixa de som padrão e o app web o publica como áudio da tela, mas o
loopback comum também pega a voz dos amigos (eco para quem assiste), então vem **desligado**. Para testar:
`localStorage["discord-lite:tauri-loopback"] = "1"` no console do app. Próximos passos: "process loopback" do Windows
(excluir só o próprio app), CoreAudio taps (macOS) e PipeWire (Linux).
