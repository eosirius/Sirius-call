# Changelog

Mais novo primeiro.

## 31/12/2026 (manhã) — Testes do servidor no seu computador e CI
- `npm run test:server` roda os 30 testes do servidor (cerca de 30 s): cadastro, amigos, cargos, moderação, chat, observabilidade, comandos, webhooks... Compila para `server/.test-build`, usa LiveKit e Express de mentira e roda cada teste com ambiente limpo: seu `.env` e o `DATABASE_URL` NÃO chegam aos testes, então nada é gravado no banco de verdade.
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
