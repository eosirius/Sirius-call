# Changelog — noite de 30 para 31/12/2026

## Obrigatório
**Notificação de conquista nova**
- Servidor: `achievementsUnseen` na conta, evento SSE `achievement_unlocked`, rotas `GET /api/profile/achievements/unseen` e `POST /api/profile/achievements/seen`, `unseenAchievements` em `/api/profile/collection`. Arquivos: `server/src/profile/{achievements,activity,unlocks}.ts`, `server/src/routes/profile.ts`, `server/src/storage/types.ts`.
- Client: toast no topo com confete só de CSS (`.ach-anim`), som novo, selo "Novo" (engrenagem, aba Coleção, chip Conquistas, cartão da conquista). Arquivos: `client/src/components/achievements/`, `lib/achievements/rewards.ts`, `lib/chat/{stream,store}.ts`, `lib/sounds/*`, `styles/index.css`, `Sidebar`, `SettingsDialog`, `CollectionTab`, `AppFrame`.
- Acessibilidade: `role="status"`, `aria-live="polite"`, para com `prefers-reduced-motion`, modo desempenho e "reduzir animações dos banners".

## Extras
1. **Atalhos de teclado** (Shift + ? ou "Atalhos de teclado" na busca Ctrl+K).
2. **Sequência de dias de uso** (atual e melhor) na Coleção → Resumo.
3. **Modo compacto das mensagens** (Configurações → Temas → Mensagens do chat).
4. **Central de notificações** (sino na barra lateral e na busca Ctrl+K): histórico de menções, DMs, mensagens, pedidos de amizade, solicitações e conquistas.

## Verificação
- Servidor: varredura com `--noUnusedLocals --noUnusedParameters` limpa; suítes de rotas (`routes` … `routes31`) todas verdes. Teste novo `routes30` (conquistas) e `routes31` (sequência).
- Client: typecheck sem erros nos arquivos novos; lógica do histórico e da densidade testada à parte.
- `npm run check:secrets`: nenhum segredo.
- Sem variável de ambiente nova, sem migração, sem biblioteca nova. DEPLOY.md não mudou.
