# Testes do servidor

```
npm run test:server              # todos (cerca de 30 s)
npm run test:server -- 25 33     # só os que têm 25 ou 33 no nome
```

O que acontece (detalhes no começo de `run.mjs`): o servidor é compilado para `server/.test-build` (apagada no fim), o LiveKit e o
Express são trocados por versões de mentira (`stubs/`), e cada arquivo roda num processo com ambiente LIMPO: o seu `.env`, o
`DATABASE_URL` e qualquer outro segredo do computador não chegam aos testes. Nada é gravado no banco de verdade.

Os arquivos seguem a ordem em que as etapas do app foram feitas (`routes.test.mjs` = cadastro/login, `routes6` = amigos e DMs,
`routes7` = cargos, `routes8` = banimento e registro, ..., `routes25` = moderação (timeout, modo lento, AutoMod), `routes32` =
observabilidade, `routes33` = comandos de barra, `routes34` = webhooks, `routes35` = enquetes e lembretes, `routes36` = eventos e RSVP, `routes37` = soundboard, incluindo os limites e a leitura de duração dos arquivos de som, `routes38` = sons abertos por conquistas). Cada um é um script com `assert`: se algo quebra, ele
termina com erro e o `run.mjs` mostra as últimas linhas.

Teste novo: crie `server/test/<nome>.test.mjs`, importe o que precisa de `../.test-build/...` (o JS compilado, com `.js` no fim) e use
`assert`. Para chamar uma rota sem abrir porta, veja `routes25.test.mjs` (função `call`). Se o teste precisa de relógio fixo, variável
de ambiente ou outro LiveKit de mentira, registre em `EXTRA` no `run.mjs`.
