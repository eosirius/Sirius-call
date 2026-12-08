# Sirius-call (pasta `discord-lite`)

App web de chamadas de voz e vídeo para um grupo de 4 a 10 amigos.

## Stack
- **client/**: React + Vite + TypeScript + Tailwind CSS (tema escuro), `livekit-client` e `@livekit/components-react`
- **server/**: Node.js + Express + TypeScript, `livekit-server-sdk`
- **Mídia em tempo real**: LiveKit Cloud (SFU). A sinalização WebRTC é feita pelo próprio LiveKit, então não usamos Socket.io.

## Regras
- O backend só gera tokens de acesso e lista salas. Nunca expor `LIVEKIT_API_SECRET` no client.
- Todo o código em TypeScript com `strict` ligado.
- Login opcional: conta (usuário + senha com scrypt) ou convidado (nome temporário, acesso limitado). O nome em cada sala vem da sessão no servidor, nunca do que o navegador envia. Criar grupo e gerir convites usam `requireAccount` (convidado recebe 403); convidado pode entrar em grupo por convite e sair dele.
- Funcionalidades do MVP: salas, mutar/ensurdecer, câmera, compartilhar tela com áudio, borda iluminada em quem fala.
- App desktop em `desktop/` (Electron), **fora dos workspaces** do npm (o deploy no Render não instala nem compila o Electron). Ele só abre o site do servidor; a lógica continua toda no client/server. Código novo do client que dependa do desktop passa por `client/src/lib/desktop.ts` (`getDesktopBridge()`, que é `null` no navegador comum).
- Identidade visual "Sirius-call" (estrela Sirius): azul-noturno + ciano estelar. As cores vivem em `client/tailwind.config.js` (`surface-*`, `accent`, `nebula`, `speaking`); o fundo de estrelas/nebulosa, `.panel`, `.speaking-glow` e `.logo-glow` ficam em `client/src/styles/index.css`. Tudo estático ou só com opacity/transform, para não pesar nas chamadas (sem `backdrop-filter`). Botões cheios de `bg-accent` usam texto escuro (`text-surface-900`).
- As chaves do navegador continuam com o prefixo `discord-lite:` (renomear deslogaria todo mundo).

## Comandos
- `npm install` na raiz instala tudo (workspaces)
- `npm run dev` sobe server (porta 3001) e client (porta 5173)
- `npm run typecheck` confere os tipos dos dois lados
- Desktop: `npm run desktop:install` (uma vez), `npm run desktop:dev` (com `npm run dev` rodando), `npm run desktop:start`, `npm run desktop:dist` (instalador), `npm run desktop:typecheck`

## Estrutura
- `server/src/index.ts`: Express + CORS
- `server/src/routes/auth.ts`: cadastro, login, convidado, `/me`, logout (com limite de tentativas)
- `server/src/routes/token.ts`: `POST /api/token` (exige sessão)
- `server/src/routes/rooms.ts`: `GET /api/rooms` (só salas rápidas; canais de grupo ficam de fora)
- `server/src/routes/groups.ts`: `/api/groups` (listar com presença, criar/apagar grupo e canal; só conta, dono para gerir)
- `server/src/groups/`: `groups.ts` (regras e limites, nome de sala `ch:<id>` que ninguém digita, sair do grupo, limpeza de convidados), `invites.ts` (criar, listar, revogar, entrar com convite), `result.ts` (`GroupResult`/erros), `view.ts` (monta grupos + quem está em cada canal)
- `server/src/routes/invites.ts`: `GET /api/invites/:code` (público) e `POST /api/invites/join`; `middleware/inviteOrCode.ts`: convite válido (`x-invite-code`) dispensa o código de acesso no cadastro/convidado
- `server/src/profile/`: `avatars.ts` (formato `p:<boneco>` / `u:<chave>`, validação, metadata do LiveKit), `photoStore.ts` (fotos em `DATA_DIR/avatars/`, só JPEG/WebP até 64 KB, confere os bytes; `photoStorePg.ts` é a versão na tabela `photos`), `banners.ts` (catálogo: 8 presets livres + prêmios `d3`,`d7`,`d31`,`y1`..`y7` abertos pela idade da conta, ano = 365 dias; `bannerOverview`), `profile.ts` (ler/trocar avatar de conta ou convidado, banner só de conta, `getPublicProfile`, faxina de fotos órfãs); o metadata do LiveKit é `{avatar, banner}` (`profileToMetadata`/`profileFromMetadata`, `updateLiveProfile`); rotas em `routes/profile.ts` (`/api/profile`, inclui `GET /banners` e `PUT /banner`, só conta) e `routes/avatars.ts` (`GET /api/avatars/:chave`, público)
- Identidade no LiveKit = `<id da pessoa>.<sufixo>`; o avatar vai no metadata do token e `updateLiveAvatar` atualiza quem já está conectado
- `server/src/services/livekit.ts`: geração de token, `getRoomSnapshot` (salas e participantes, cache de 3 s) e `closeRoom`
- `server/src/lib/asyncCache.ts`: cache curto que junta pedidos simultâneos
- `server/src/middleware/accessCode.ts`: código de cadastro opcional (`ACCESS_CODE`), só em cadastro e convidado
- `server/src/middleware/requireSession.ts`: `requireSession` (conta ou convidado) e `requireAccount` (só conta)
- `server/src/auth/`: `passwords.ts` (scrypt), `sessions.ts` (token aleatório, só o hash fica gravado), `accounts.ts`, `rateLimit.ts`
- `server/src/storage/`: tipos, `database.ts` (escolhe o modo) e dois armazenamentos com o mesmo contrato `JsonStore` (`get`, `update`, `flush`): `jsonStore.ts` (arquivo em `DATA_DIR`, padrão `server/data/`, fora do git; modo local) e `pgStore.ts` (documento jsonb na tabela `app_state`; dados na memória, gravação em fila que junta alterações simultâneas). `sql.ts`: `SqlPool` (interface mínima), `connectPostgres` (carrega `pg` só se houver `DATABASE_URL`; repete consultas em erro de conexão, pois o Neon dorme), `ensureSchema` (tabelas `app_state` e `photos`; tabelas novas entram aqui). Com `DATABASE_URL` tudo vai para o Postgres; se o banco configurado não responder, o servidor para (não cai para arquivos). `index.ts` termina as gravações no SIGTERM. Nunca imprimir `DATABASE_URL` (tem a senha): use `describeDatabase`
- `client/src/pages/`: `AuthPage` (entrar / criar conta / convidado), `JoinPage` (lobby: `AppFrame` + `LobbyHome` + `LobbyDock`) e `RoomPage` (sala: `LiveKitRoom` com `CallFrame` + `ControlBar`)
- `client/src/lib/avatars/`: `orion.tsx` (os 7 bonecos em SVG; cada instância usa ids de gradiente únicos), `descriptor.ts` (ler `p:`/`u:` e o metadata), `resize.ts` (recorta e reduz a foto no navegador); `components/Avatar.tsx` (boneco, foto ou inicial), `components/profile/AvatarPicker.tsx`, `components/settings/ProfileTab.tsx` (aba Perfil), `components/auth/OrionChoice.tsx` (escolha na entrada), `hooks/useMetadataRevision.ts` (redesenha quando alguém troca de avatar na sala)
- `client/src/lib/banners/`: `catalog.ts` (nomes e textos; os ids e os dias espelham o servidor), `art.tsx` (18 SVGs 320x100, só opacity/transform; ids de gradiente com prefixo `u`; os de 1 a 7 anos usam as classes `bn-*` e a vibração `bn-shake`, cada vez mais forte), `motion.ts` (opção salva "reduzir animações dos banners", põe `data-banner-motion="off"` no `<html>`); `components/Banner.tsx`, `components/profile/{BannerPicker,ProfileCard}.tsx`, `hooks/{useBannerOverview,useBannerMotion}.ts`; o CSS das animações fica no fim de `styles/index.css` (para tudo com a opção ou com `prefers-reduced-motion`). `MembersPanel` abre o `ProfileCard` ao clicar no nome
- `client/src/components/Logo.tsx`: `StarMark` (estrela de 4 pontas) e `Logo` (estrela + nome); `client/public/favicon.svg`
- `client/src/components/lobby/`: `LobbyHome` (boas-vindas ou os canais da constelação vista em cartões), modais `AddGroupDialog` ("Nova constelação": criar ou entrar com convite) e `QuickRoomDialog`; `components/Modal.tsx`
- `client/src/components/invites/`: `InviteDialog` (dono cria/copia/revoga), `JoinInviteForm` (cola código ou link); `lib/invites/` (`code.ts` formatos e textos, `pending.ts` guarda o `?convite=` do link até a pessoa entrar); `components/auth/InviteBanner.tsx`; `lib/clipboard.ts`, `hooks/useToast.ts`, `components/Toast.tsx`
- **Layout (sem barra lateral fixa)**: no código, grupo = "constelação". `client/src/components/shell/`: `AppFrame` (quadro igual no lobby e na chamada: `TopBar` no alto, área principal, dock embaixo; guarda as janelas de nova constelação/convite/sala rápida, a paleta e a tripulação), `TopBar` (estrela, `ConstellationMenu`, `ChannelStrip`, botões de tripulação e busca; no celular a faixa de canais vai para uma 2ª linha), `ConstellationMenu` (seletor: trocar de constelação, nova/convite, sala rápida, convidar, apagar canais/constelação ou sair), `ChannelStrip` (pílulas de canais com rostinhos; o "+" de criar canal só para o dono), `Dock` (`DockShell`/`DockButton`/`DockIdentity`: pílula flutuante que ocupa seu próprio espaço), `LobbyDock`, `CommandPalette` (Ctrl/Cmd+K: canais, constelações e ações; ↑ ↓ Enter Esc), `MembersPanel` (tripulação: por ora só quem está em chamada), `ConstellationGlyph` (figura de constelação de cada grupo). `lib/groups/glyph.ts` (estrelas determinadas pelo id do grupo), `lib/commands.ts` (`buildCommands` e `filterCommands`, puros), `hooks/useGroupView.ts` (constelação vista + entrar por convite), `hooks/useCommandShortcut.ts`
- `client/src/components/call/CallFrame.tsx`: o `AppFrame` dentro da chamada (dentro do `<LiveKitRoom>`; usa a lista ao vivo do canal atual) e `ControlBar` é o dock da chamada
- `client/src/components/AuthProvider.tsx` + `contexts/authContext.ts` + `hooks/useAuth.ts`: quem está logado; `components/auth/`: formulários; `lib/auth/storage.ts`: token salvo no navegador
- `client/src/components/groups/` (`InlineCreateForm`, `ConfirmButton`) + `hooks/useGroups.ts`: criar canal/grupo, confirmar ação perigosa, canais e presença (lobby e chamada); `components/QuickRooms.tsx`: salas rápidas
- As Configurações abrem no lobby e na sala: fora da chamada, `AudioVideoTab` só salva as escolhas (sala opcional via `useMaybeRoomContext`) e elas são aplicadas ao entrar
- `client/src/components/`: grade de participantes, palco de tela compartilhada, `ControlBar` (dock da chamada)
- `client/src/components/settings/`: janela de Configurações (abas Perfil, Áudio e vídeo, Compartilhamento de tela)
- `client/src/contexts/settingsContext.ts` + `components/SettingsProvider.tsx` + `hooks/useSettings.ts`: todas as configurações do usuário num contexto só
- `client/src/lib/devices/prefs.ts`: preferências de microfone, saída de som, câmera e processamento de áudio (salvas no navegador)
- `client/src/hooks/useScreenShare.ts`: lógica do compartilhamento de tela
- `client/src/lib/screenShare/`: `presets.ts` (qualidade), `settings.ts` (escolhas salvas), `options.ts` (opções do LiveKit), `stats.ts` (diagnóstico do codificador)
- `desktop/src/`: `main.ts` (janela segura, navegação travada ao servidor, instância única), `config.ts` (endereço do servidor em `userData/config.json`, `normalizeServerUrl`), `trust.ts` (quem é confiável: origem do servidor e a tela local de conectar), `permissions.ts` (só o servidor recebe mídia/tela), `capture.ts` (lista telas/janelas por IPC e `setDisplayMediaRequestHandler` com a escolha pré-definida e áudio `loopback`), `connect.ts` + `static/connect.html|js` (tela "Conectar"), `preload.ts` (ponte `window.siriusDesktop`; em sandbox só pode importar "electron", então os nomes dos canais IPC são repetidos), `menu.ts` (inclui a opção "sem borda amarela"), `windowState.ts`; em `main.ts`, o único `disable-features` do app (lista `disabledFeatures`, porque a flag só pode aparecer uma vez); `electron-builder.yml` (instaladores), `build/icon.png`
- Microfone: `client/src/lib/devices/prefs.ts` (inclui `advancedNoiseFilter`; `toAudioProcessing` pede mono); filtro RNNoise em `client/src/lib/audio/` (`rnnoiseProcessor.ts` é um `TrackProcessor` do LiveKit com AudioContext próprio a 48 kHz, só carregado por import dinâmico; `micNoiseFilter.ts` liga/desliga numa fila; `noiseFilterStatus.ts` situação para a UI) e `components/MicNoiseFilter.tsx` (dentro do `<LiveKitRoom>`). Dependência `@sapphi-red/web-noise-suppressor`: o filtro usa `?url` do worklet e dos `.wasm` dela.
- Tela: presets em `lib/screenShare/presets.ts` (inclui `smooth` e `ultra`, 60 fps); `options.ts` desliga `backupCodec` e usa uma camada só.
- Efeitos sonoros: `client/src/lib/sounds/` (`catalog.ts` receitas das notas, `engine.ts` Web Audio com um AudioContext só e `playSound(nome)` que nunca lança erro, `settings.ts` ligado/volume salvos no navegador); `hooks/useSoundSettings.ts`; `components/CallSounds.tsx` (entrar/sair/outras pessoas, dentro do `<LiveKitRoom>`); os sons de mutar/ensurdecer/sair tocam em `ControlBar`, os de compartilhar em `useScreenShare`. Sem arquivos de áudio: manter assim.
- `client/src/components/ScreenSourcePicker.tsx` + `hooks/useScreenShare.ts`: só no app desktop, o botão de compartilhar abre o seletor, o app guarda a escolha e então o LiveKit chama `getDisplayMedia`
- Em produção o servidor também entrega o site (`client/dist`). Veja DEPLOY.md.
