import type { GroupRecord } from "../storage/types.js";
import { subjectOfIdentity } from "../profile/activity.js";
import { channelRoomName } from "./groups.js";
import { nameInGroup, nicknameOf } from "./nicknames.js";
import { permissionsOf, roleOf, staffOf, type Permission, type Role } from "./roles.js";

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
}

export interface ChannelView {
  id: string;
  name: string;
  /** Nome da sala de chamada no LiveKit (é com ele que o app compara "em que canal estou"). */
  room: string;
  participants: ParticipantView[];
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
  memberCount: number;
  channels: ChannelView[];
}

/** Monta o que o app mostra: grupos da pessoa, cada canal com quem está conectado nele. */
export function buildGroupViews(groups: GroupRecord[], rooms: RoomPresence[], subjectId: string): GroupView[] {
  const byName = new Map(rooms.map((r) => [r.name, r.participants]));

  return groups.map((group) => {
    const role = roleOf(group, subjectId) ?? "member";
    return {
      id: group.id,
      name: group.name,
      icon: group.icon ?? null,
      isOwner: role === "owner",
      role,
      permissions: permissionsOf(role),
      nickname: nicknameOf(group, subjectId),
      staff: staffOf(group),
      memberCount: group.memberIds.length,
      channels: group.channels.map((channel) => {
        const room = channelRoomName(channel.id);
        // Em cada canal vale o apelido que a pessoa tem NESTA constelação (o nome vindo do LiveKit é o de quando ela entrou).
        const participants = (byName.get(room) ?? []).map((p) => {
          const who = subjectOfIdentity(p.identity);
          return { ...p, name: nameInGroup(group, who, p.name), role: roleOf(group, who) ?? ("member" as const) };
        });
        return { id: channel.id, name: channel.name, room, participants };
      }),
    };
  });
}
