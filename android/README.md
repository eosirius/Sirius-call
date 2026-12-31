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

## Aviso com o app fechado (FCM)

O WebView não tem Web Push, então o app recebe os avisos pelo Firebase Cloud Messaging:

1. Crie o projeto no Firebase, adicione o app Android com o pacote `com.siriuscall.app` e coloque o `google-services.json` em `android/app/` (fora do git). Sem ele o app compila e funciona igual, só não avisa com o app fechado.
2. No servidor (Render), configure `FCM_SERVICE_ACCOUNT_JSON` (veja `DEPLOY.md`, "Aviso com o app fechado").
3. Gere o app de novo, instale, e ative em **Configurações → Notificações → Aviso com o app fechado**. Na primeira vez o Android 13+ pede a permissão de avisos.

Como funciona: o site chama `window.SiriusAndroid.requestPushToken()`; o app pede a permissão, pega o token no Firebase e o devolve ao site pelo evento `sirius-android-push-token`; o site o entrega ao servidor (`POST /api/push/fcm`). O servidor manda uma mensagem **só de dados** (`title`, `body`, `tag`, `channelId`, `threadId`) e `SiriusMessagingService` mostra a notificação (a mesma `tag` atualiza a conversa em vez de empilhar). Tocar abre o app direto no canal (app fechado: `/?canal=<id>`; app aberto: evento `sirius-android-open-channel`). Com o app na tela não aparece aviso do sistema (o site já mostra a mensagem).

## Play Store (`.aab`)

1. Crie uma chave **uma vez** (`keytool -genkeypair -v -keystore release.jks -alias sirius-call -keyalg RSA -keysize 2048 -validity 10000`) e guarde o arquivo e as senhas em lugar seguro: sem eles você não consegue atualizar o app.
2. Crie `android/keystore.properties` (fora do git) com `storeFile=release.jks`, `storePassword=...`, `keyAlias=sirius-call`, `keyPassword=...`.
3. `./gradlew bundleRelease` gera `app/build/outputs/bundle/release/app-release.aab`. Suba no Play Console (teste interno primeiro). Sem `keystore.properties` o build assina com a chave de teste (serve para instalar, não para a Play Store).
4. O GitHub Actions **Android app** faz tudo isso na nuvem (segredos no cabeçalho de `.github/workflows/android.yml`).

A rede do app só aceita HTTPS/WSS e certificados do sistema (`res/xml/network_security_config.xml`).

## Arquivos

- `app/src/main/java/com/siriuscall/app/MainActivity.kt`: WebView, permissões de microfone/câmera, escolha de foto, links e botão voltar.
- `.../AndroidBridge.kt`: o que o site enxerga como `window.SiriusAndroid`.
- `.../ScreenShareController.kt`: estado da transmissão (avisa o site por um evento).
- `.../ScreenShareService.kt`: captura e publicação (LiveKit).
- `.../PushController.kt`: token do FCM (pede, renova, apaga) e se o app está na tela.
- `.../SiriusMessagingService.kt`: recebe a mensagem do FCM e mostra a notificação.
- `app/build.gradle.kts`: versões, `applicationId` e o endereço do site.
