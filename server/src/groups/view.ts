import type { GroupRecord } from "../storage/types.js";
import { subjectOfIdentity } from "../profile/activity.js";
import { channelKindOf, isPrivateChannel, visibleChannels } from "./channelAccess.js";
import { channelRoomName } from "./groups.js";
import { activeTimeout } from "./moderation.js";
import { nameInGroup, nicknameOf } from "./nicknames.js";
import { roleViews, type RoleView } from "./customRoles.js";
import { can, everyoneOf, permissionsOf, standingOf, staffOf, type Permission, type Role } from "./roles.js";
import { buildStageView, type StageView } from "./stage.js";
import { welcomePending } from "./welcome.js";

/** Uma pessoa conectada numa sala agora. `avatar` é o texto descrito em profile/avatars.ts, `banner` o id de profile/banners.ts `frame` o de profile/frames.ts e `badge` o de profile/badges.ts (ou null). */
export interface PresenceParticipant {
  identity: string;
  name: string;
  avatar: string | null;
  banner: string | null;
  frame: string | null;
  badge: string | null;
}

/** Quem está numa sala de chamada agora. */
export interface RoomPresence {
  name: string;
  participants: PresenceParticipant[];
}

/** Quem está numa sala, já com o cargo que a pessoa tem NESTE grupo (calculado agora, não o que ela tinha ao entrar). */
export interface ParticipantView extends PresenceParticipant {
  role: Role;
  /** Cargos personalizados da pessoa (ids), do mais alto ao mais baixo: o app usa para a cor do nome. */
  roleIds: string[];
}

export interface ChannelView {
  id: string;
  name: string;
  /** Nome da sala de chamada no LiveKit (é com ele que o app compara "em que canal estou"). */
  room: string;
  participants: ParticipantView[];
  /** Quantos tópicos ativos o canal tem agora (0 = nenhum). */
  activeThreads: number;
  /** Modo lento do canal em ms (0 = desligado). */
  slowmodeMs: number;
  /** Tópico curto do chat (null = sem tópico). */
  chatTopic: string | null;
  /** Categoria do canal (id em `GroupView.categories`), ou null. */
  categoryId: string | null;
  /** Máximo de pessoas na chamada (null = sem limite). Só canal de voz. */
  userLimit: number | null;
  /** "stage" = canal de palco (poucos falam, muitos ouvem); "voice" = canal de voz comum; "text" = canal só de texto (sem chamada). */
  type: "voice" | "stage" | "text";
  /** Só em canal de texto: o canal de voz/palco a que ele é vinculado (null = canal de texto comum). */
  linkedChannelId: string | null;
  /** Canal de texto privado: só a equipe e os cargos liberados enxergam (quem está lendo isto enxerga, senão o canal nem viria). */
  private: boolean;
  /** Os cargos liberados num canal privado. Só vai preenchido para quem pode gerir canais ("channels.edit"). */
  allowedRoles: string[];
  /** O palco (tópico, fila, quem fala), só nos canais de palco. */
  stage: StageView | null;
}

export interface GroupView {
  id: string;
  name: string;
  /** A foto da constelação ("g:<id>" da galeria, "u:<chave>" enviada) ou null (figura de constelação padrão). */
  icon: string | null;
  /** True se quem pediu é o Comandante (dono). Continua aqui por compatibilidade; o app usa `role` e `permissions`. */
  isOwner: boolean;
  /** O cargo de quem pediu neste grupo. */
  role: Role;
  /** O que o cargo de quem pediu permite (groups/roles.ts). O app só mostra botões a partir disto; quem decide é o servidor. */
  permissions: Permission[];
  /** O apelido de quem pediu NESTA constelação (null = usa o nome da conta). */
  nickname: string | null;
  /** Comandante e Oficiais (poucos ids), para o app saber o nível de quem escreveu uma mensagem. */
  staff: { id: string; role: Role }[];
  /** Cargos personalizados, do mais alto ao mais baixo (a ordem é a hierarquia). */
  roles: RoleView[];
  /** Quem tem cargo personalizado (id da pessoa -> ids dos cargos). Só quem tem algum aparece. */
  roleHolders: Record<string, string[]>;
  /** O que TODOS podem aqui (a configuração do Comandante). */
  everyone: Permission[];
  memberCount: number;
  /** Até quando quem pediu está em timeout nesta constelação (ms), ou null. */
  myTimeoutUntil: number | null;
  /** O Acolhimento desta constelação espera resposta de quem pediu (o app abre a tela de boas-vindas). */
  welcomePending: boolean;
  /** Categorias de canais (pastas da barra lateral), na ordem. */
  categories: { id: string; name: string }[];
  channels: ChannelView[];
}

/** Monta o que o app mostra: grupos da pessoa, cada canal com quem está conectado nele. */
export function buildGroupViews(
  groups: GroupRecord[],
  rooms: RoomPresence[],
  subjectId: string,
  threadCounts: Record<string, number> = {},
  /** O nome de uma pessoa na fila do palco (quem não está na sala não tem nome vindo do LiveKit). */
  nameOf: (subjectId: string) => string = () => "Alguém",
  /** Sem o LiveKit (null), a fila do palco não esconde ninguém por "não estar na sala". */
  presenceKnown: boolean = true
): GroupView[] {
  const byName = new Map(rooms.map((r) => [r.name, r.participants]));

  return groups.map((group) => {
    const standing = standingOf(group, subjectId);
    const role = standing?.role ?? "member";
    const roleHolders: Record<string, string[]> = {};
    for (const id of group.memberIds) {
      const ids = standingOf(group, id)?.roleIds ?? [];
      if (ids.length > 0) roleHolders[id] = ids;
    }
    return {
      id: group.id,
      name: group.name,
      icon: group.icon ?? null,
      isOwner: role === "owner",
      role,
      permissions: permissionsOf(standing),
      nickname: nicknameOf(group, subjectId),
      staff: staffOf(group),
      roles: roleViews(group),
      roleHolders,
      everyone: everyoneOf(group),
      memberCount: group.memberIds.length,
      myTimeoutUntil: activeTimeout(group, subjectId, Date.now())?.until ?? null,
      welcomePending: welcomePending(group, subjectId),
      categories: (group.categories ?? []).map((c) => ({ id: c.id, name: c.name })),
      channels: visibleChannels(group, subjectId).map((channel) => {
        const room = channelRoomName(channel.id);
        // Em cada canal vale o apelido que a pessoa tem NESTA constelação (o nome vindo do LiveKit é o de quando ela entrou).
        const participants = (byName.get(room) ?? []).map((p) => {
          const who = subjectOfIdentity(p.identity);
          const theirs = standingOf(group, who);
          return { ...p, name: nameInGroup(group, who, p.name), role: theirs?.role ?? ("member" as const), roleIds: theirs?.roleIds ?? [] };
        });
        const present = presenceKnown ? new Set(participants.map((p) => subjectOfIdentity(p.identity))) : null;
        const stage = buildStageView(group, channel, subjectId, present, (id) => nameInGroup(group, id, nameOf(id)));
        return {
          id: channel.id,
          name: channel.name,
          room,
          participants,
          activeThreads: threadCounts[channel.id] ?? 0,
          slowmodeMs: channel.slowmodeMs ?? 0,
          chatTopic: channel.chatTopic ?? null,
          categoryId: channel.categoryId && group.categories?.some((c) => c.id === channel.categoryId) ? channel.categoryId : null,
          userLimit: channel.userLimit ?? null,
          type: stage ? ("stage" as const) : channelKindOf(channel),
          // Só canal de texto tem vínculo e privacidade (groups/channelAccess.ts). `allowedRoles` só vai para quem gere canais.
          linkedChannelId: channel.linkedChannelId ?? null,
          private: isPrivateChannel(channel),
          allowedRoles: isPrivateChannel(channel) && can(standing, "channels.edit") ? (channel.allowedRoles ?? []) : [],
          stage,
        };
      }),
    };
  });
}
