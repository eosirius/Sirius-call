# Sirius-call

Chamadas de voz e vídeo com compartilhamento de tela para um grupo de amigos. Feito com React, Node.js e LiveKit.

## Pré-requisitos
- Node.js 20 ou mais novo
- Uma conta gratuita no LiveKit Cloud (https://cloud.livekit.io)

## Configuração

1. Crie um projeto no LiveKit Cloud. Em **Settings > Keys**, crie uma chave de API e anote:
   - a **URL** do projeto (começa com `wss://`)
   - a **API Key**
   - o **API Secret**
2. Copie o arquivo de exemplo e preencha:
   ```
   cp server/.env.example server/.env
   ```
3. Instale as dependências na raiz:
   ```
   npm install
   ```
4. Rode tudo:
   ```
   npm run dev
   ```
   - Server: http://localhost:3001 (teste em `/api/health`)
   - Client: http://localhost:5173

## Publicar para os amigos

Veja o [DEPLOY.md](DEPLOY.md). Resumo: `npm run build` e depois `npm start` servem o site e a API juntos na porta 3001.

## Contas e convidados

- **Conta:** usuário (de 4 a 24 caracteres: letras, números, `.`, `-` e `_`) e senha (de 8 a 128 caracteres, com **pelo menos 1 número**). Fica salva no servidor, a sessão dura 30 dias. Contas antigas com nome de 3 letras continuam entrando normalmente.
- **Trocar o nome:** Configurações > Conta > Nome de usuário. Pede a senha atual, só dá para trocar **uma vez a cada 72 horas** (o servidor guarda a data da última troca em `nameChangedAt` e informa quando a próxima será possível). Sessões abertas, chat e chamadas em andamento passam a mostrar o nome novo.
- **E-mail e celular (opcionais):** em Configurações > Conta a pessoa pode vincular um e-mail e/ou um celular (confirmados por um código), trocar a senha (com a atual ou por código) e, na tela de entrada, usar o "Esqueci minha senha". Veja a configuração de envio em [DEPLOY.md](DEPLOY.md).
- **Convidado:** só um nome temporário, sessão de 12 horas. Pode entrar em grupos por convite e participar das chamadas, mas não cria grupos nem convites. Ao sair ou expirar a sessão, perde a vaga nos grupos.
- Criar conta e entrar como convidado não pedem código de acesso (há só um limite de tentativas por IP). Para trazer amigos, use os **links de convite** das constelações.

## Grupos e canais de voz

- Uma **conta** cria grupos (até 10) e, dentro deles, canais de voz (até 20 por grupo). Todo grupo nasce com o canal "Geral".
- Na lista de cada canal aparece **quem está conectado** agora. A lista atualiza a cada 5 segundos, e o servidor consulta o LiveKit no máximo uma vez a cada 3 segundos, não importa quantas pessoas estejam com o app aberto.
- O **Comandante** (dono) apaga canais e o grupo; Comandante e **Oficiais** criam canais (veja "Cargos e hierarquia"). Apagar um canal ou grupo desconecta quem estava dentro.
- **Apelido por constelação:** menu da constelação > "Apelido nesta constelação" (só contas). É um nome só seu naquela constelação (1 a 24 caracteres), independente do nome da conta e dos apelidos em outras constelações; vale na lista de membros (com o nome da conta ao lado, para ninguém se passar por outra pessoa), no chat e nas chamadas dos canais dela. Fica em `GroupRecord.nicknames` (por membro); sem apelido, vale o nome da conta. Sair ou ser removido apaga o apelido.
- Só **membros** veem e entram nos canais de um grupo. Os convites (veja abaixo) são o jeito de virar membro.
- **Salas rápidas** continuam existindo: qualquer pessoa logada, inclusive convidado, entra digitando o nome da sala.
- Os canais de grupo usam nomes internos que ninguém consegue digitar numa sala rápida, e não aparecem na lista pública de salas.

## Temas e aparência

Configurações → **Aparência** (ou Ctrl+K → "Aparência e temas") troca as cores do app inteiro na hora, com uma transição suave de ~0,4 s (sem transição para quem pediu "menos movimento" no sistema). A escolha fica salva **neste navegador (ou app)** e vale também na próxima vez; outras abas abertas acompanham.

| Tema | Como é |
| --- | --- |
| **Escuro** | Preto e grafite com um toque de violeta, destaque lilás-branco, alto contraste e poucas luzes. Tem **fundo desenhado**, à escolha: **Buraco negro** (com disco de luz e anel de lente gravitacional) ou **Via Láctea**. O fundo é um SVG parado (sem animação) atrás de tudo e aparece através dos painéis translúcidos. |
| **Azul (padrão)** | A identidade espacial original, em azul-marinho e azul elétrico, com detalhes em ciano e roxo. Os valores são exatamente os de antes dos temas. **Fundo especial:** a estrela Sirius com o Cão Maior e uma **chuva de meteoros** (riscos azul-claros e brancos que cruzam o céu). |
| **Nebulosa** | Vinho e vermelho escuro com rosa neon e magenta, textos claros rosados para manter a leitura. **Fundo especial:** nuvens de gás rosa e magenta com pilares de poeira, que **se movem devagar**. |

- Como funciona: cada tema é uma lista de variáveis CSS em `client/src/styles/themes.css` (`[data-theme="escuro|azul|nebulosa"]`). `tailwind.config.js` lê essas variáveis, então todas as classes (`bg-surface-700`, `text-gray-400`, `bg-accent/20`...) mudam de tema sozinhas. Para criar um tema novo: copie um bloco de `themes.css`, acrescente o id em `lib/theme/themes.ts` e escreva o nome e a descrição.
- Chaves no navegador: `discord-lite:theme` (só existe se não for o Azul) e `discord-lite:theme-backdrop` (só se não for o buraco negro). Um script curto no `index.html` aplica o tema salvo antes do primeiro desenho, sem piscar. Sem armazenamento no navegador, vale o Azul.
- **Eventos galácticos animados** (meteoros no Azul, gás na Nebulosa): `components/theme/Meteors.tsx` e `NebulaBackdrop.tsx`, só `transform`/`opacity` (nada de filtro). Usam a classe `.sky-anim`, que o modo desempenho (durante a transmissão de tela), "menos movimento" nas configurações e `prefers-reduced-motion` desligam. As prévias em Configurações > Aparência e na escolha de tema rodam as mesmas animações.
- **Animar mesmo com o sistema pedindo menos movimento**: em Configurações > Aparência. Máquinas com as animações do Windows desligadas (comum em máquina virtual/área remota) fazem o navegador informar `prefers-reduced-motion` e tudo fica parado. Ligando a opção (`discord-lite:force-motion`, `<html data-motion-force="on">`) o CSS ignora só essa preferência do sistema; "Reduzir animações dos banners" e o modo desempenho continuam valendo. O aviso com o botão "Animar mesmo assim" aparece só ao abrir a prévia de um banner (`settings/PreviewDialog.tsx`) quando o único motivo de estar parado é o sistema. Prévias de tema (`.sky-preview`) sempre animam.
- Nada de servidor: o tema não é guardado na conta. Banners, molduras, selos e os bonecos têm as próprias cores e não mudam com o tema.

## Perfil e avatares

- Todo mundo (conta ou convidado) pode escolher um dos **11 bonecos**, todos em **estilo anime**, em duas abas: **Feminino** (Rigel, Bellatrix, Alnilam, Alnitak, Mintaka e Saiph) e **Masculino** (Betelgeuse, Meissa, Hatysa, Tabit e a **Estrela escura**, `escura`: rapaz de cabelo e jaqueta pretos, aro violeta e um buraco negro às costas). Quem já tinha um boneco continua com ele (só o desenho mudou).
- **Contas** também podem enviar uma **foto de perfil**. O app recorta um quadrado do centro, reduz para 160 px e recodifica em WebP (ou JPEG), então a foto fica com poucos KB. O servidor só aceita JPEG/WebP de até 64 KB, confere os bytes do arquivo e limita a 20 trocas por hora. Convidados usam só os bonecos (assim nada fica guardado de quem some em 12 horas).
- Para trocar: clique no seu nome no rodapé, ou abra Configurações → **Perfil**. Lá também dá para **remover** o avatar (volta a mostrar a inicial) ou voltar a um boneco. Na tela de entrada, criar conta e convidado têm uma escolha opcional de boneco.
- O avatar aparece no rodapé, na lista de quem está em cada canal, na lista da sala rápida e no quadro da chamada quando a câmera está desligada. Quem troca de avatar durante uma chamada é atualizado ao vivo para todos.
- Como funciona: o avatar é um texto curto (`p:rigel` ou `u:<chave da foto>`) guardado na conta (ou na sessão do convidado) e enviado aos outros pelo "metadata" do participante no LiveKit, que só o servidor define. As fotos ficam no Postgres (com `DATABASE_URL`) ou em `DATA_DIR/avatars/` e são servidas em `/api/avatars/<chave>` (pública, nome aleatório que muda a cada troca, guardada para sempre pelo navegador). Fotos que nenhuma conta usa mais são apagadas sozinhas.

### Banners e prêmios por tempo de conta

- Em Configurações → **Perfil** há o **banner** do cartão de perfil: **sua própria foto** (recortada e reduzida no navegador), 8 cenas do céu livres (Andrômeda, Nebulosa da Carina, Nebulosa de Órion, Sirius, Vega, Plêiades, Via Láctea, Cometa Halley) e **prêmios** que abrem conforme a idade da conta: **3 dias**, **7 dias** e depois **um por mês, de 1 mês até 1 ano** (mês = 30 dias; o de 1 ano, aos 365 dias, é o último).
- Os banners de 3 e 7 dias são calmos (estáticos). Os de **1 mês a 1 ano** têm movimento leve em SVG/CSS que cresce a cada mês: planeta com lua, cometa, aurora, nebulosa, galáxia espiral, pulsar, chuva de meteoros, buraco negro, eclipse, portal, quasar e, no de 1 ano, uma supernova dourada com a vibração mais forte. Cada um traz uma estrelinha por mês completado.
- **Molduras de avatar** (aparecem na chamada, na Tripulação, no chat e no cartão de perfil): a 1ª aos **7 dias** (aro de prata, parada) e, a partir de **1 mês**, uma nova por mês até 1 ano, todas animadas e cada vez mais elaboradas (a de 1 ano, "Sirius", é a última). As animadas só se mexem em tamanhos grandes (tile da chamada, cartão, Tripulação); no histórico do chat ficam paradas.
- Configurações → **Coleção** lista tudo por marco de tempo: o que já abriu, o que falta (com dias restantes e barra de progresso) e deixa escolher o banner e a moldura em uso.
- **Prévia dos itens trancados**: banners, molduras e selos que ainda não abriram aparecem nítidos na Coleção e no Perfil, só com uma etiqueta de cadeado (dias que faltam ou "conquista"). O botão de ampliar (ou tocar no item trancado) abre a **prévia**: o item aplicado ao seu perfil, em movimento (respeita "reduzir animações", o modo desempenho e o `prefers-reduced-motion`; nesses casos a prévia avisa que aparece parada), com o requisito e o botão "Usar no perfil" se já for seu.
- **Conquistas**: além do tempo de conta, a Coleção tem 12 conquistas de uso e de temporada, cada uma com requisito, barra de progresso, prazo (quando há) e o que entrega (banner, moldura ou **selo**, o título que aparece ao lado do nome no cartão, na lista de membros e no chat). Metas de uso: tempo em chamada (1 h, 10 h, 50 h), transmitindo (10 min, 5 h), assistindo (5 h), mensagens (100, 1.000) e dias de uso (7, 30). Temporada: **Pioneiros 2026** (3 h em chamada até 31/12/2026) e **Réveillon 2026** (estar numa chamada na virada, 23:30 a 00:30 de Brasília). Quem conquista, guarda para sempre; só contas ganham conquistas.
- **Avatares de conquista (recompensas)**: seis rapazes de anime de ação, de cabelo curto, em ilustração 2D (imagens WebP em `client/src/assets/avatars/`), cada um com o anel e a aura cósmica na cor da conquista que o abre. Ficam na aba **Conquistas** do seletor de avatar (Configurações → Perfil), em cinza e com cadeado ("🔒 Desbloqueia com a conquista: ...") até a conta ganhar a conquista; ao ganhar, abrem sozinhos, na hora. O servidor confere a posse ao salvar (403 se faltar) e na leitura. Convidados e o cadastro só usam os bonecos livres.

  | Avatar | Conquista que abre |
  |---|---|
  | `campeao` Campeão Cósmico (vermelho) | Rádio Sirius (50 h em chamadas) |
  | `lenda` Lenda da Constelação (dourado) | Constância (30 dias de uso) |
  | `mestre` Mestre da Transmissão (verde) | Sinal Forte (5 h transmitindo) |
  | `comandante` Comandante da Frota (azul-elétrico) | Papo de Constelação (10 h em chamadas) |
  | `sombra` Sombra do Vazio (violeta) | Tagarela (100 mensagens) |
  | `guardiao` Guardião Eterno (prata) | todas as 10 conquistas de uso (as de temporada não entram) |

  Para trocar a conquista de um avatar, edite só a linha dele em `AVATAR_REWARDS` (`server/src/profile/avatarRewards.ts`).
- A atividade é medida **pelo servidor** (a cada minuto, a partir do estado do LiveKit): chamada só conta numa sala com pelo menos duas pessoas diferentes, transmitir só com a tela no ar, assistir só com alguém transmitindo na sua sala (o app avisa a cada minuto e o servidor confere). Duas abas da mesma pessoa não dobram o tempo. Os números **começam do deploy** desta versão; não há como recuperar o passado.
- Para criar uma nova temporada: acrescente uma entrada em `ACHIEVEMENTS` (`server/src/profile/achievements.ts`) com `window` (use `brt(ano, mês, dia, hora, minuto)`), as recompensas e, se for um item novo, o id em `banners.ts`/`frames.ts`/`badges.ts` e a arte no cliente. O servidor confere o catálogo ao subir e avisa no log se algo não bate.
- Quem já tinha um banner removido nesta versão não perde nada: **31 dias** vira **1 mês** e os de **1 a 7 anos** viram o de **1 ano** (se a conta ainda não tem 1 ano, fica sem banner até abrir).
- **Reduzir animações dos banners** (mesma aba) deixa tudo estático; vale também para os banners dos outros e fica salvo no navegador. Quem pede "menos movimento" no sistema já vê tudo parado.
- Banners são só para contas (convidados veem os dos outros, mas não escolhem). O banner aparece no cartão que abre ao clicar numa pessoa em **Tripulação**.
- Como funciona: banner e moldura são só ids (`sirius`, `m3`, `u:<chave>` da foto; `fm3`...) guardados na conta e enviados no metadata do participante junto com o avatar. O servidor confere a idade da conta ao escolher (`403` se ainda estiver trancado). Não há mudança de banco: os campos novos (`bannerPhoto`, `frame`) são opcionais na conta.

### Chat de texto

- Todo canal de uma constelação tem **voz e texto**. O ícone de balão ao lado do nome do canal (no alto) e nos cartões do início abre o chat sem entrar na chamada; dentro da chamada, o botão de balão no dock abre o chat ao lado da sala. Também dá para abrir pela busca (Ctrl+K → "Chat de ...").
- Dá para ler e escrever em outro canal **sem sair da chamada**: o chat toma o lugar da sala e o botão "Voltar à chamada" traz tudo de volta (microfone, fones e câmera continuam funcionando).
- Mensagens chegam em tempo real e ficam salvas no Postgres: as **500 mais recentes de cada canal** (as mais antigas são apagadas), com "Mostrar mensagens mais antigas" para o histórico. Cada mensagem tem até **2000 caracteres**; Enter envia, Shift+Enter quebra a linha; links http/https ficam clicáveis. Quem escreveu pode apagar a própria mensagem; Comandante e Oficiais também apagam as de quem tem nível menor. Há um limite de 8 mensagens a cada 10 segundos por pessoa.
- Convidados leem e escrevem nos grupos em que entraram por convite. Salas rápidas não têm chat. Apagar um canal ou grupo apaga as mensagens dele.
- O número vermelho mostra o que chegou nos canais enquanto o app estava aberto (ainda não guardamos "lido até aqui" no servidor, então ao reabrir o app a contagem começa do zero).
- Como funciona: o app mantém uma conexão HTTP aberta (SSE, `/api/chat/stream`) que recebe as mensagens novas dos seus grupos; se ela cair, reconecta sozinha e busca o que perdeu. Enviar é um `POST`. Sem Socket.io. A tabela `messages` é criada sozinha no próximo deploy; nada a configurar. Sem `DATABASE_URL` (modo local) as mensagens ficam em `server/data/messages.json`.

## Amigos, status e mensagens diretas

Só **contas** têm amigos (convidados não). Tudo fica no mesmo armazenamento do resto (arquivo local ou Postgres), sem migração.

- **Adicionar**: botão "Amigos" no dock (ou Ctrl+K → "Amigos"). Peça pelo **nome de usuário**, ou pelo cartão de alguém na Tripulação ("Adicionar amigo"). A outra pessoa aceita ou recusa em "Pedidos"; se os dois pedirem ao mesmo tempo, viram amigos na hora. Limites: 100 amigos, 20 pedidos enviados, 50 recebidos, 100 bloqueios; 15 pedidos por hora.
- **Status**: **Online** (app aberto), **Em chamada** ou **Offline**. Quem está em chamada num canal de um grupo **em que você também está** aparece com o nome do canal e um botão "Entrar"; em qualquer outro caso (salas rápidas, grupos que você não participa) só aparece "Em chamada". Cada pessoa pode ficar **Invisível**: os amigos a veem como offline.
- **Mensagens diretas**: clique num amigo (ou Ctrl+K → "Mensagem para ..."). É o mesmo chat dos canais (mesmas regras, limite de 500 mensagens, SSE em tempo real); o "canal" é `dm:<idA>:<idB>` e só os dois, **enquanto forem amigos**, leem e escrevem. Funciona no início e dentro da chamada (ao lado da sala). O número vermelho de não lidas é contado no servidor (inclusive o que chegou com o app fechado) e zera ao abrir a conversa.
- **Remover amigo** guarda o histórico, mas ele fica inacessível até vocês voltarem a ser amigos. **Bloquear** remove a amizade, impede pedidos e mensagens, e **não avisa** a outra pessoa; não esconde as mensagens dela nos grupos em comum.
- Ainda não há "ausente" automático nem chamada de voz direta.
- Como funciona: o app recebe o evento SSE `friends` (amizade, status ou mensagem direta mudou) e também consulta `/api/friends` a cada 5 s com a aba visível.

## Cargos e hierarquia

Cada constelação tem três cargos, guardados no próprio grupo (`moderatorIds`; grupos antigos funcionam sem migração: ninguém é Oficial até o Comandante promover):

| Cargo | Quem é | O que pode |
| --- | --- | --- |
| **Comandante** | Quem criou a constelação (só um) | Tudo: apagar a constelação e canais, promover e rebaixar Oficiais, **transferir o comando**, e o que o Oficial faz |
| **Oficial** | Contas escolhidas pelo Comandante (até 5) | Criar canais, criar e revogar convites, apagar mensagens, tirar Tripulantes da chamada, expulsá-los ou **bani-los** da constelação, ver os banidos e o **Registro** |
| **Tripulante** | Todos os outros, inclusive convidados | Entrar, conversar, escrever e apagar as próprias mensagens |

- **Regra de nível (sempre conferida no servidor):** ninguém expulsa, modera ou muda o cargo de quem tem nível **igual ou superior** ao seu, nem o de si mesmo. Na prática: Oficial não apaga mensagem de outro Oficial nem do Comandante; só revoga convites **que ele criou** (ou de quem já está abaixo dele); o Comandante apaga e expulsa qualquer um, menos a si mesmo.
- **Convidados** são sempre Tripulantes: não podem ser promovidos, e continuam sem criar grupos nem gerenciar nada. O Comandante não pode sair: antes **transfere o comando** (ou apaga a constelação).
- **Onde aparece:** a tag do cargo é um texto pequeno, sem fundo e sem animação: na lista da Tripulação (aba "Em chamada" e aba "Todos", só para Comandante e Oficial) e na linha de baixo do cartão de perfil (aí também o "Tripulante"). Fica separada dos selos de conquista e não mexe em banners, molduras, DMs nem no modo desempenho.
- **Gestão:** o painel da Tripulação tem a aba **Todos**, com todos os membros (em chamada ou não). Clicar numa pessoa abre o cartão; o Comandante vê "Tornar Oficial / Tirar cargo de Oficial" e quem tem permissão vê "Expulsar" (nas pessoas de nível menor).
- **Dois tipos de expulsão, separados** (as duas seguem a regra de nível acima):
  - **Tirar da chamada**: desconecta a pessoa da sala em que estiver (todas as abas dela). Ela **continua na constelação**, com o mesmo cargo, e pode entrar na chamada de novo quando quiser. Quem foi removido vê o aviso "Você foi removido da chamada por alguém da tripulação". Se a pessoa não está em nenhuma chamada da constelação, o servidor responde que não há o que fazer (`409`); se o servidor de chamadas não responde, avisa (`502`) em vez de dizer que deu certo. O botão aparece no cartão de quem está em chamada (aba "Em chamada") e na aba "Todos".
  - **Expulsar da constelação**: tira a pessoa do grupo na hora (ela perde o acesso aos canais e ao chat, perde o cargo e é desconectada da chamada, se estiver numa). Não é banimento: ela pode voltar com um convite válido, como Tripulante. Para impedir a volta, use o banimento (abaixo). Detalhe técnico: o token de acesso do LiveKit já emitido vale por até 6 h; o app não o reutiliza, mas um cliente modificado poderia reentrar na chamada nesse prazo.
- Como o app decide o que mostrar: `GET /api/groups` devolve `role`, `permissions` e `staff` (Comandante e Oficiais) de cada constelação; o app só esconde botões a partir disso, e toda ação é validada de novo no servidor (`server/src/groups/roles.ts`, o único lugar da matriz de permissões).

### Banimento, transferência de comando e Registro (Etapa 8)

- **Banir** (Comandante e Oficiais, mesma regra de nível, **só contas**; convidados só podem ser expulsos): faz tudo o que expulsar faz (sai da constelação, perde o cargo, é desconectado da chamada) e, além disso, **não consegue entrar de novo com convite enquanto estiver banido**: o servidor responde "Você foi banido desta constelação" e o convite **não gasta um uso**. O banimento vale só naquela constelação e só para aquela conta. Limite de 100 banidos por constelação.
- **Desbanir**: aba **Banidos** da Tripulação (Comandante e Oficiais). O Comandante desbane qualquer um; o Oficial desbane o que ele mesmo baniu ou o de quem hoje tem nível menor (se quem baniu saiu da constelação, vale como nível mais baixo). Desbanir **não traz a pessoa de volta**: só libera a volta com um convite válido.
- **Transferir o comando** (só o Comandante, na aba "Todos" → pessoa → "Transferir comando…"): o alvo precisa ser **membro com conta** (nunca convidado nem você mesmo) e não pode já ter 10 constelações. O app explica o que muda e só libera o botão quando você **digita o nome exato da constelação**; o servidor confere o mesmo texto e todas as regras. Numa única gravação o alvo vira Comandante e você passa a **Oficial** (ou **Tripulante**, se já houver 5 Oficiais). Os Oficiais continuam como estavam; se o alvo era Oficial, a vaga dele é liberada.
- **Registro** (aba **Registro** da Tripulação, só Comandante e Oficiais): frases como "Olga promoveu Mara a Oficial", com data e hora, da mais nova para a mais antiga, "Mostrar mais antigas" a cada 50. Registra: mudança de cargo, tirar da chamada (só quando alguém foi mesmo removido), expulsão, banimento, desbanimento, transferência de comando, criar e apagar canal, revogar o convite **de outra pessoa** e apagar a mensagem **de outra pessoa**. Ações negadas ou sobre si mesmo não entram. Os nomes ficam gravados como eram na hora (continuam legíveis se alguém sair ou trocar de nome). **Só as últimas 300 entradas** são guardadas por constelação (as mais antigas somem), e a entrada é gravada na mesma gravação da ação.
- Sem migração: `bans` e `audit` são campos opcionais do grupo (arquivo local e Postgres). Código em `server/src/groups/audit.ts` (registro) e `groups.ts` (`banMember`, `unbanMember`, `listBans`, `transferOwnership`).

## Convites

- O **Comandante ou um Oficial** abre o seletor de constelações no alto (ou usa Ctrl+K → "Convidar amigos") e cria um convite escolhendo a validade (1 hora, 1 dia, 7 dias ou sem validade) e o número de usos (ilimitado, 1, 5 ou 10). Até 10 convites ativos por grupo; um grupo tem no máximo 25 membros.
- Cada convite tem um **código de 8 letras e números** (ex.: `K7QM-3XPD`) e um **link** (`https://seu-site/?convite=K7QM3XPD`). Quem gerencia convites pode copiar os dois e **revogar** o convite (o Oficial só revoga os que criou).
- Quem recebe o link e ainda não tem login vê "Você foi convidado para o grupo X" na tela de entrada, cria a conta (ou entra como convidado) e já cai no grupo. Quem já tem login entra direto; quem tem só o código usa o seletor de constelações → **Nova constelação ou convite**.
- Convidados (sem conta) entram em grupos por convite, mas não criam grupos nem convites. Quem não é o Comandante pode **Sair da constelação** pelo mesmo seletor; o Comandante só pode apagar o grupo.
- Segurança: o código tem mais de 800 bilhões de combinações, a consulta é limitada por IP e o servidor responde igual para convite inexistente, expirado, revogado ou esgotado.
- No computador, a **barra lateral** à esquerda traz o seletor de **constelações**, uma coluna de ícones (início, tripulação, amigos, sala rápida, busca, configurações), as **Salas de Voz** (com quem está em cada uma) e os **Canais de Texto** (com mensagens não lidas); embaixo ficam seu avatar e nome. Na chamada, com o chat do canal aberto, o chat ocupa o meio e a chamada vai para um **painel à direita** (nome da sala, cronômetro, duas colunas de participantes e a lista "Participantes"). No celular o layout é o de antes: "horizonte" no alto e dock embaixo. O **dock flutuante** de controles (microfone, fones, câmera, tela, configurações e sair) continua embaixo da área principal. A área de conversa tem sempre fundo sólido, na cor do tema.
- **Ctrl+K** (Cmd+K no Mac) abre a busca: digite parte do nome de um canal, constelação ou ação (ex.: "jogos", "perfil", "convidar") e aperte Enter. Dá para trocar de canal sem tirar as mãos do teclado, inclusive dentro da chamada.
- O mesmo quadro aparece no lobby e dentro da chamada, então dá para trocar de canal, convidar ou entrar em outra constelação sem sair da chamada.
- Limitação conhecida: quem sai do grupo (ou é removido) continua na chamada atual até desligar; o token vale por 6 horas.

## Qualidade do microfone e ruído

Em **Configurações → Áudio e vídeo → Processamento do microfone**:

- **Cancelamento de eco**, **Supressão de ruído** e **Controle automático de volume**: os filtros do navegador (WebRTC), ligados por padrão. O microfone é pedido em **mono**, que é o que a voz precisa (metade dos dados e o formato que o filtro avançado espera).
- **Supressão de ruído avançada (RNNoise)**, ligada por padrão: uma rede neural pequena (a mesma ideia do Krisp do Discord, mas de código aberto) que roda **no seu computador** e corta teclado, ventilador, rua e vozes ao fundo. Nada é enviado para fora. Liga e desliga na hora, e a janela mostra se está "Ativo". Se não carregar (navegador sem AudioWorklet/WebAssembly, por exemplo), o microfone segue só com os filtros do navegador. O filtro (algumas centenas de KB) só é baixado quando está ligado.
- Dica: se a voz ficar "abafada", desligue a supressão de ruído do navegador e deixe só a avançada. Com fone, mantenha o cancelamento de eco ligado.

## Compartilhamento de tela em 60 fps

Além dos presets de 15 e 30 fps, há **Fluida (720p, 60 fps, até 4,5 Mbps)** e **Ultra (1080p, 60 fps, até 8 Mbps)**. Ambos usam o ajuste "movimento" com prioridade para manter os quadros por segundo (se faltar máquina ou rede, a nitidez cai, não a fluidez), uma só camada de vídeo (sem simulcast) e sem codificação de reserva, para não gastar CPU à toa. Ao escolher um preset de 60 fps, o codec passa de VP8 para **H.264**, que costuma usar a placa de vídeo; dá para voltar ao VP8 se quiser. Durante a transmissão, o botão de estatísticas mostra os fps reais, o bitrate e se o codificador está limitado por CPU ou rede.

Atenção no app desktop do Windows: com a opção "Sem borda amarela" ligada, **janelas** são capturadas pelo modo clássico, que pode não passar de ~30 fps em algumas máquinas. Para 60 fps de verdade, compartilhe a **tela inteira** (ou desmarque a opção no menu e aceite a borda amarela).

### Assistir, sair da transmissão e jogar transmitindo

- **Assistir e sair da transmissão**: por padrão, quando um amigo compartilha a tela aparece só um **cartão de aviso** ("Fulano está transmitindo a tela") com o botão **Assistir**; o vídeo e o áudio da tela só são baixados depois do clique. O botão **Sair da transmissão** (no canto da tela dele) para de receber e volta ao cartão, sem sair da chamada de voz. A escolha vale só até aquela transmissão acabar. Em **Configurações → Compartilhamento de tela** dá para trocar para **Assistir transmissões automaticamente** (o comportamento antigo; aí o botão de sair continua existindo). Ao entrar e ao sair de uma transmissão toca um som curto e discreto (some se os sons estiverem desligados ou você estiver ensurdecido).
- **Como "exigir clique" economiza internet de verdade**: nesse modo a sala é aberta sem assinatura automática do LiveKit (`autoSubscribe: false`), então a tela de ninguém chega antes do clique. Em troca, o app assina sozinho a voz e a câmera de todos (e confere a cada 4 s). Trocar a opção durante a chamada vale na hora, mas a economia total só começa na próxima vez que você entra numa sala. Se algum dia a voz de alguém não chegar, mude para "Assistir automaticamente" e entre de novo: volta ao caminho antigo, sem esse cuidado extra.
- **Cronômetro**: cada pessoa mostra há quanto tempo entrou na chamada (`12:34`, `1:02:03`), e o seu próprio tempo aparece no dock, embaixo do seu nome. Vem da hora de entrada informada pelo servidor do LiveKit, corrigida se o relógio do seu computador estiver errado.
- **Animações de entrada e saída** (janelas, menus, painéis laterais, troca de tela ao entrar, sair da conta ou da chamada, esqueletos de carregamento): suaves, só com transparência e deslocamento curto. Param sozinhas durante a transmissão de tela e quando o sistema pede menos movimento (a opção "Animar mesmo com o sistema pedindo menos movimento" em Aparência vale para elas também).
- **Modo desempenho**: enquanto você transmite, o app pausa as animações decorativas (banners e molduras animados, estrelinha de quem fala) para sobrar mais placa de vídeo para o jogo. Dá para desligar em **Configurações → Compartilhamento de tela**.
- **Estatísticas**: o botão de atividade ao lado do compartilhar tela mostra tamanho, FPS, taxa de envio, codec, se a codificação é por hardware, **tempo por quadro** e se o Chrome está limitando a qualidade. Um ponto âmbar aparece no botão quando a transmissão fica no limite da máquina ou da rede por duas leituras seguidas.
- **App desktop no Windows**: com um jogo em tela cheia por cima, o Windows considera a janela do Sirius-call "coberta" e o Chromium passa a economizar nela, o que derruba o FPS da transmissão. O app desliga essa economia (`CalculateNativeWinOcclusion`, `disable-renderer-backgrounding`, `disable-background-timer-throttling` e `disable-backgrounding-occluded-windows`, em `desktop/src/main.ts`).

## Efeitos sonoros

Sons curtos de "cristal", gerados na hora pelo navegador (Web Audio; nenhum arquivo de áudio): entrar na chamada, sair, alguém entrar ou sair, mutar/desmutar o microfone, ensurdecer/voltar a ouvir e iniciar/encerrar o compartilhamento de tela. Em **Configurações → Áudio e vídeo → Efeitos sonoros** dá para silenciar tudo, ajustar o volume e ouvir um exemplo. Saem pelo mesmo fone/caixa escolhido para a chamada. Quem já estava na sala quando você entra não dispara o som de "alguém entrou".

## App desktop em Tauri (em teste)

A pasta `tauri/` tem uma segunda versão do app desktop, em Rust (Tauri 2), bem menor e mais leve que o Electron, com **aviso nativo do sistema**, **ícone na bandeja** (fechar a janela só a esconde), **atualização automática** e o atalho `sirius-call://`. Ela abre o mesmo site do servidor. O Electron abaixo continua como está até você validar o Tauri. Testar: `npm run dev` e, em outro terminal, `npm run tauri:dev` (precisa do Rust e do `cargo install tauri-cli --version "^2" --locked`). Instaladores, atualização e assinatura: `DEPLOY.md`, seção "App desktop em Tauri".

## App desktop (Electron)

O app desktop fica na pasta `desktop/` e **abre o seu servidor Sirius-call** numa janela própria: login, grupos, convites e avatares são exatamente os mesmos da versão web (e atualizam junto com o servidor, sem reinstalar). O que o desktop acrescenta:

- **Compartilhar tela com áudio do sistema**: o botão "Compartilhar tela" abre o seletor do Sirius-call (telas e janelas com prévia) com a opção **Compartilhar o áudio do sistema**.
- Janela que lembra tamanho e posição, instância única e menu (tecle Alt): **Trocar servidor…**, zoom, tela cheia.
- Segurança: a página roda isolada (sem Node, em sandbox), só o seu servidor recebe permissão de microfone, câmera e tela, e links externos abrem no navegador do sistema.

**Como testar (desenvolvimento)**

1. Na raiz: `npm install` e `npm run dev` (sobe servidor e site como sempre).
2. Em outro terminal: `npm run desktop:install` (uma vez) e depois `npm run desktop:dev`. O app abre `http://localhost:5173`.

**Como abrir seu servidor publicado (sem o modo dev)**: `npm run desktop:start`. Na primeira vez aparece a tela "Conectar": digite o endereço do servidor (ex.: `https://meu-sirius.onrender.com`). O app testa `/api/health`, guarda o endereço e abre. Só `https://` é aceito (e `http://localhost`), porque microfone e câmera exigem conexão segura.

**Como gerar o instalador**: `npm run desktop:dist` (Windows gera `desktop/release/Sirius-call-Setup-0.1.0.exe`; no Mac, `.dmg`; no Linux, `.AppImage`; cada sistema gera o seu). Para os amigos não digitarem o endereço, preencha `siriusDefaultServer` em `desktop/package.json` **antes** de gerar. O instalador não é assinado digitalmente, então o Windows pode mostrar o aviso do SmartScreen ("Mais informações → Executar assim mesmo").

**Borda amarela no Windows**: ao compartilhar uma *janela*, o Windows desenha uma borda amarela nela (é o Windows Graphics Capture). O app desliga esse capturador para janelas (`disable-features=AllowWgcWindowCapturer`, definido em `desktop/src/main.ts`), usando o modo clássico, sem borda. Contrapartida: algumas janelas aceleradas por GPU (certos jogos e apps) podem aparecer pretas, e a janela não pode estar minimizada. Se acontecer, desmarque **Sem borda amarela ao compartilhar janela** no menu (Alt → Sirius-call); o app reinicia e volta ao modo com borda. Compartilhar a *tela inteira* não muda.

**Áudio do sistema: o que esperar**

| Sistema | Situação |
|---|---|
| Windows 10/11 | Funciona. Captura **tudo** o que toca no PC (não dá para pegar só um aplicativo) |
| macOS 14.2 ou mais novo | Funciona, mas o sistema pede a permissão "Gravação de áudio do sistema" na primeira vez; se negar, o vídeo segue sem som |
| macOS mais antigo, Linux | Sem áudio do sistema (a caixa aparece desativada); a tela é compartilhada normalmente. No macOS é preciso liberar "Gravação de Tela" em Ajustes do Sistema |

**Eco (importante)**: como o áudio do sistema inclui o som da própria chamada, quem compartilha **sem fones de ouvido** pode mandar de volta a voz dos amigos na transmissão. O app já pede ao Chromium para excluir o próprio áudio (`restrictOwnAudio`), mas isso ainda não é garantido no Electron. **Use fones de ouvido ao compartilhar com áudio**, ou desmarque a caixa de áudio.

## Foto, lista de membros e tela Membros (Etapa 9)

- **Foto da constelação**: ao criar (botão "+" → "Nova constelação") e depois em "Editar nome e foto" (menu da constelação, só o Comandante). Escolha uma das 24 ilustrações da **galeria do universo** (galáxias, buraco negro, quasar, nebulosas, supernova, pulsar, Sirius, planetas e luas...) ou **envie a sua** (recortada em quadrado e reduzida no navegador, no máximo 64 KB). "Remover foto" volta à figura de estrelas. A foto aparece na coluna de constelações, no cabeçalho, nos menus e na busca. A galeria é feita de ilustrações vetoriais do próprio app (não são fotografias reais).
- **Lista de membros** (todos os membros veem): painel à direita com o botão de abrir/fechar no alto. Agrupa em **Comandante**, **Online** (inclui quem está em chamada) e **Offline**, com avatar, indicador de presença e coroa no Comandante. Clicar em alguém abre o cartão (avatar, banner, status, "na constelação desde..."). Atualiza a cada 15 s. Quem está invisível aparece como offline para os outros. No celular a lista abre por cima da tela. O painel antigo (Em chamada, Todos, Banidos, Registro) abre pelo rodapé da lista.
- **Tela Membros** (só o Comandante; menu da constelação → "Membros (gestão)" ou o item "Membros" na barra lateral): tabela com Membro (avatar, nome, @usuário), Membro desde, Ingressou no Sirius-call, Forma de entrada (Criador ou o código do convite usado), Cargo e Ações (tornar/tirar Oficial, expulsar, banir). Tem busca por nome ou @usuário e ordenação por mais recentes / mais antigos. Todas as ações são validadas de novo no servidor.
- **Membros antigos**: a data de entrada e o convite só passam a ser registrados a partir desta versão. Quem já estava aparece com "Antes do registro" e "Não registrada"; o Comandante original aparece como "Criador" (a menos que o comando tenha sido transferido). Não há migração de banco.

## No celular (Etapa 10)

- **Barra da chamada**: uma linha só, com microfone, fones, câmera, compartilhar tela, chat, "Mais" (Amigos, Configurações da chamada, Meu perfil) e Sair. Os botões têm de 36 a 44 px conforme a largura da tela e a barra respeita a área segura do aparelho (barra de gestos). Fora da chamada, a barra mostra só o que não se repete no topo, e o Sair fica na mesma linha.
- **Topo mais baixo**: duas linhas (constelações e atalhos de membros/busca; menu da constelação e canais), cerca de metade da altura de antes. Na grade da chamada, 1 ou 2 pessoas ocupam uma coluna e 3 ou mais usam duas colunas.
- **Transmitir a tela no celular**: o botão de compartilhar tela sempre aparece. **Hoje nenhum navegador de celular grande (Chrome e Firefox no Android, Safari e Chrome no iPhone/iPad) permite capturar a tela**, então nesses aparelhos o botão fica apagado e, ao tocar, o app explica o motivo ("O navegador do Android não permite compartilhar a tela. Para transmitir, use o Sirius-call no computador."), sem erro e sem travar. Se algum navegador de celular passar a suportar, a transmissão funciona com as mesmas configurações de qualidade do computador. **Assistir** a transmissão de alguém funciona normalmente no celular. Em páginas sem https o aviso pede conexão segura.

## Instalar e baixar o app (Etapa 11)

- **Android (instalar como app)**: o site é um app instalável (PWA, com `manifest.webmanifest`, ícones e um service worker que só guarda em cache os arquivos de `/assets/` (o nome de cada um tem um código, então os deploys chegam sempre inteiros) e mostra os avisos com o app fechado (Web Push; no iPhone, só com o site na Tela de Início)). Na tela de entrada e em **Configurações → Aplicativo** aparece o botão **Instalar no celular** (no Chrome do Android). Em outros navegadores o app mostra o passo a passo: menu ⋮ → "Instalar app" ou "Adicionar à tela inicial". O app instalado abre em tela cheia, com ícone próprio, e se atualiza sozinho. Sem internet ele mostra um aviso "Sem conexão".
- **Windows (baixar o app de computador)**: com `DESKTOP_DOWNLOAD_URL` configurada no servidor, o site mostra o botão **Baixar para Windows** para quem acessa pelo computador (tela de entrada e Configurações → Aplicativo). O instalador é gerado no seu computador e hospedado fora do Render, por exemplo numa Release do GitHub: veja "Botão de baixar o app no site" no `DEPLOY.md`. Sem a variável o botão não aparece. Dentro do app de computador nada disso é oferecido.
- **Android (app de verdade, `.apk`)**: com `ANDROID_DOWNLOAD_URL`, o botão **Baixar o app Android** aparece no celular (o atalho do navegador vira opção secundária nas Configurações). O app nativo fica em `android/` (WebView + transmissão da tela do celular, que o navegador do Android não faz): você gera o `.apk` com o Android Studio, veja `android/README.md`. Um `.apk` do PWABuilder (só o site em tela cheia, sem transmitir tela) também funciona; nesse caso `ANDROID_PACKAGE` + `ANDROID_SHA256_FINGERPRINTS` fazem o servidor publicar `/.well-known/assetlinks.json`. Passo a passo no `DEPLOY.md`, seção "App Android (.apk)".
- **iPhone**: instalar como app ainda não está disponível; o site mostra um aviso.
- A transmissão de tela continua indisponível no celular, mesmo com o app instalado (é o mesmo navegador por dentro).

## Rotas do backend

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/health` | Confere se o servidor está de pé |
| GET | `/api/config` | Informa como saem e-mail e SMS e os links de download do app de computador e do Android (`desktopDownloadUrl`, ou `null`) |
| POST | `/api/auth/register` | `{ username, password }`: cria a conta (usuário de 4 a 24 caracteres; senha de 8 a 128 com pelo menos 1 número) e devolve a sessão |
| POST | `/api/auth/login` | `{ username, password }`: devolve a sessão |
| POST | `/api/auth/guest` | `{ displayName }`: sessão de convidado |
| GET | `/api/auth/me` | Quem está logado (precisa de `Authorization: Bearer <token>`) |
| POST | `/api/auth/logout` | Encerra a sessão atual |
| POST | `/api/token` | Logado. `{ "room": "..." }` (sala rápida) ou `{ "channelId": "..." }` (canal de grupo, só membros). Devolve `{ token, url, room, title, subtitle }` |
| GET | `/api/rooms` | Logado. Lista as salas rápidas ativas e quem está em cada uma (canais de grupo ficam de fora) |
| GET | `/api/groups` | Logado. Seus grupos, com os canais e quem está conectado em cada um |
| POST | `/api/groups` | Só conta. `{ name, icon? }` (`icon` = `"g:<id da galeria>"`): cria um grupo (com o canal "Geral") |
| PATCH | `/api/groups/:groupId` | Só o Comandante. `{ name?, icon?: "g:<id>" \| null }`: muda nome e/ou foto da galeria (`null` volta à figura padrão). `403` outro cargo, `400` inválido |
| PUT | `/api/groups/:groupId/icon/photo` | Só o Comandante. Corpo bruto `image/jpeg` ou `image/webp` (até 64 KB): foto enviada da constelação. `415`, `413`, `429` (20 por hora) |
| PUT | `/api/groups/:groupId/nickname` | Só conta e membro, só o próprio apelido. `{ nickname: string \| null }` (1 a 24 caracteres; vazio ou `null` tira). Vale só nesta constelação (membros, chat e chamadas). `400` inválido, `403` convidado, `404` não é membro, `429` |
| DELETE | `/api/groups/:groupId` | Só o Comandante. Apaga o grupo |
| POST | `/api/groups/:groupId/channels` | Comandante e Oficiais. `{ name }`: cria um canal |
| DELETE | `/api/groups/:groupId/channels/:channelId` | Só o Comandante. Apaga um canal (o último não pode) |
| GET | `/api/groups/:groupId/invites` | Só conta, Comandante ou Oficial. Lista os convites ativos, cada um com `canRevoke` |
| POST | `/api/groups/:groupId/invites` | Só conta, Comandante ou Oficial. `{ expiresIn: "1h"\|"1d"\|"7d"\|"never", maxUses: número ou null }`: cria um convite |
| DELETE | `/api/groups/:groupId/invites/:code` | Só conta, Comandante ou Oficial (Oficial só os próprios ou de quem está abaixo). `403` se o nível não permite |
| GET | `/api/groups/:groupId/members` | Qualquer membro. `{ members: [{ id, name (o apelido nesta constelação, ou o nome da conta), realName (o nome da conta quando há apelido; senão null), guest, role, avatar, banner, frame, badge, status (in-call\|online\|offline), joinedAt, username*, accountCreatedAt*, origin* (*só para o Comandante), canKick, canDisconnect, canBan, canTransfer, canSetRole }] }` |
| PUT | `/api/groups/:groupId/members/:userId/role` | Só o Comandante. `{ role: "moderator"\|"member" }`; `403` hierarquia, `409` si mesmo ou convidado ou teto de 5 Oficiais |
| POST | `/api/groups/:groupId/members/:userId/disconnect` | Comandante e Oficiais, só em quem tem nível menor. **Tira da chamada** (a pessoa segue na constelação). `409` se não está em chamada, `502` se o servidor de chamadas não responde |
| DELETE | `/api/groups/:groupId/members/:userId` | Comandante e Oficiais, só em quem tem nível menor. **Expulsa da constelação** e desconecta da chamada |
| POST | `/api/groups/:groupId/members/:userId/ban` | Comandante e Oficiais, só em contas de nível menor. **Bane** (expulsa + bloqueia a volta por convite). `409` convidado, si mesmo ou teto de 100 banidos |
| GET | `/api/groups/:groupId/bans` | Comandante e Oficiais. `{ bans: [{ userId, name, bannedAt, bannedByName, canUnban }] }` |
| DELETE | `/api/groups/:groupId/bans/:userId` | Comandante e Oficiais, conforme `canUnban`. `404` se não está banido |
| POST | `/api/groups/:groupId/transfer` | Só o Comandante. `{ userId, confirmName }` (nome exato da constelação): `{ ok, formerOwnerRole }`. `400` confirmação errada, `409` convidado, si mesmo ou alvo com 10 constelações |
| GET | `/api/groups/:groupId/audit?before=&limit=` | Comandante e Oficiais. `{ entries, hasMore }`, da mais nova para a mais antiga (50 por página, até 100) |
| POST | `/api/groups/:groupId/leave` | Membro (não Comandante). Sai do grupo |
| GET | `/api/auth/me` (e login/cadastro/convidado) | Também devolvem `avatar` (`p:rigel`, `u:<chave>` ou `null`), `banner`, `frame` e `badge` (id ou `null`). Cadastro e convidado aceitam `avatar` opcional (um id de boneco, ex.: `rigel`) |
| PUT | `/api/profile/avatar` | Logado. `{ preset: "rigel" }`: escolhe um boneco de Órion |
| DELETE | `/api/profile/avatar` | Logado. Remove o avatar (apaga a foto, se havia) |
| GET | `/api/friends` | Só conta. `{ presence, friends, incoming, outgoing, blocked, attention }`; cada amigo traz `status`, `call` (canal só se você é do grupo) e `dm` (`channelId`, não lidas, última mensagem) |
| POST | `/api/friends/requests` | Só conta. `{ username }` (ou `{ userId }`, só para quem divide um grupo com você). `201 { state: "pending"\|"accepted" }`; `404` se não existe, `409` se já são amigos / já enviou, `429` se passar de 15 por hora |
| POST | `/api/friends/:userId/accept` | Só conta. Aceita um pedido recebido |
| POST | `/api/friends/:userId/block` | Só conta. Bloqueia (desfaz a amizade ou o pedido) |
| POST | `/api/friends/:userId/read` | Só conta, amigos. Marca a conversa direta como lida |
| DELETE | `/api/friends/:userId` | Só conta. Remove o amigo, recusa um pedido recebido ou cancela um enviado |
| DELETE | `/api/friends/blocks/:userId` | Só conta. Desbloqueia |
| PUT | `/api/friends/status` | Só conta. `{ status: "online"\|"invisible" }` |
| GET | `/api/chat/stream` | Logado. Conexão SSE: eventos `ready`, `message` (`{ message }`), `removed` (`{ channelId, id }`) e `friends` (`{ reason }`), dos canais dos seus grupos e das suas conversas diretas |
| GET | `/api/chat/:canal/messages` | Logado, membro do grupo (ou, numa conversa `dm:...`, um dos dois amigos). `?before=<id>` (histórico), `?after=<id>` (recuperar), `?limit=` (até 100). Devolve `{ messages, hasMore }` |
| POST | `/api/chat/:canal/messages` | Logado, membro. `{ body }` (até 2000 caracteres). `429` se mandar rápido demais |
| DELETE | `/api/chat/:canal/messages/:id` | Quem escreveu, ou Comandante/Oficial com nível maior que o de quem escreveu (DMs: só quem escreveu) |
| GET | `/api/profile/banners` | Só conta. `{ banner, photoKey, ageDays, items: [{ id, kind, requiredDays, unlocked, daysLeft, animated }], next }` |
| GET | `/api/profile/frames` | Só conta. `{ frame, ageDays, items: [{ id, requiredDays, animated, unlocked, daysLeft }], next }` |
| GET | `/api/profile/collection` | Só conta. `{ now, createdAt, ageDays, banners, frames, badges: { badge, items }, achievements, stats }` (o que a aba Coleção mostra; `now` é o relógio do servidor para os prazos) |
| PUT | `/api/profile/badge` | Só conta. `{ badge: "bg_voz" \| null }`; `403` se ainda não foi conquistado, `400` se o id não existe |
| POST | `/api/activity/watching` | Só conta. O app chama a cada minuto enquanto assiste a uma transmissão; o servidor confere e responde `{ credited }` |
| PUT | `/api/profile/banner` | Só conta. `{ banner: "d7" \| "m3" \| "u:<chave>" \| null }`; `403` se estiver trancado (ou se a foto não for da conta) |
| PUT | `/api/profile/banner-photo` | Só conta. Corpo = imagem JPEG/WebP (até 160 KB, já 640x200); guarda e usa como banner |
| DELETE | `/api/profile/banner-photo` | Só conta. Apaga a foto do banner |
| PUT | `/api/profile/frame` | Só conta. `{ frame: "fm3" \| null }`; `403` se ainda estiver trancada |
| PUT | `/api/profile/photo` | Só conta. Corpo = imagem JPEG/WebP (até 64 KB) com `Content-Type` correspondente. Devolve `{ avatar }` |
| GET | `/api/avatars/:chave` | Público (limitado por IP). A foto de perfil |
| GET | `/api/invites/:code` | Público (limitado por IP). `{ groupName }`: mostra a que grupo o convite leva |
| POST | `/api/invites/join` | Logado. `{ code }`: entra no grupo. Devolve `{ group, alreadyMember }` |

### Constelações e Configurações

- As **constelações** (a sua e as dos amigos) ficam sempre à vista na coluna de ícones à esquerda (no celular, numa faixa logo abaixo da barra do alto): um clique troca de constelação, o ponto verde mostra onde há gente em chamada e o **+** cria uma constelação ou entra com um convite. O nome no alto da barra abre só o menu da constelação atual (convidar, apagar, sair).
- **Configurações do app** (engrenagem da barra lateral): Perfil, Aparência e Coleção. **Configurações da chamada** (engrenagem do dock da chamada): só Áudio e vídeo e Compartilhamento de tela. Fora da chamada, o botão de fones da barra lateral abre as da chamada para ajustar antes de entrar. Ctrl+K encontra as duas.
