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

As contas, os grupos e os canais (senhas protegidas com scrypt, nunca em texto puro) e as sessões ficam num arquivo `db.json` dentro de `server/data/` (ou da pasta indicada em `DATA_DIR`). Esse arquivo não vai para o GitHub.

**Atenção no Render gratuito:** o disco é apagado a cada deploy e quando o serviço reinicia, então **as contas e os grupos somem**. Para um grupo de amigos testando funciona, mas as pessoas precisariam se cadastrar de novo. Opções quando isso incomodar: um disco persistente pago do Render (aponte `DATA_DIR` para ele) ou trocar o armazenamento por um banco gratuito. A troca é simples porque o resto do servidor só usa `server/src/storage/`.

As **fotos de perfil** ficam na subpasta `avatars/` da mesma pasta de dados e seguem a mesma regra: no disco gratuito do Render elas somem junto com as contas (os bonecos de Órion não dependem de arquivo, então ficam).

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
   - `DATA_DIR` (opcional, só se tiver um disco persistente)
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
| Contas sumiram depois de um deploy | Disco do Render gratuito é apagado; veja "Contas e onde elas ficam guardadas" |
| Link de convite abre mas diz "inválido ou expirou" | O convite venceu, foi revogado ou esgotou os usos; o dono cria outro. O link usa o endereço do site em que o dono estava, então gere-o já no endereço público |
| "Muitas tentativas" | Limite de segurança do login/cadastro; espere alguns minutos |
| App desktop mostra "Não consegui abrir…" | Servidor fora do ar (o Render gratuito demora ~1 min para acordar) ou sem internet; use Alt → Sirius-call → Trocar servidor |
| Página em branco ao abrir o endereço | O build não foi feito: rode `npm run build` antes de `npm start` |
| Entra na sala mas não vê nem ouve ninguém | Rede da empresa ou da escola bloqueando WebRTC; teste com outra rede |
