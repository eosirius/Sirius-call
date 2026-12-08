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
   - `DATA_DIR` (opcional, só vale sem `DATABASE_URL`, se tiver um disco persistente)
5. Clique em **Create Web Service**. Quando terminar, o Render mostra um endereço `https://nome.onrender.com`.

Observações:
- Nos planos gratuitos de hospedagem o serviço costuma "dormir" depois de um tempo sem uso, e o primeiro acesso demora um pouco para acordar. Confira as condições atuais do plano no site do Render.
- O LiveKit Cloud também tem limites no plano gratuito. Confira em https://livekit.io/pricing se o uso do grupo cabe.
- Não é preciso configurar `PORT` nem `CLIENT_ORIGIN` no Render: o site e a API ficam no mesmo endereço.

---

## App desktop para os amigos

Depois que o servidor estiver no ar (Caminho A ou B), dá para gerar o instalador do app desktop: veja "App desktop (Electron)" no README. Preencha `siriusDefaultServer` em `desktop/package.json` com o endereço público (`https://...`) antes de rodar `npm run desktop:dist`, e mande o `.exe` de `desktop/release/` para os amigos. O deploy no Render **não** inclui nem compila o Electron.

## Se algo der errado

| Sintoma | Causa provável |
|---|---|
| Câmera ou microfone não pedem permissão | A página não está em `https://` |
| "Código de acesso incorreto" | O código digitado difere do `ACCESS_CODE` do servidor (só vale para criar conta e convidado) |
| Contas sumiram depois de um deploy | Falta `DATABASE_URL` (o disco gratuito do Render é apagado); veja "Contas e onde elas ficam guardadas" |
| Servidor não sobe e o log diz "Não consegui usar o banco" | `DATABASE_URL` errada, copiada pela metade ou senha do banco trocada; copie de novo do painel do Neon |
| Link de convite abre mas diz "inválido ou expirou" | O convite venceu, foi revogado ou esgotou os usos; o dono cria outro. O link usa o endereço do site em que o dono estava, então gere-o já no endereço público |
| "Muitas tentativas" | Limite de segurança do login/cadastro; espere alguns minutos |
| App desktop mostra "Não consegui abrir…" | Servidor fora do ar (o Render gratuito demora ~1 min para acordar) ou sem internet; use Alt → Sirius-call → Trocar servidor |
| Página em branco ao abrir o endereço | O build não foi feito: rode `npm run build` antes de `npm start` |
| Entra na sala mas não vê nem ouve ninguém | Rede da empresa ou da escola bloqueando WebRTC; teste com outra rede |
