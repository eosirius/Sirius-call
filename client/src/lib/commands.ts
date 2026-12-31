import { isTextOnly, voiceChannels } from "./channels";
import type { Channel, Group } from "./api";
import { can } from "./roles";
import type { SettingsTabId } from "../components/settings/settingsTabs";

/** Um item da paleta de comandos (Ctrl+K). */
export interface Command {
  id: string;
  kind: "channel" | "constellation" | "action";
  title: string;
  subtitle?: string;
  /** Palavras extras que também encontram o comando (ex.: "microfone" encontra "Configurações"). */
  keywords?: string;
  /** Aparece, mas não dá para executar (ex.: o canal em que a pessoa já está). */
  disabled?: boolean;
  /** Id do grupo do item: dá a figura da constelação desenhada ao lado dele. */
  glyphSeed?: string;
  /** A foto da constelação (se tiver), desenhada no lugar da figura. */
  glyphIcon?: string | null;
  run: () => void;
}

export interface CommandContext {
  groups: Group[];
  /** Constelação que está sendo vista agora. */
  viewed: Group | null;
  /** Sala (LiveKit) da chamada atual, para marcar o canal em que a pessoa está. */
  currentRoom?: string;
  joinChannel: (channel: Channel) => void;
  /** Abre o chat de texto de um canal (sem entrar na chamada). */
  openChat?: (channel: Channel) => void;
  viewGroup: (groupId: string) => void;
  openSettings: (tab?: SettingsTabId) => void;
  openAddGroup: () => void;
  openQuickRoom: () => void;
  /** Abre a lista de atalhos de teclado. */
  openShortcuts?: () => void;
  openNotifications?: () => void;
  inviteTo: (group: Group) => void;
  toggleMembers: () => void;
  /** Editar nome e foto da constelação (só aparece para quem tem a permissão). */
  editGroup?: (group: Group) => void;
  /** Abre a tela detalhada de membros (só aparece para quem tem a permissão). */
  manageMembers?: () => void;
  /** A pessoa tem conta (não é convidado): só então aparecem os atalhos das abas que são só de conta (Conta e segurança). */
  isAccount?: boolean;
  /** Troca o status (só contas). Sem isso os comandos de status não aparecem. */
  setStatus?: (presence: StatusShortcutMode, minutes?: number) => void;
  /** Abre a lista de amigos (só contas). */
  openFriends?: () => void;
  /** Os amigos, para abrir a conversa direta pela busca. */
  friends?: { id: string; name: string; subtitle: string; open: () => void }[];
  /** Marca todos os canais como lidos (Shift+Esc). Sem isso o comando não aparece. */
  markAllRead?: () => void;
  /** Baixa a conversa do canal de texto aberto em .txt. Só existe com um canal de constelação aberto; o `label` é o nome dele. */
  exportChat?: { label: string; run: () => void };
  /** Sem isso o comando "Sair da conta" não aparece (dentro da chamada, quem sai é o botão de desligar). */
  logout?: () => void;
}

export type StatusShortcutMode = "online" | "dnd" | "invisible";

/** Trocar o status direto pela paleta: o tempo (minutos) só vale para Não perturbar; os outros duram até você mudar. */
export const STATUS_SHORTCUTS: readonly { id: string; presence: StatusShortcutMode; minutes?: number; title: string; subtitle: string; keywords: string }[] = [
  { id: "dnd-1h", presence: "dnd", minutes: 60, title: "Não perturbar por 1 hora", subtitle: "Sem sons nem avisos até o tempo acabar", keywords: "status silenciar silencio foco concentrar nao perturbar dnd uma hora" },
  { id: "dnd", presence: "dnd", title: "Não perturbar", subtitle: "Sem sons nem avisos até você mudar o status", keywords: "status silenciar silencio foco concentrar nao perturbar dnd" },
  { id: "online", presence: "online", title: "Ficar disponível", subtitle: "Volta o status normal", keywords: "status disponivel online voltar normal" },
  { id: "invisible", presence: "invisible", title: "Ficar invisível", subtitle: "Os outros te veem como offline", keywords: "status invisivel offline esconder" },
];

/** O aviso depois de trocar o status pela paleta. */
export function statusNotice(presence: StatusShortcutMode, minutes?: number): string {
  if (presence === "dnd") return minutes === 60 ? "Não perturbar por 1 hora." : minutes ? `Não perturbar por ${minutes} min.` : "Não perturbar ligado.";
  return presence === "invisible" ? "Você está invisível." : "Você está disponível.";
}

/** Um atalho da paleta para cada aba das Configurações que ainda não tinha o seu (perfil, temas e áudio/vídeo já têm). */
export const SETTINGS_SHORTCUTS: readonly { tab: SettingsTabId; title: string; subtitle: string; keywords: string; accountOnly?: boolean }[] = [
  { tab: "account", title: "Conta e segurança", subtitle: "Senha, e-mail, celular, verificação em duas etapas e sessões", keywords: "senha trocar email e-mail celular telefone 2fa duas etapas autenticador sessoes dispositivos usuario nome conta seguranca", accountOnly: true },
  { tab: "sounds", title: "Sons do app", subtitle: "Efeitos, volume, notificação sonora e soundboard", keywords: "sons efeitos volume notificacao som aviso pacote soundboard audio" },
  { tab: "collection", title: "Coleção e conquistas", subtitle: "Conquistas, banners, molduras, avatares, selos e figurinhas", keywords: "colecao conquistas banners molduras avatares selos figurinhas premios progresso" },
  { tab: "app", title: "Aplicativo", subtitle: "Instalar no celular, baixar para Windows, atualizações e tutorial", keywords: "instalar baixar app aplicativo windows android apk iniciar com o sistema atualizar tutorial rever" },
  { tab: "screen", title: "Transmissão de tela", subtitle: "Qualidade, assistir automático e silenciar avisos ao transmitir", keywords: "tela compartilhar transmitir transmissao qualidade fps assistir automatico animacoes desempenho" },
];

/** Tira acentos e maiúsculas: "Constelação" e "constelacao" se encontram. */
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function peopleText(count: number): string {
  return count === 1 ? "1 pessoa em chamada" : `${count} pessoas em chamada`;
}

/** Monta a lista de comandos: canais da constelação atual, canais das outras, constelações e ações. */
export function buildCommands(ctx: CommandContext): Command[] {
  const commands: Command[] = [];

  // Entrar numa chamada: só canais de voz e de palco (canal de texto não tem chamada).
  const channelCommands = (group: Group): Command[] =>
    voiceChannels(group).map((channel) => {
      const here = ctx.currentRoom !== undefined && channel.room === ctx.currentRoom;
      const online = channel.participants.length;
      return {
        id: `channel:${channel.id}`,
        kind: "channel",
        title: channel.name,
        subtitle: here
          ? `${group.name} · você está aqui`
          : `${group.name} · canal de voz${online > 0 ? ` · ${peopleText(online)}` : ""}`,
        keywords: "entrar canal voz chamada",
        disabled: here,
        glyphSeed: group.id,
        glyphIcon: group.icon,
        run: () => ctx.joinChannel(channel),
      };
    });

  const chatCommands = (group: Group): Command[] =>
    ctx.openChat
      ? group.channels.map((channel) => ({
          id: `chat:${channel.id}`,
          kind: "channel" as const,
          title: isTextOnly(channel) ? `#${channel.name}` : `Chat de ${channel.name}`,
          subtitle: `${group.name} · ${isTextOnly(channel) ? (channel.private ? "canal de texto privado" : "canal de texto") : "mensagens de texto"}`,
          keywords: "chat mensagem mensagens texto conversa escrever",
          glyphSeed: group.id,
          glyphIcon: group.icon,
          run: () => ctx.openChat?.(channel),
        }))
      : [];

  if (ctx.viewed) commands.push(...channelCommands(ctx.viewed), ...chatCommands(ctx.viewed));
  for (const group of ctx.groups) {
    if (group.id !== ctx.viewed?.id) commands.push(...channelCommands(group));
  }

  for (const group of ctx.groups) {
    if (group.id === ctx.viewed?.id) continue;
    commands.push({
      id: `constellation:${group.id}`,
      kind: "constellation",
      title: `Ir para ${group.name}`,
      subtitle: `Constelação · ${group.channels.length === 1 ? "1 canal" : `${group.channels.length} canais`}`,
      keywords: "constelacao grupo trocar",
      glyphSeed: group.id,
      glyphIcon: group.icon,
      run: () => ctx.viewGroup(group.id),
    });
  }

  commands.push(
    {
      id: "action:settings",
      kind: "action",
      title: "Configurações do app",
      subtitle: "Perfil, aparência e coleção",
      keywords: "configuracoes ajustes geral perfil tema colecao",
      run: () => ctx.openSettings("profile"),
    },
    {
      id: "action:call-settings",
      kind: "action",
      title: "Áudio, vídeo e transmissão",
      subtitle: "Microfone, câmera, som e compartilhamento de tela",
      keywords: "configuracoes chamada microfone camera som ruido tela qualidade transmitir",
      run: () => ctx.openSettings("audio-video"),
    },
    {
      id: "action:profile",
      kind: "action",
      title: "Editar perfil",
      subtitle: "Avatar e foto",
      keywords: "avatar foto orion boneco estrela escura nome",
      run: () => ctx.openSettings("profile"),
    },
    {
      id: "action:appearance",
      kind: "action",
      title: "Temas",
      subtitle: "Escuro, Azul, Nebulosa e as cores básicas (Preto, Branco, Azul, Rosa)",
      keywords: "tema temas cores escuro azul nebulosa preto branco rosa basico visual aparencia",
      run: () => ctx.openSettings("appearance"),
    },
    ...SETTINGS_SHORTCUTS.filter((shortcut) => !shortcut.accountOnly || ctx.isAccount).map((shortcut) => ({
      id: `settings:${shortcut.tab}`,
      kind: "action" as const,
      title: shortcut.title,
      subtitle: `Configurações · ${shortcut.subtitle}`,
      keywords: shortcut.keywords,
      run: () => ctx.openSettings(shortcut.tab),
    })),
    {
      id: "action:add-group",
      kind: "action",
      title: "Nova constelação ou convite",
      subtitle: "Criar uma constelação ou entrar com um convite",
      keywords: "grupo criar entrar codigo link adicionar",
      run: ctx.openAddGroup,
    },
    {
      id: "action:quick-room",
      kind: "action",
      title: "Sala rápida",
      subtitle: "Conversa avulsa, fora das constelações",
      keywords: "temporaria avulsa sala",
      run: ctx.openQuickRoom,
    },
    ...(ctx.openNotifications
      ? [
          {
            id: "action:notifications",
            kind: "action" as const,
            title: "Notificações",
            subtitle: "Histórico de menções, mensagens, pedidos e conquistas",
            keywords: "avisos sino historico notificacoes alertas",
            run: ctx.openNotifications,
          },
        ]
      : []),
    ...(ctx.openShortcuts
      ? [
          {
            id: "action:shortcuts",
            kind: "action" as const,
            title: "Atalhos de teclado",
            subtitle: "Shift + ? em qualquer tela",
            keywords: "teclas ajuda atalho tecla rapida comandos",
            run: ctx.openShortcuts,
          },
        ]
      : []),
    {
      id: "action:members",
      kind: "action",
      title: "Mostrar ou esconder a lista de membros",
      subtitle: ctx.viewed ? `Quem está em ${ctx.viewed.name}` : undefined,
      keywords: "membros tripulacao pessoas amigos online offline lista",
      run: ctx.toggleMembers,
    }
  );

  const editable = ctx.viewed;
  if (editable && ctx.editGroup && can(editable, "group.edit")) {
    const edit = ctx.editGroup;
    commands.push({
      id: "action:edit-group",
      kind: "action",
      title: "Editar nome e foto da constelação",
      subtitle: editable.name,
      keywords: "foto imagem icone galeria universo nome renomear constelacao editar",
      glyphSeed: editable.id,
      glyphIcon: editable.icon,
      run: () => edit(editable),
    });
  }
  if (ctx.viewed && ctx.manageMembers && can(ctx.viewed, "members.manage")) {
    commands.push({
      id: "action:manage-members",
      kind: "action",
      title: "Gerenciar membros",
      subtitle: "Tabela com datas de entrada, convites usados e cargos",
      keywords: "membros gerenciar gestao tabela expulsar banir convite entrada cargo",
      run: ctx.manageMembers,
    });
  }

  if (ctx.markAllRead) {
    commands.push({
      id: "action:mark-all-read",
      kind: "action",
      title: "Marcar tudo como lido",
      subtitle: "Zera as mensagens não lidas de todos os canais (Shift+Esc)",
      keywords: "lido lidas ler nao lidas notificacoes limpar zerar mensagens",
      run: ctx.markAllRead,
    });
  }

  const setStatus = ctx.setStatus;
  if (setStatus) {
    for (const status of STATUS_SHORTCUTS) {
      commands.push({
        id: `status:${status.id}`,
        kind: "action",
        title: status.title,
        subtitle: `Status · ${status.subtitle}`,
        keywords: status.keywords,
        run: () => setStatus(status.presence, status.minutes),
      });
    }
  }

  if (ctx.exportChat) {
    commands.push({
      id: "action:export-chat",
      kind: "action",
      title: "Baixar a conversa deste canal (.txt)",
      subtitle: `${ctx.exportChat.label} · só o que está carregado neste aparelho`,
      keywords: "baixar exportar salvar conversa chat historico texto txt arquivo backup download",
      run: ctx.exportChat.run,
    });
  }

  if (ctx.openFriends) {
    commands.push({
      id: "action:friends",
      kind: "action",
      title: "Amigos",
      subtitle: "Pedidos, status e mensagens diretas",
      keywords: "amigo amigos pedido adicionar online bloquear dm direta",
      run: ctx.openFriends,
    });
  }
  for (const friend of ctx.friends ?? []) {
    commands.push({
      id: `dm:${friend.id}`,
      kind: "action",
      title: `Mensagem para ${friend.name}`,
      subtitle: friend.subtitle,
      keywords: "mensagem direta dm conversar amigo chat texto",
      run: friend.open,
    });
  }

  const invitable = ctx.viewed;
  if (invitable && can(invitable, "invites.manage")) {
    commands.push({
      id: "action:invite",
      kind: "action",
      title: "Convidar amigos",
      subtitle: `Para ${invitable.name}`,
      keywords: "convite link codigo",
      run: () => ctx.inviteTo(invitable),
    });
  }

  const logout = ctx.logout;
  if (logout) {
    commands.push({
      id: "action:logout",
      kind: "action",
      title: "Sair da conta",
      keywords: "logout deslogar",
      run: logout,
    });
  }

  return commands;
}

/**
 * Filtra pelo que foi digitado. Cada palavra digitada precisa aparecer no comando.
 * Quem começa com a palavra vem primeiro; empates mantêm a ordem original.
 */
export function filterCommands(commands: Command[], query: string): Command[] {
  const tokens = normalizeText(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return commands;

  const ranked: { command: Command; rank: number; index: number }[] = [];
  commands.forEach((command, index) => {
    const title = normalizeText(command.title);
    const haystack = `${title} ${normalizeText(command.subtitle ?? "")} ${normalizeText(command.keywords ?? "")}`;
    if (!tokens.every((token) => haystack.includes(token))) return;
    const rank = title.startsWith(tokens[0]) ? 0 : title.includes(tokens[0]) ? 1 : 2;
    ranked.push({ command, rank, index });
  });

  ranked.sort((a, b) => a.rank - b.rank || a.index - b.index);
  return ranked.map((item) => item.command);
}
