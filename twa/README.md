# TWA (opcional): o site dentro de um app da Play Store

Uma TWA (Trusted Web Activity) é o seu site aberto pelo Chrome **sem barra de endereço**, empacotado como app Android.
Ela usa o Web Push do Chrome (o aviso com o app fechado funciona pelo service worker `sw.js`; nada de Firebase aqui).

**Quando usar:** só se você quiser publicar na Play Store sem manter código nativo.
**Quando NÃO usar:** a TWA **não compartilha a tela** do celular (o Chrome do Android não captura a tela). Para isso existe o app
nativo em `android/`, que também recebe aviso com o app fechado (FCM). Os dois podem existir; têm `packageId` diferentes
(`com.siriuscall.app` e `com.siriuscall.twa`).

## Passo a passo

1. Instale o Bubblewrap: `npm i -g @bubblewrap/cli` (pede JDK 17 e Android SDK; ele oferece baixar).
2. Nesta pasta: `bubblewrap init --manifest=https://SEU-SITE/manifest.webmanifest` (ou use o `twa-manifest.json` daqui e rode `bubblewrap build`).
3. Crie a chave (UMA vez; guarde o arquivo e as senhas, sem elas você não atualiza o app): o próprio `bubblewrap init` oferece.
   Nunca coloque `twa-release.keystore` no git (já está no `.gitignore`).
4. `bubblewrap build` gera `app-release-bundle.aab` (Play Store) e `app-release-signed.apk` (teste).
5. **Digital Asset Links** (tira a barra de endereço): pegue o SHA-256 da chave com `bubblewrap fingerprint` (ou do Play Console, em
   "Integridade do app" quando usa a assinatura do Google) e coloque no servidor, no Render:
   - `ANDROID_PACKAGE=com.siriuscall.twa`
   - `ANDROID_SHA256_FINGERPRINTS=AA:BB:...` (vários, separados por vírgula: a chave de upload e a da Google)
   O servidor publica isso em `/.well-known/assetlinks.json`. Confira abrindo o endereço no navegador.
   (O assetlinks guarda UM pacote: o da TWA. O app nativo de `android/` é um WebView e não usa esse arquivo.)
6. Suba o `.aab` no Play Console (teste interno primeiro).

Pelo GitHub: `.github/workflows/twa.yml` (execução manual) faz o `bubblewrap build` com os segredos `TWA_KEYSTORE_BASE64`,
`TWA_KEYSTORE_PASSWORD` e `TWA_KEY_PASSWORD`.
