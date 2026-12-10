import type { GroupRecord } from "../storage/types.js";
import { channelRoomName } from "./groups.js";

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

export interface ChannelView {
  id: string;
  name: string;
  /** Nome da sala de chamada no LiveKit (é com ele que o app compara "em que canal estou"). */
  room: string;
  participants: PresenceParticipant[];
}

export interface GroupView {
  id: string;
  name: string;
  /** True se quem pediu é o dono e pode criar/apagar canais. */
  isOwner: boolean;
  memberCount: number;
  channels: ChannelView[];
}

/** Monta o que o app mostra: grupos da pessoa, cada canal com quem está conectado nele. */
export function buildGroupViews(groups: GroupRecord[], rooms: RoomPresence[], subjectId: string): GroupView[] {
  const byName = new Map(rooms.map((r) => [r.name, r.participants]));

  return groups.map((group) => ({
    id: group.id,
    name: group.name,
    isOwner: group.ownerId === subjectId,
    memberCount: group.memberIds.length,
    channels: group.channels.map((channel) => {
      const room = channelRoomName(channel.id);
      return { id: channel.id, name: channel.name, room, participants: byName.get(room) ?? [] };
    }),
  }));
}
