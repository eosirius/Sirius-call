# Como colocar o Sirius-call no ar para os amigos

Câmera, microfone e compartilhamento de tela só funcionam em páginas **HTTPS** (ou em `localhost`). Por isso, para os amigos entrarem, o endereço precisa ter `https://`. Os dois caminhos abaixo entregam isso.

O LiveKit Cloud já cuida de todo o áudio e vídeo. O seu servidor só entrega o site e gera as senhas de entrada nas salas, então é leve.

---

## Antes de tudo: crie um código de cadastro

Publicar na internet deixa o endereço aberto para qualquer pessoa que o encontrar, e cada pessoa que entra consome o uso do seu LiveKit Cloud. Para evitar isso, defina um código no `server/.env`:

```
ACCESS_CODE=uma-senha-que-so-os-amigos-sabem
```

Com isso, **criar conta** e **entrar como convidado** passam a pedir o código. Quem já tem conta entra só com usuário e senha, e todas as rotas de sala exigem estar logado. Se deixar vazio, qualquer pessoa pode criar conta.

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
   Ele mostra um endereço parecido com `https://algo-aleatorio.trycloudflare.com`. Mande esse link e o código de acesso para os amigos.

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
   - `ACCESS_CODE`
   - `TRUST_PROXY` com o valor `1`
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

## App desktop para os amigos

Depois que o servidor estiver no ar (Caminho A ou B), dá para gerar o instalador do app desktop: veja "App desktop (Electron)" no README. Preencha `siriusDefaultServer` em `desktop/package.json` com o endereço público (`https://...`) antes de rodar `npm run desktop:dist`, e mande o `.exe` de `desktop/release/` para os amigos. O deploy no Render **não** inclui nem compila o Electron.

## Botão de baixar o app no site

O site pode oferecer, na tela de entrada e em **Configurações → Aplicativo**, o botão **Baixar para Windows** (no computador) e **Instalar no celular** (no Android). O segundo não precisa de nada: funciona sozinho depois do deploy. O primeiro precisa que você diga ao servidor onde está o instalador:

1. Gere o instalador no seu computador: `npm run desktop:dist` (antes, preencha `siriusDefaultServer` em `desktop/package.json`). O arquivo sai em `desktop/release/Sirius-call-Setup-0.1.0.exe`.
2. No GitHub, abra o repositório → **Releases → Draft a new release**, crie uma versão (ex.: `v0.1.0`) e **anexe o `.exe`**. **Renomeie o arquivo para `Sirius-call-Setup.exe` antes de anexar**: assim o link abaixo continua valendo nas versões seguintes.
3. No Render, em **Environment**, crie `DESKTOP_DOWNLOAD_URL` com o valor `https://github.com/SEU-USUARIO/SEU-REPOSITORIO/releases/latest/download/Sirius-call-Setup.exe` e salve (o Render reinicia o serviço).
4. Abra o site: o botão **Baixar para Windows** aparece para quem acessa pelo computador. Sem a variável, o botão simplesmente não aparece.

Atenção: o repositório precisa ser **público** para os amigos baixarem sem entrar no GitHub (arquivos de Release de repositório privado exigem login). Se o seu for privado, hospede o `.exe` em outro lugar com link público `https://` (ex.: um link de compartilhamento do Google Drive ou do OneDrive) e use esse link. Só links `https://` são aceitos. O instalador não é assinado, então o Windows mostra o aviso do SmartScreen (o site explica o que clicar).

## App Android (.apk)

Além do atalho do navegador, o site pode oferecer o **app Android de verdade** (um `.apk`): ele abre o Sirius-call em tela cheia, com ícone próprio, e usa sempre a versão atual do site (não precisa gerar outro `.apk` a cada mudança). Você gera o arquivo uma vez, de graça, e não precisa de Android Studio:

1. Abra **pwabuilder.com**, cole o endereço do site (`https://sirius-call.onrender.com`) e clique em **Start**. Quando o relatório aparecer, clique em **Package for stores** e escolha **Android**.
2. Nas opções, deixe o **Package ID** sugerido (ou use algo como `com.onrender.sirius_call`), o nome **Sirius-call** e a versão `1.0.0`. Em **Signing key**, escolha **Create new** (o PWABuilder cria a chave por você) e gere o pacote. (Os nomes dos botões podem variar um pouco; o resultado é um `.zip`.)
3. Dentro do `.zip` há o `.apk` (algo como `app-release-signed.apk`), um arquivo de chave (`signing.keystore`), um `signing-key-info.txt` com a senha e um `assetlinks.json`. **Guarde o `.zip` inteiro num lugar seguro e nunca o publique**: sem a chave você não consegue lançar atualizações do app com a mesma assinatura.
4. Renomeie o `.apk` para `Sirius-call.apk` e anexe na mesma Release do GitHub do instalador do Windows. Como o link `.../releases/latest/download/...` só enxerga a Release mais recente, **anexe os dois arquivos (`.exe` e `.apk`) em toda Release nova**.
5. No Render, em **Environment**, crie:
   - `ANDROID_DOWNLOAD_URL` = `https://github.com/SEU-USUARIO/SEU-REPOSITORIO/releases/latest/download/Sirius-call.apk`
   - `ANDROID_PACKAGE` = o `package_name` que está no `assetlinks.json` do `.zip`
   - `ANDROID_SHA256_FINGERPRINTS` = o valor de `sha256_cert_fingerprints` do mesmo arquivo (`AA:BB:...`; vários, se houver, separados por vírgula)
6. Depois do deploy, confira `https://sirius-call.onrender.com/.well-known/assetlinks.json`: deve mostrar o pacote e a impressão digital. Esse arquivo é o que faz o Android esconder a barra de endereço dentro do app. Sem as duas últimas variáveis tudo funciona, só aparece uma barra de endereço no topo do app.

No celular, o botão **Baixar o app Android** aparece na tela de entrada e em **Configurações → Aplicativo**. Ao abrir o arquivo, o Android pede para permitir instalar apps vindos do navegador (uma vez) e o Play Protect pode avisar que o app não é conhecido: escolha **Instalar assim mesmo**. Como no Windows, o repositório precisa ser público (ou use outro link `https://` público).

## Se algo der errado

| Sintoma | Causa provável |
|---|---|
| Câmera ou microfone não pedem permissão | A página não está em `https://` |
| "Código de acesso incorreto" | O código digitado difere do `ACCESS_CODE` do servidor (só vale para criar conta e convidado) |
| Contas sumiram depois de um deploy | Falta `DATABASE_URL` (o disco gratuito do Render é apagado); veja "Contas e onde elas ficam guardadas" |
| Servidor não sobe e o log diz "Não consegui usar o banco" | `DATABASE_URL` errada, copiada pela metade ou senha do banco trocada; copie de novo do painel do Neon |
| Link de convite abre mas diz "inválido ou expirou" | O convite venceu, foi revogado ou esgotou os usos; o dono cria outro. O link usa o endereço do site em que o dono estava, então gere-o já no endereço público |
| "Esqueci minha senha" diz que enviou, mas nada chega | Sem `RESEND_API_KEY`/`MAIL_FROM` o código só aparece no **log do servidor**; ou o domínio do `MAIL_FROM` não está verificado no Resend (o log mostra o erro, sem a chave). Olhe também a caixa de spam |
| "Muitas tentativas" | Limite de segurança do login/cadastro; espere alguns minutos |
| App desktop mostra "Não consegui abrir…" | Servidor fora do ar (o Render gratuito demora ~1 min para acordar) ou sem internet; use Alt → Sirius-call → Trocar servidor |
| Página em branco ao abrir o endereço | O build não foi feito: rode `npm run build` antes de `npm start` |
| Entra na sala mas não vê nem ouve ninguém | Rede da empresa ou da escola bloqueando WebRTC; teste com outra rede |
