# Como colocar o Sirius-call no ar para os amigos

Câmera, microfone e compartilhamento de tela só funcionam em páginas **HTTPS** (ou em `localhost`). Por isso, para os amigos entrarem, o endereço precisa ter `https://`. Os dois caminhos abaixo entregam isso.

O LiveKit Cloud já cuida de todo o áudio e vídeo. O seu servidor só entrega o site e gera as senhas de entrada nas salas, então é leve.

---

## Antes de tudo: o endereço é aberto

O Sirius-call **não pede código de acesso**: qualquer pessoa que achar o endereço pode criar conta ou entrar como convidado (com limite de tentativas por IP). Cada pessoa que entra numa chamada consome o uso do seu LiveKit Cloud, então não divulgue o link por aí; quem organiza o grupo convida pelos **links de convite** das constelações. (A variável `ACCESS_CODE`, se ainda existir no seu `.env` ou no Render, é ignorada: pode apagar.)

## Contas e onde elas ficam guardadas

Há dois modos, escolhidos pela variável `DATABASE_URL`:

- **Com `DATABASE_URL` (recomendado na internet):** contas, sessões, grupos, convites e **fotos de perfil** ficam num banco Postgres. Nada some quando o servidor reinicia ou recebe uma versão nova. O plano gratuito do [Neon](https://neon.com) serve bem (1 GB, sem cartão, os dados não são apagados).
- **Sem `DATABASE_URL` (padrão no seu computador):** tudo fica em arquivos, o `db.json` e a pasta `avatars/` dentro de `server/data/` (ou da pasta em `DATA_DIR`). Não vão para o GitHub. No Render gratuito esse disco é apagado a cada deploy, então **use o banco** lá.

### Ligando o banco (Neon + Render)

1. No Neon, crie um projeto (região mais próxima, por exemplo São Paulo) e copie a **connection string** (começa com `postgresql://`).
2. No Render, em **Environment**, crie `DATABASE_URL` com esse valor e salve. O serviço reinicia sozinho.
3. Nos logs deve aparecer `Dados no Postgres: <servidor> (banco neondb)`. As tabelas são criadas sozinhas.
4. A string tem a senha do banco: não coloque em prints nem no GitHub. Se vazar, gere uma senha nova no painel do Neon (Roles) e atualize a variável.

Detalhes que ajudam a entender:
- O Neon "dorme" após ~5 minutos sem uso. Leituras vêm da memória do servidor, então só a primeira gravação depois do sono (criar conta, mensagem etc.) demora um pouco mais. O servidor espera e repete sozinho.
- Se o banco configurado não responder ao iniciar, o servidor **para com um erro** em vez de voltar para arquivos (isso esconderia a perda de dados). Confira o valor de `DATABASE_URL`.
- No seu computador, deixe `DATABASE_URL` vazio no `server/.env`: assim você testa sem mexer nos dados reais dos amigos. Colocando o mesmo valor, o seu `npm run dev` passa a usar o banco de produção.
- Os dados antigos do `db.json` local **não** são copiados sozinhos para o banco. Contas criadas no Render antes desta mudança já tinham sumido com o disco, então as pessoas se cadastram de novo uma última vez.
- Serve para **uma** instância do servidor (o plano gratuito é uma só).
- As **fotos de perfil** vão para o banco (até 64 KB cada). Os bonecos de Órion não dependem de arquivo.

No Render, defina também `TRUST_PROXY=1`. Sem isso, o servidor enxerga todos os acessos como vindos do mesmo endereço e o limite de tentativas de cadastro passa a valer para o grupo inteiro.

---

### Fotos e vídeos no chat (limites e armazenamento)

Dá para anexar foto e vídeo nos chats de canal e nas DMs. Os limites são conferidos no navegador (mensagem clara antes de enviar) **e** no servidor (413 com o tamanho e o limite). Variáveis opcionais, todas em MB:

| Variável | Padrão | O que faz |
|---|---|---|
| `CHAT_IMAGE_MAX_MB` | 8 | tamanho máximo de uma foto (o navegador ainda reduz fotos grandes para até 2048 px e tira os metadados) |
| `CHAT_VIDEO_MAX_MB` | 25 | tamanho máximo de um vídeo (MP4/MOV H.264 ou WebM) |
| `CHAT_MEDIA_TOTAL_MB` | 300 | espaço total de mídia do chat; cheio, o envio responde 507 |
| `CHAT_MEDIA_RETENTION_DAYS` | 30 | depois disso a mídia é apagada (a mensagem fica, com "não está mais disponível"); `0` = nunca apagar |

Com `DATABASE_URL` as mídias ficam na tabela `chat_media` do Postgres (criada sozinha, **sem migração manual**); sem banco, na pasta `chat-media/` de `DATA_DIR`. No Neon gratuito (0,5 GB) mantenha o total baixo (o padrão de 300 MB já deixa folga). O tipo do arquivo é conferido pelos bytes (HEIC, AVIF, MKV, SVG e HTML são recusados). Os endereços `/api/chat-media/<chave>` são links secretos (128 bits), como as fotos de perfil.

## Caminho A: testar hoje com os amigos, direto do seu PC (mais rápido)

O servidor roda no seu computador e um túnel gratuito da Cloudflare dá um endereço `https://` temporário. Enquanto o seu PC e o túnel estiverem ligados, o link funciona.

1. Gere o site pronto e suba o servidor (na raiz do projeto):
   ```
   npm run build
   npm start
   ```
   Abra `http://localhost:3001`. Deve aparecer a tela de entrada.
2. Instale o `cloudflared` (uma vez só). No PowerShell:
   ```
   winget install Cloudflare.cloudflared
   ```
3. Em outro terminal, abra o túnel:
   ```
   cloudflared tunnel --url http://localhost:3001
   ```
   Ele mostra um endereço parecido com `https://algo-aleatorio.trycloudflare.com`. Mande esse link para os amigos.

Limitações: o link muda a cada vez que você abre o túnel, e o computador precisa ficar ligado. Quem compartilha a tela usa o próprio PC, então isso não pesa mais no seu.

### Recuperar senha por e-mail ou SMS (opcional)

Cada pessoa pode cadastrar, em **Configurações > Conta**, um e-mail e/ou um celular (os dois são opcionais; quem não cadastra nada continua entrando com usuário e senha). Com isso, na tela de entrada o **"Esqueci minha senha"** envia um código de 6 dígitos (vale 15 minutos, 5 tentativas, uso único) para o e-mail ou o celular confirmado.

**Nenhuma migração de banco é necessária.** Os campos novos são opcionais dentro do mesmo documento das contas: as contas antigas abrem como estão (com Postgres ou com arquivo).

Variáveis no Render, em **Environment**:

| Variável | Para quê |
|---|---|
| `RESEND_API_KEY` | Chave do [Resend](https://resend.com) (plano gratuito). **É o caminho recomendado no Render:** o Render gratuito bloqueia as portas de SMTP (25, 465 e 587) desde 26/09/2025, e o Resend usa HTTPS |
| `MAIL_FROM` | Remetente dos e-mails, de um domínio verificado no Resend. Ex.: `Sirius-call <nao-responda@seudominio.com>`. Para testar sem domínio: `onboarding@resend.dev` (só entrega para o e-mail da sua própria conta Resend) |
| `AUTH_CODE_SECRET` | Opcional. Qualquer texto longo e aleatório. Sem ele, o servidor deriva um do `LIVEKIT_API_SECRET` |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` e `TWILIO_FROM` (ou `TWILIO_MESSAGING_SERVICE_SID`) | Só se quiser **SMS**. O Twilio é pago e a conta de teste só envia para números já verificados lá |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | Alternativa ao Resend, para o seu computador ou um plano pago do Render. Só vale se `RESEND_API_KEY` estiver vazio |

Se nada disso estiver configurado, o servidor avisa no log ("E-mail: NÃO configurado") e, quando alguém pede um código, **o código aparece no log do servidor** em vez de ser enviado (e as telas avisam "modo de teste"). Serve para testar; para os amigos, configure o Resend.

Depois de trocar a senha (por qualquer caminho), as outras sessões da conta são encerradas; no "Esqueci minha senha", todas.

---

## Caminho B: publicar de verdade no Render (link fixo, PC desligado)

1. Suba o projeto para o GitHub. O `.gitignore` já impede que o `server/.env` (com as suas chaves) vá junto. Confira antes do primeiro `git push`.
2. Em https://render.com, crie uma conta e escolha **New > Web Service**, conectando o repositório.
3. Preencha:
   - **Build Command:** `npm install --include=dev && npm run build`
   - **Start Command:** `npm start`
4. Em **Environment**, adicione as variáveis (os mesmos valores do seu `server/.env`):
   - `LIVEKIT_URL`
   - `LIVEKIT_API_KEY`
   - `LIVEKIT_API_SECRET`
   - `TRUST_PROXY` com o valor `1`
   - `TWO_FACTOR_KEY` (opcional: cifra o segredo do 2FA no banco; defina antes de alguém ativar e nunca mude)
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (opcionais: aviso com o app fechado; gere com `npm run vapid:generate`; veja "Aviso com o app fechado")
   - `FCM_SERVICE_ACCOUNT_JSON` (opcional: aviso com o app fechado no app Android nativo; veja "Aviso com o app fechado (FCM e APNs)")
   - `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_P8_BASE64`, `APNS_BUNDLE_ID`, `APNS_PRODUCTION` (opcionais: só para um app iOS futuro; hoje nada usa)
   - `DATABASE_URL` (a connection string do Neon; veja "Contas e onde elas ficam guardadas")
   - `RESEND_API_KEY` e `MAIL_FROM` (para "Esqueci minha senha" por e-mail; veja "Recuperar senha por e-mail ou SMS")
   - `DATA_DIR` (opcional, só vale sem `DATABASE_URL`, se tiver um disco persistente)
   - `DESKTOP_DOWNLOAD_URL` (opcional: link do instalador do app de computador; veja "Botão de baixar o app no site")
   - `ANDROID_DOWNLOAD_URL`, `ANDROID_PACKAGE`, `ANDROID_SHA256_FINGERPRINTS` (opcionais: o app Android `.apk`; veja "App Android (.apk)")
5. Clique em **Create Web Service**. Quando terminar, o Render mostra um endereço `https://nome.onrender.com`.

Observações:
- Nos planos gratuitos de hospedagem o serviço costuma "dormir" depois de um tempo sem uso, e o primeiro acesso demora um pouco para acordar. Confira as condições atuais do plano no site do Render.
- O LiveKit Cloud também tem limites no plano gratuito. Confira em https://livekit.io/pricing se o uso do grupo cabe.
- Não é preciso configurar `PORT` nem `CLIENT_ORIGIN` no Render: o site e a API ficam no mesmo endereço.

---

## Aviso com o app fechado (Web Push, FCM e APNs)

São três caminhos, um por tipo de aparelho. Cada pessoa ativa em **Configurações → Notificações → Aviso com o app fechado**, em cada aparelho; a tela mostra "Push nativo ativo (FCM / APNs / Web Push)" quando está ligado. Sem nenhuma chave o app funciona igual, só não avisa com ele fechado (a aba mostra isso).

| Aparelho | Caminho | O que o servidor precisa |
|---|---|---|
| Chrome/Edge/Firefox no computador e no Android, site instalado (PWA) | Web Push (VAPID). Quem entrega é o próprio navegador (no Chrome é o FCM por baixo, sem você configurar nada) | `VAPID_*` |
| iPhone/iPad (iOS 16.4 ou mais novo) | Web Push, **só com o site na Tela de Início** (Safari: Compartilhar → Adicionar à Tela de Início; abrir pelo ícone novo) | `VAPID_*` |
| App Android nativo (`android/`) | FCM, token do Firebase entregue pelo app em `POST /api/push/fcm` | `FCM_SERVICE_ACCOUNT_JSON` + `google-services.json` no app |
| App iOS nativo | APNs com chave `.p8` (`POST /api/push/apns`). **Ainda não existe app iOS**: o servidor já sabe enviar, mas nada o usa | `APNS_*` |

### 1. Web Push (VAPID): navegador, PWA e iPhone

1. Na raiz do projeto, no seu computador: `npm run vapid:generate`. Ele imprime `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`.
2. Cole as três no **Environment** do Render (e no `server/.env` se quiser testar localmente) e reinicie. No log aparece "Web Push ligado.".
3. **`VAPID_SUBJECT` precisa ser um contato seu de verdade** (`mailto:voce@seu-email.com` ou o endereço `https://` do site). O padrão `mailto:admin@example.com` pode ser recusado por alguns serviços de push.
4. Guarde a chave privada e **não a troque** depois: quem já ativou teria que ativar de novo.
5. Exige HTTPS (o Render já tem). Nos apps de computador (Electron e Tauri) e no app Android nativo o navegador embutido não tem Web Push: lá o aviso é só com o app aberto (o Tauri tem aviso nativo da janela; o app Android usa o FCM, abaixo).
6. **iPhone:** o Safari cancela a inscrição de quem recebe um push sem mostrar aviso. Por isso o service worker (`client/public/sw.js`) **sempre** mostra o aviso no iPhone, mesmo com o app aberto.

### 2. FCM: app Android nativo

O Chrome do Android **não** precisa disto (ele já recebe pelo Web Push acima). Isto é só para o app nativo de `android/`, que é um WebView e não tem Web Push.

1. Em https://console.firebase.google.com crie um projeto (o plano gratuito basta). **Adicionar app → Android**, pacote `com.siriuscall.app`. Baixe o `google-services.json` e coloque em `android/app/` (**nunca no git**; já está no `.gitignore`). Sem ele o app compila igual, só sem aviso com o app fechado.
2. **Configurações do projeto → Contas de serviço → Gerar nova chave privada**: baixa um `.json`. Converta para uma linha base64 e cole no Render como `FCM_SERVICE_ACCOUNT_JSON`:
   - Linux/macOS: `base64 -w0 chave.json` (macOS: `base64 -i chave.json`)
   - Windows (PowerShell): `[Convert]::ToBase64String([IO.File]::ReadAllBytes("chave.json"))`
   Depois **apague o `.json` baixado**. A chave só autoriza enviar avisos do seu projeto, mas trate como senha; nunca a cole em chat nem no git. Se vazar, revogue no console e gere outra.
3. Reinicie o servidor. No log: "Aviso por FCM (app Android) ligado.". O envio usa a API HTTP v1 (OAuth2 com a conta de serviço); nenhuma biblioteca do Firebase entra no servidor.
4. Gere o app de novo (`android/README.md`), instale e ative em Configurações → Notificações. O Android 13+ pergunta a permissão de avisos.
5. Token que o Firebase diz estar morto (app desinstalado) é apagado sozinho do servidor.

### 3. APNs: app iOS nativo (futuro)

Só se um dia existir um app iOS. Em developer.apple.com → Keys, crie uma chave com **Apple Push Notifications service (APNs)** e baixe o `.p8` (só dá para baixar uma vez). Variáveis no Render: `APNS_KEY_ID` (10 caracteres), `APNS_TEAM_ID` (10 caracteres), `APNS_P8_BASE64` (o `.p8` em base64, como acima), `APNS_BUNDLE_ID` (o identificador do app iOS) e `APNS_PRODUCTION=true` (ou `false` para o ambiente de testes da Apple). Todas juntas, ou o servidor ignora e avisa no log. Nenhuma delas é impressa em lugar nenhum.

### Regras comuns

O aviso só sai para quem **não** está com o app aberto, nunca para o autor, e respeita o nível de cada pessoa (todas / só menções / nada) por constelação e por canal. O mesmo texto (`{ title, body, tag, channelId, threadId }`) vai para os três caminhos. No Web Push o conteúdo vai cifrado (RFC 8291) e só passa pelos serviços de push do Google, Mozilla, Apple e Microsoft; o servidor recusa qualquer outro endereço. Máximo de 5 aparelhos nativos e 5 de navegador por conta. Para evitar enchente no log, uma mesma falha de envio aparece no máximo uma vez por minuto. Convidado não recebe aviso com o app fechado.

---

## App desktop para os amigos

Depois que o servidor estiver no ar (Caminho A ou B), dá para gerar o instalador do app desktop: veja "App desktop (Electron)" no README. Preencha `siriusDefaultServer` em `desktop/package.json` com o endereço público (`https://...`) antes de rodar `npm run desktop:dist`, e mande o `.exe` de `desktop/release/` para os amigos. O deploy no Render **não** inclui nem compila o Electron.

## App desktop em Tauri (substituto do Electron, em teste)

O app em `tauri/` abre o mesmo site do servidor (como o Electron), mas é um programa pequeno em Rust com o navegador do próprio sistema, e traz o que o Electron faz mal: **aviso nativo do sistema**, **ícone na bandeja** (fechar a janela só a esconde), **atualização automática** e o atalho **`sirius-call://`**. O deploy no Render **não** instala nem compila nada disso, e o Electron (`desktop/`) continua como está até você validar o Tauri.

**Testar no seu computador** (uma vez: instale o [Rust](https://rustup.rs) e, no Windows, o "Microsoft C++ Build Tools"; depois `cargo install tauri-cli --version "^2" --locked`):

1. `npm run dev` na raiz (sobe o site de desenvolvimento) e, em outro terminal, `npm run tauri:dev`. A janela abre `http://localhost:5173`.
2. Instalador de verdade: `npm run tauri:build`. Saem em `tauri/target/release/bundle/` (`msi/`, `dmg/`, `appimage/`, `deb/`, conforme o sistema).
3. O servidor padrão é `https://sirius-call.onrender.com`. Para outro endereço, troque a URL em **dois** lugares e recompile: `tauri/capabilities/remote.json` (é ela que libera o site a usar os recursos nativos) e `FALLBACK_SERVER` em `tauri/src/config.rs` (ou defina `SIRIUS_DEFAULT_URL` ao compilar). Em "Trocar servidor" (menu da bandeja) dá para abrir outro endereço, mas ele só ganha os recursos nativos se constar na capability.

**Gerar os instaladores no GitHub** (`.github/workflows/tauri.yml`): empurre uma tag (`git tag v0.1.0 && git push --tags`) ou rode o workflow à mão em **Actions → Tauri desktop**. Com tag, ele cria um **rascunho de Release** com `.msi`, `.dmg`, `.AppImage` e `.deb`; sem tag, os arquivos ficam como artefatos do workflow. A versão do app vem de `tauri/tauri.conf.json` e `tauri/Cargo.toml`: suba as duas antes da tag.

**Atualização automática** (opcional; sem isto o app funciona, só não se atualiza):
1. Gere o par de chaves **uma vez**: `cargo tauri signer generate -w ~/.tauri/sirius-call.key`. Guarde o arquivo e a senha em local seguro: sem a chave privada você não consegue publicar atualizações que os apps aceitem.
2. No GitHub → Settings → Secrets and variables → Actions, crie os segredos `TAURI_SIGNING_PRIVATE_KEY` (conteúdo do arquivo da chave privada), `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` e `TAURI_UPDATER_PUBKEY` (o texto da chave **pública**, arquivo `.key.pub`).
3. Publique o rascunho de Release (o workflow anexa o `latest.json`). O app procura atualização ao abrir e a cada 4 horas, mostra "Nova versão disponível" e só instala pacote com assinatura válida. Vale também o botão **Procurar atualizações** em Configurações → Aplicativo.

**Assinatura de código** (sem ela o Windows mostra o aviso do SmartScreen e o macOS recusa abrir o app):
- **macOS**: conta Apple Developer. Crie os segredos `APPLE_CERTIFICATE` (certificado "Developer ID Application" em base64), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD` (senha de app) e `APPLE_TEAM_ID`. O Tauri assina e notariza sozinho.
- **Windows**: certificado EV. Os certificados EV de hoje ficam em token ou em nuvem, então a assinatura é feita por um `signCommand` em `tauri/tauri.conf.json` → `bundle.windows` (Azure Trusted Signing, DigiCert KeyLocker ou o `signtool` da sua empresa). Isto não está configurado: depende do serviço que você contratar.

**Atalho `sirius-call://`**: `sirius-call://join/<id do canal>`, `sirius-call://stage/<id do canal>` e `sirius-call://call/<id do amigo>`. O app **sempre pergunta** antes de entrar ou ligar (qualquer site pode disparar esses links). O instalador registra o atalho; em `tauri:dev` o app o registra sozinho.

**Pontos a validar na primeira vez**: aviso nativo com a janela escondida (no Windows, em `tauri:dev` o remetente aparece como "PowerShell"; instalado, aparece como Sirius-call); microfone e câmera (o navegador embutido pergunta na hora de usar; no macOS o sistema pergunta uma vez); compartilhar tela (WebView2 sim; WebKitGTK e WKWebView dependem da versão do sistema). O áudio do sistema na transmissão ainda é experimental (veja `tauri/README.md`).

## Botão de baixar o app no site

O site pode oferecer, na tela de entrada e em **Configurações → Aplicativo**, o botão **Baixar para Windows** (no computador) e **Instalar no celular** (no Android). O segundo não precisa de nada: funciona sozinho depois do deploy. O primeiro precisa que você diga ao servidor onde está o instalador:

1. Gere o instalador no seu computador: `npm run desktop:dist` (antes, preencha `siriusDefaultServer` em `desktop/package.json`). O arquivo sai em `desktop/release/Sirius-call-Setup-0.1.0.exe`.
2. No GitHub, abra o repositório → **Releases → Draft a new release**, crie uma versão (ex.: `v0.1.0`) e **anexe o `.exe`**. **Renomeie o arquivo para `Sirius-call-Setup.exe` antes de anexar**: assim o link abaixo continua valendo nas versões seguintes.
3. No Render, em **Environment**, crie `DESKTOP_DOWNLOAD_URL` com o valor `https://github.com/SEU-USUARIO/SEU-REPOSITORIO/releases/latest/download/Sirius-call-Setup.exe` e salve (o Render reinicia o serviço).
4. Abra o site: o botão **Baixar para Windows** aparece para quem acessa pelo computador. Sem a variável, o botão simplesmente não aparece.

Atenção: o repositório precisa ser **público** para os amigos baixarem sem entrar no GitHub (arquivos de Release de repositório privado exigem login). Se o seu for privado, hospede o `.exe` em outro lugar com link público `https://` (ex.: um link de compartilhamento do Google Drive ou do OneDrive) e use esse link. Só links `https://` são aceitos. O instalador não é assinado, então o Windows mostra o aviso do SmartScreen (o site explica o que clicar).

## App Android (.apk)

O site pode oferecer o **app Android de verdade** (um `.apk`) com o botão **Baixar o app Android**. Há dois jeitos de gerar o arquivo:

- **App nativo (recomendado): `android/`.** É um app que abre o site e ainda **transmite a tela do celular** para a chamada (o navegador do Android não consegue). Você gera o `.apk` com o Android Studio: passo a passo em `android/README.md`. Neste caminho você **não precisa** de `ANDROID_PACKAGE` nem de `ANDROID_SHA256_FINGERPRINTS`.
- **Só o site em tela cheia (PWABuilder).** Gera um `.apk` sem Android Studio, mas ele é o próprio Chrome: **não transmite tela**. Passos: pwabuilder.com, cole o endereço do site, **Package for stores**, **Android**, chave nova. Do `.zip` use o `.apk`, o `package_name` e o `sha256_cert_fingerprints` do `assetlinks.json` (guarde o `.zip` inteiro, a chave é necessária para atualizar).

Há ainda um terceiro, **opcional**: uma **TWA** para a Play Store (o site em tela cheia, sem código nativo, com Web Push do Chrome; **sem** compartilhar tela). Veja `twa/README.md`. Para o app nativo na Play Store gere o `.aab` (`./gradlew bundleRelease`, com a sua chave em `android/keystore.properties`) ou use o GitHub Actions **"Android app"** (`.github/workflows/android.yml`, segredos `GOOGLE_SERVICES_JSON_BASE64`, `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`).

Depois de gerar o arquivo, em qualquer dos dois jeitos:

1. Renomeie o `.apk` para `Sirius-call.apk` e anexe na Release do GitHub, junto com o `.exe`. O link `.../releases/latest/download/...` só enxerga a Release mais recente, então **anexe os dois arquivos em toda Release nova**.
2. No Render, em **Environment**, crie `ANDROID_DOWNLOAD_URL` = `https://github.com/SEU-USUARIO/SEU-REPOSITORIO/releases/latest/download/Sirius-call.apk`.
3. (Só para o `.apk` do PWABuilder) crie também `ANDROID_PACKAGE` e `ANDROID_SHA256_FINGERPRINTS` com os valores do `assetlinks.json`; o servidor publica `/.well-known/assetlinks.json` e o app abre sem barra de endereço.

No celular, o botão **Baixar o app Android** aparece na tela de entrada e em **Configurações → Aplicativo**. Ao abrir o arquivo, o Android pede para permitir instalar apps vindos do navegador (uma vez) e o Play Protect pode avisar que o app não é conhecido: escolha **Instalar assim mesmo**. Como no Windows, o repositório precisa ser público (ou use outro link `https://` público).

## Logs, métricas e avisos de erro (opcional)

Tudo isto funciona **sem instalar nada** e sem custo. Sem as variáveis abaixo, o app roda igual: só ganha logs melhores.

| Variável | O que faz |
|---|---|
| `LOG_LEVEL` | `debug`, `info` (padrão), `warn` ou `error`. |
| `LOG_FORMAT` | `json` (padrão em produção): cada linha do log é um JSON com `time`, `level`, `msg` e `requestId`, pronto para o Render, o Grafana Loki ou o Datadog. `pretty` (padrão no PC): legível. |
| `METRICS_TOKEN` | 16+ caracteres. Liga o `GET /metrics` (formato Prometheus). Só abre com `Authorization: Bearer <o token>`; sem a variável a rota não existe (404). |
| `ERROR_WEBHOOK_URL` | Endereço `https` de um webhook do **Discord** (Servidor → Integrações → Webhooks) ou do **Slack**. Cada erro do servidor vira uma mensagem curta (no máximo 1 igual por minuto e 10 por hora). Nunca leva dados de pessoas, e segredos são tirados do texto. |

- Todo pedido recebe um `X-Request-Id` (se o navegador mandar um simples, ele é mantido). O mesmo id aparece nas linhas de log daquele pedido e no aviso de erro: dá para achar o que aconteceu com um único id.
- O log de acesso guarda só método, **nome da rota** (`/api/chat/:canal/messages`, nunca o valor do id), status e tempo. Sem IP, sem corpo, sem cabeçalhos.
- `GET /healthz` (o processo está vivo) e `GET /readyz` (banco responde e o servidor não está encerrando; 503 se não). No Render, use `/readyz` em *Health Check Path*.
- Métricas: pedidos por rota e status, tempo de resposta (histograma), pedidos em andamento, conexões de tempo real, erros por tipo, memória, CPU e atraso do laço de eventos.
- Na pasta `observability/` há um `prometheus.yml` e um `alerts.yml` de exemplo e o `grafana-dashboard.json` (Grafana → Dashboards → Import). O Grafana Cloud tem plano gratuito que aceita as métricas e os logs.
- Erro que escapou de tudo: promessa recusada é registrada e o servidor segue; exceção não tratada é registrada, termina as gravações e o servidor reinicia sozinho (o Render faz isso).
- **Sentry e OpenTelemetry**: não estão incluídos, porque exigem instalar bibliotecas. O `ERROR_WEBHOOK_URL` cobre o essencial (saber na hora que algo quebrou). Se quiser o Sentry depois, o ponto único para ligá-lo é `reportError` em `server/src/observability/alerts.ts`.

## Webhooks de entrada (avisos de outros serviços no chat)

Não precisa de variável nem de configuração no Render. Quem é Comandante abre **Editar constelação → Webhooks**, escolhe o canal, dá um nome e clica em **Criar**. O endereço aparece **uma vez** (`https://sirius-call.onrender.com/api/webhooks/<id>/<token>`): copie e cole no outro serviço. Perdeu? Use "Gerar token novo" (o antigo para de valer na hora).

Teste de fora (troque o endereço):

```
curl -X POST "https://sirius-call.onrender.com/api/webhooks/<id>/<token>" \
  -H "Content-Type: application/json" \
  -d '{"content":"Deploy concluído ✅","username":"Render"}'
```

A mensagem aparece no canal como "Render [bot]". Limites: 10 mensagens por minuto por webhook, 10 webhooks por canal e 25 por constelação, texto de até 2000 caracteres. Endereço errado (20 vezes em 5 minutos, por IP) bloqueia o IP por um tempo. Webhook não menciona @todos nem cargos; quem modera pode apagar as mensagens dele. O token nunca fica gravado (só o hash) e some de qualquer log.

## Enquetes e lembretes (/enquete e /lembrar)

Não precisa de variável nem de configuração. As enquetes ficam no banco junto das mensagens do canal e os lembretes no próprio banco (`reminders`); um vigia no servidor confere a cada 10 segundos.

- **Render gratuito dorme** depois de uns 15 minutos sem uso. Se um lembrete vencer enquanto o servidor dorme, ele dispara assim que o servidor acordar e vai marcado "(atrasado)"; o que não puder ser entregue é tentado de novo a cada minuto por até 24 horas. Para lembretes pontuais, o plano pago (ou um ping de fora, como o UptimeRobot em `/healthz`) resolve.
- Com o app fechado o lembrete usa o mesmo caminho do aviso de mensagem (Web Push/VAPID, FCM, APNs): se o aviso com o app fechado já funciona para você, o lembrete também funciona.
- Horário: Brasília fixo (UTC-3). Lembretes ignoram "Não perturbar".

### Eventos (/evento) e soundboard

Também sem variável e sem migração. Os eventos ficam em `events` no banco e um vigia (a cada 30 s) manda "começa em 15 min" e "começou" a quem respondeu Vou ou Talvez, pelo mesmo caminho dos lembretes (cartão ao vivo ou push). Diferente do lembrete pessoal, o aviso de evento **não é refeito** se ninguém o receber, e se o servidor do Render gratuito estiver dormindo e acordar mais de 30 minutos depois do início, ele não avisa. O soundboard vai só pelo canal de dados do LiveKit: nada a configurar no servidor. Os sons gravados são arquivos estáticos em `client/public/soundboard/` (`<id>.mp3` ou `.ogg`, até 5,2 s e 512 KB cada, os 27 sons de conquista já pesam cerca de 1,7 MB no total; mantenha o total abaixo de uns 6 MB): entram no commit e o Render os entrega junto com o site, sem variável nem migração. Antes do commit rode `npm run check:soundboard`. Sem o arquivo de um som básico, o app toca a versão sintetizada; os 27 sons de conquista não têm versão sintetizada, então o arquivo é obrigatório (o `check:soundboard` reprova se faltar). Os sons de conquista não precisam de configuração: o servidor grava as conquistas `s-...` no mesmo campo das outras conquistas da conta, sem migração.

## Se algo der errado

| Sintoma | Causa provável |
|---|---|
| Câmera ou microfone não pedem permissão | A página não está em `https://` |
| Contas sumiram depois de um deploy | Falta `DATABASE_URL` (o disco gratuito do Render é apagado); veja "Contas e onde elas ficam guardadas" |
| Servidor não sobe e o log diz "Não consegui usar o banco" | `DATABASE_URL` errada, copiada pela metade ou senha do banco trocada; copie de novo do painel do Neon |
| Link de convite abre mas diz "inválido ou expirou" | O convite venceu, foi revogado ou esgotou os usos; o dono cria outro. O link usa o endereço do site em que o dono estava, então gere-o já no endereço público |
| "Esqueci minha senha" diz que enviou, mas nada chega | Sem `RESEND_API_KEY`/`MAIL_FROM` o código só aparece no **log do servidor**; ou o domínio do `MAIL_FROM` não está verificado no Resend (o log mostra o erro, sem a chave). Olhe também a caixa de spam |
| "Muitas tentativas" | Limite de segurança do login/cadastro; espere alguns minutos |
| App desktop mostra "Não consegui abrir…" | Servidor fora do ar (o Render gratuito demora ~1 min para acordar) ou sem internet; use Alt → Sirius-call → Trocar servidor |
| Página em branco ao abrir o endereço | O build não foi feito: rode `npm run build` antes de `npm start` |
| Entra na sala mas não vê nem ouve ninguém | Rede da empresa ou da escola bloqueando WebRTC; teste com outra rede |
