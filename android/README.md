# App Android do Sirius-call

O app abre o seu site dentro de uma janela própria (WebView) e acrescenta o que o navegador do Android não faz:
**transmitir a tela do celular para a chamada**, mesmo com o app em segundo plano (por exemplo, enquanto você joga).
Toda a lógica continua no site e no servidor; esta pasta fica **fora** dos workspaces do npm (o deploy no Render nem a enxerga).

## Gerar o `.apk` (uma vez, e de novo quando mudar o código desta pasta)

1. **Abra o projeto**: no Android Studio, `File > Open` e escolha a pasta `discord-lite/android` (a que tem o `settings.gradle.kts`).
2. **Espere o "Gradle sync"** (barra de progresso embaixo). Na primeira vez ele baixa tudo e leva de 5 a 20 minutos.
   - Se aparecer "Install missing SDK Platform" / "Install Android SDK Platform 35", clique no link para instalar e aceite as licenças.
   - Se o Android Studio sugerir atualizar o "Android Gradle Plugin" ou o Gradle, pode aceitar (**Update**).
3. Confira em `gradle.properties` se `siriusServerUrl` é o endereço do seu site.
4. **Gere o arquivo**: menu `Build > Build App Bundle(s) / APK(s) > Build APK(s)`. Quando terminar, clique em **locate** no aviso que aparece embaixo à direita. O arquivo é `app/build/outputs/apk/debug/app-debug.apk`.
5. Renomeie para `Sirius-call.apk` e anexe na Release do GitHub (o mesmo link `ANDROID_DOWNLOAD_URL` do `DEPLOY.md`), no lugar do antigo.
6. No celular: desinstale o app Android antigo (o que veio do PWABuilder) e instale este pelo site. Para atualizar no futuro, instale o novo `.apk` por cima (sempre gerado neste mesmo computador, que é o dono da chave de teste).

Se algo falhar no "Gradle sync" ou na compilação, copie o texto vermelho da aba **Build** (embaixo) e me envie.

## Como a transmissão funciona

1. No site, o botão de compartilhar tela (dock da chamada) pede ao servidor um token só de tela (`POST /api/token/screen`) e chama `window.SiriusAndroid.startScreenShare(url, token)`.
2. `MainActivity` pede a permissão de captura do Android ("Começar a gravar/transmitir?"). Se você aceitar, liga o `ScreenShareService`.
3. O serviço (em primeiro plano, com aviso fixo na barra de notificações e botão **Parar**) conecta na mesma sala do LiveKit e publica a tela. Para os outros, ela aparece no palco de transmissões, com o seu nome; a conexão extra fica escondida das listas de gente.
4. Para parar: botão do dock, botão **Parar** da notificação, o aviso do próprio Android ou sair da chamada.

Limites do Android: só o vídeo da tela é enviado (sem o som do aparelho), o aviso na barra de notificações é obrigatório, e a cada transmissão o Android pergunta de novo se pode capturar a tela.

## Arquivos

- `app/src/main/java/com/siriuscall/app/MainActivity.kt`: WebView, permissões de microfone/câmera, escolha de foto, links e botão voltar.
- `.../AndroidBridge.kt`: o que o site enxerga como `window.SiriusAndroid`.
- `.../ScreenShareController.kt`: estado da transmissão (avisa o site por um evento).
- `.../ScreenShareService.kt`: captura e publicação (LiveKit).
- `app/build.gradle.kts`: versões, `applicationId` e o endereço do site.
