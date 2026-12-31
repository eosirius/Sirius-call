# Changelog

Mais novo primeiro.

## 31/12/2026 (tarde) — 27 sons de memes no soundboard, abertos por conquistas fáceis
- **27 sons novos** na bandeja de reações da chamada (CR7 bom dia, FAAAH, Ai Chaves, Craude, Maldito traidor, Mentalista, Romance, Enaldinho, 67, É lutador, Hee-hee, Alarme Samsung, Pou, Jingo Beu, Aaaaiii, Corno detectado, Nem é ano novo, Ogro não ciclope, Ai meu UC, Batida na porta, Fortin, Homem-Aranha, Bob Esponja fail, Largar o freio, Ilari ilari, Aura, Vai Corinthians). Cada um abre com **uma conquista fácil**: de 1 mensagem a 40; de 1 a 45 minutos em chamada; de 1 a 5 dias de uso; de 1 a 5 minutos transmitindo ou assistindo. Quem já tinha uso ganha na próxima atividade, num aviso só.
- Os sons trancados aparecem com cadeado; tocar neles mostra o que falta. A aba **Coleção → Sons** lista os 27 com progresso e botão **Ouvir**. Ouvir os sons dos outros é livre para todos; a trava vale só para quem envia (feita na interface, porque o som viaja direto pela chamada).
- Arquivos tratados com ffmpeg: volume parecido entre eles e corte em 5,1 s com fade quando o original passava de 5,2 s (limite do Discord). Os 12 sons básicos seguem sintetizados até haver arquivos para eles.
- Servidor: `profile/soundRewards.ts`, `GET /api/profile/sounds`, `sounds` na Coleção. Sem variável e sem migração. `npm run check:soundboard` agora também exige o arquivo de cada som de conquista. Novo `routes38`; `routes30` ignora as conquistas `s-...`.

## 31/12/2026 (manhã) — Eventos com RSVP e soundboard da chamada
- **/evento sexta 20h Noite de jogos | traga o controle** (também `amanhã 9h`, `25/12 20:00`, `2d`...: o mesmo "quando" do /lembrar; descrição depois do `|`): vira um cartão no canal com o horário no relógio de quem olha, a descrição e **Vou / Talvez / Não vou** (clicar de novo tira a resposta). Quem vai aparece ao vivo. Quem criou já conta como "Vou". **Adicionar à agenda** baixa um .ics (Google Agenda, Outlook, Apple). Só nos canais das constelações.
- **Avisos**: quem disse "Vou" ou "Talvez" recebe "Começa em 15 min" e "Começou" (cartão no canto com o app aberto; push com o app fechado, pelo mesmo caminho dos lembretes) e "Cancelado" se o evento for cancelado. Cada aviso sai uma vez; se o servidor estava dormindo e acordou muito depois, ele não avisa de um evento que já passou.
- **/eventos** abre a lista dos próximos eventos das suas constelações, com Vou/Talvez e atalho para o canal. Cancelar é de quem criou ou de quem modera (mesma regra de apagar mensagem); o evento fica 3 h "acontecendo" depois do início e então encerra; não se edita (cancele e crie outro).
- Responder exige a permissão de reagir e não vale em timeout. Sem variável nova e sem migração (campo opcional `events`). Novo `routes36`.
- **Soundboard**: na bandeja de reações da chamada (😀) agora há 12 **efeitos sonoros** (Buzina, Aplausos, Ba-dum-tss, Trombone, Uau, Ding, Laser, Moeda, Rufar, Grilos, Erro, Tcharam). Todo mundo na sala ouve, e o emoji do som sobe na tile de quem soltou. Sem arquivos de áudio: tudo sintetizado no navegador.
- **Sons gravados no soundboard**: cada um dos 12 sons agora toca um arquivo gravado se ele existir em `client/public/soundboard/<id>.mp3` ou `.ogg`; sem arquivo, toca o som sintetizado de antes (então dá para trocar um por vez). A lista de nomes está em `client/public/soundboard/LEIA-ME.txt`. Limites iguais aos do Discord: até 5,2 s e 512 KB, só MP3 ou OGG (um som mais comprido é cortado com um fade). Os arquivos são baixados em segundo plano quando você entra na chamada. `npm run check:soundboard` confere nomes, formato (pelos bytes), tamanho e duração dos arquivos antes do commit. A Moeda passou a usar 💰 (o 🪙 não aparece no Windows). O catálogo já tem o formato de id (`c-...`) e os limites reservados para sons personalizados por constelação, que ainda não têm envio nem armazenamento.
- Limites para ninguém encher o ouvido da sala: 1 som a cada 1,5 s por pessoa; quem recebe aceita no máximo 4 sons de cada pessoa a cada 10 s, 3 no total a cada 2 s, e nenhum de quem você silenciou, de quem não pode falar na sala (plateia de um palco, sem a permissão de falar) ou se você está ensurdecido. Escolhas (volume e "Ouvir os outros") ficam só neste navegador. Vai pelo canal de dados do LiveKit: nada passa pelo servidor. Novo `routes37`.

## 31/12/2026 (manhã) — Enquetes e lembretes
- **/enquete Pergunta? | opção 1 | opção 2** (2 a 10 opções, só nos canais das constelações): vira um cartão no chat com uma barra por opção, contagem e porcentagem. Clique para votar, clique de novo para tirar o voto; os números mudam ao vivo para todo mundo. Marcas: `--anonima` (ninguém vê quem votou) e `--multipla` (várias opções por pessoa). Quem criou ou quem modera (mesma regra de apagar mensagem) clica em **Encerrar**; apagar a mensagem apaga a enquete; fixar funciona como em qualquer mensagem. Enquete não se edita (apague e crie outra).
- **/lembrar 20min tirar a pizza** (também `2h30m`, `1d2h`, `amanhã 9h`, `sexta 18:30`, `25/12 20:00`): lembrete só seu, até 20 ativos. Nada aparece no canal. Na hora: com o app aberto, cartão no canto com **OK / Adiar 10 min / Abrir conversa**, som e registro na Central de notificações; com o app fechado, aviso push (Web Push, FCM ou APNs) e o clique abre o canal. `/lembrar lista` mostra os seus com **Cancelar**, `/lembrar cancelar <código>` (ou `todos`) apaga, e a confirmação ao criar tem **Desfazer**.
- Horário em Brasília (UTC-3). Lembrete ignora "Não perturbar" (foi você quem pediu). Se o servidor estiver dormindo no Render gratuito, o aviso chega atrasado e vem marcado "(atrasado)"; o que não for entregue é tentado de novo a cada minuto por até 24 h.
- Votos de enquete exigem a permissão de reagir e não valem em timeout (quem decide é o servidor). Em enquete anônima o servidor nunca manda quem votou, nem pelo tempo real.
- Sem variável nova e sem migração (campos opcionais `polls` e `reminders` no banco). Novo `routes35` nos testes do servidor (31 no total).

## 31/12/2026 (manhã) — Testes do servidor no seu computador e CI
- `npm run test:server` roda os 30 testes do servidor (hoje 33, com enquetes, lembretes, eventos e soundboard) (cerca de 30 s): cadastro, amigos, cargos, moderação, chat, observabilidade, comandos, webhooks... Compila para `server/.test-build`, usa LiveKit e Express de mentira e roda cada teste com ambiente limpo: seu `.env` e o `DATABASE_URL` NÃO chegam aos testes, então nada é gravado no banco de verdade.
- `npm run test:server -- 25 33` roda só alguns. Tudo documentado em `server/test/README.md`.
- Novo `.github/workflows/ci.yml`: a cada push na main e a cada pull request, o GitHub confere tipos, testes, segredos e movimento. Não publica nada.

## 31/12/2026 (manhã) — Acessibilidade visual
- Configurações → Temas → **Acessibilidade**: **Alto contraste** (textos secundários e bordas fortes, foco do teclado com contorno grosso; segue o pedido do sistema até você escolher), **Texto mais fácil de ler** (mais espaço entre letras, palavras e linhas e fonte de letras bem distintas) e **tamanho do texto** (normal, +12%, +25%).
- Medido em Chromium nos 7 temas: com alto contraste todo texto fica a pelo menos 9,5:1 do fundo (antes chegava a 2,5:1 no tema Branco).
- Só visual, só neste navegador (`discord-lite:a11y`). Sem arquivo de fonte novo: usa Atkinson Hyperlegible, Lexend ou OpenDyslexic se já estiverem instaladas e, se não, Verdana.

## 31/12/2026 (manhã) — Webhooks de entrada
- Editar constelação → **Webhooks** (só o Comandante): cria um endereço secreto por canal; um POST com `{"content": "texto"}` vira mensagem no canal, assinada "Nome [bot]". Serve para avisos de deploy, GitHub, scripts.
- O endereço aparece uma vez; "Gerar token novo" invalida o antigo; apagar o canal apaga os webhooks dele. Entra no Registro (criar, apagar, gerar token).
- Segurança: só o hash do token fica gravado; id/token errados dão a mesma resposta 404 e bloqueiam o IP depois de 20 erros em 5 min; 10 mensagens por minuto por webhook; não menciona @todos nem cargos; comandos de barra não executam; qualquer moderador apaga as mensagens.
- Sem variável nova e sem migração.

## 31/12/2026 (manhã) — Comandos de barra no chat
- Digite `/` no começo da mensagem (canais e conversas diretas) e aparece a lista: `/roll 2d6+3` (dados; também `/roll 20`), `/flip` (cara ou coroa), `/escolher pizza | sushi`, `/me ação`, `/shrug`, `/tableflip`, `/unflip`. Setas, Enter/Tab e Esc funcionam como na lista de @menções.
- Quem sorteia é o servidor (ninguém "vicia" o dado no navegador) e o texto final passa por tudo o de sempre: permissão de escrever, timeout, modo lento, AutoMod, menções.
- `/xyz` desconhecido é texto comum; `//roll` manda "/roll" sem executar. Comando conhecido usado errado mostra a explicação e não envia nada.
- Sem migração, sem rota nova (o `POST /messages` de sempre).

## 31/12/2026 (manhã) — Observabilidade
- Log estruturado em JSON (em produção) com `requestId` em cada linha; o `console.log` antigo foi aproveitado, sem editar os 31 pontos.
- `GET /metrics` (formato Prometheus, só com `METRICS_TOKEN`), `GET /healthz` e `GET /readyz` (banco + encerrando).
- Aviso de erro por webhook do Discord/Slack (`ERROR_WEBHOOK_URL`), com limite para não virar enxurrada.
- Exemplos prontos: `observability/prometheus.yml`, `alerts.yml` e `grafana-dashboard.json`.
- Sem instalar nada (pino, Sentry e OpenTelemetry ficaram de fora por falta de rede).
- Variáveis novas (todas opcionais): `LOG_LEVEL`, `LOG_FORMAT`, `METRICS_TOKEN`, `ERROR_WEBHOOK_URL`. Sem migração.

## 31/12/2026 (manhã) — Pacotes de som
- Configurações → Sons → "Pacote de sons": **Espacial** (o de sempre, agora com esse nome), **Suave**, **Grave**, **Retrô** (bips de 8 bits), **Minimalista** (um toquinho curto por evento) e **Nenhum** (silêncio total, inclusive notificação e conquista). Cada pacote tem o botão "Ouvir".
- Quem já tinha Padrão/Suave/Grave salvo continua com a mesma escolha. Sem arquivos de áudio: tudo sintetizado.
- Medido por renderização offline: nenhum som passa de 0,45 de pico (sem estourar) em nenhum pacote.

## 31/12/2026 (manhã) — Auditoria de movimento reduzido
- Auditoria automática em Chromium (55 seletores animados, 5 modos: normal, `prefers-reduced-motion`, `data-banner-motion="off"`, `data-perf="sharing"` e `forceMotion`): toda animação decorativa para onde deve.
- Corrigido: a rolagem suave da tela de boas-vindas (`WelcomeScreen`) ignorava "menos movimento".
- Novo: com `prefers-reduced-motion` (e sem "Animar mesmo com o sistema pedindo menos movimento") as transições ficam instantâneas e a rolagem não desliza.
- Novo: `npm run check:motion` impede peça animada sem classe marcadora, `behavior: "smooth"` solto e `animate-*` do Tailwind.
- Verificação visual das features da noite (toast de conquista com confete, central de notificações em tema escuro e branco, modo compacto, atalhos, seletor de densidade): sem erros de renderização.

## 31/12/2026 (noite) — Conquistas e extras
Veja `CHANGELOG-noite.md`: aviso de conquista nova (toast, confete, som, selo "Novo"), atalhos de teclado (Shift+?), dias seguidos, modo compacto das mensagens e Central de notificações.
