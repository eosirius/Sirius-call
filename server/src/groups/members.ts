import { isGuestId } from "../auth/sessions.js";
import { presenceOf, visibleMode } from "../friends/friends.js";
import { customStatusOf, type CustomStatusView } from "../friends/customStatus.js";
import type { CallRoom } from "../friends/view.js";
import { subjectOfIdentity } from "../profile/activity.js";
import { birthdayOf } from "../profile/birthday.js";
import { getPublicProfile } from "../profile/profile.js";
import type { DbStore } from "../storage/database.js";
import { channelRoomName } from "./groups.js";
import { activeTimeout } from "./moderation.js";
import { nicknameOf } from "./nicknames.js";
import { fail, ok, type GroupResult } from "./result.js";
import { can, outranks, rankOf, standingOf, type Role } from "./roles.js";

/** O que a lista mostra de cada pessoa: em chamada (num canal desta constelação), online (com o app aberto) ou offline (ou invisível). */
export type MemberStatus = "in-call" | "online" | "idle" | "dnd" | "offline";

/** Como a pessoa entrou. "unknown" = membro antigo, de antes de o app registrar isso. */
export type MemberOrigin = { type: "creator" } | { type: "invite"; code: string } | { type: "unknown" };

/** O que o servidor sabe agora sobre quem está conectado (as salas do LiveKit e as conexões de tempo real). */
export interface PresenceContext {
  rooms: CallRoom[];
  isOnline: (id: string) => boolean;
}

/** Uma pessoa da tripulação, para a lista completa (quem está ou não numa chamada). */
export interface MemberView {
  id: string;
  /** O nome mostrado NESTA constelação: o apelido da pessoa aqui, ou o nome da conta se não tem. */
  name: string;
  /** O nome da conta, quando a pessoa usa um apelido aqui (para ninguém se passar por outra pessoa); senão null. */
  realName: string | null;
  /** Convidado: nome temporário, sem conta, sem cargo acima de Tripulante. */
  guest: boolean;
  role: Role;
  /** Ids dos cargos personalizados da pessoa, do mais alto ao mais baixo. */
  roleIds: string[];
  /** Quem pediu (o Comandante) pode mudar os cargos personalizados desta pessoa (só contas). */
  canSetRoles: boolean;
  avatar: string | null;
  banner: string | null;
  frame: string | null;
  badge: string | null;
  /** "Sobre mim" da conta (null = vazio; convidado não tem). */
  bio: string | null;
  /** Aniversário da conta (só dia e mês; null = não informou ou convidado). */
  birthday: { day: number; month: number } | null;
  status: MemberStatus;
  /** Status personalizado (null se não tem, venceu ou a pessoa está invisível para quem pede). */
  customStatus: CustomStatusView | null;
  /** Quando entrou na constelação (ms), ou null se é um membro antigo e a data não foi registrada. */
  joinedAt: number | null;
  /** SÓ para quem tem "members.manage" (o Comandante), senão null: o @usuário, a criação da conta e como a pessoa entrou. */
  username: string | null;
  accountCreatedAt: number | null;
  origin: MemberOrigin | null;
  /** Quem pediu pode expulsar esta pessoa DA CONSTELAÇÃO (tem a permissão e nível maior). */
  canKick: boolean;
  /** Quem pediu pode tirar esta pessoa DA CHAMADA (ela continua na constelação). */
  canDisconnect: boolean;
  /** Quem pediu pode BANIR esta pessoa (só contas, e com nível maior). */
  canBan: boolean;
  /** Até quando esta pessoa está em timeout (ms), ou null. Todos veem (é o ⏱ ao lado do nome). */
  timeoutUntil: number | null;
  /** Quem pediu pode pôr esta pessoa em timeout (ou tirar). */
  canTimeout: boolean;
  /** Quem pediu (o Comandante) pode passar o comando a esta pessoa (só contas). */
  canTransfer: boolean;
  /** Quem pediu pode mudar o cargo desta pessoa (só o Comandante, e só de contas). */
  canSetRole: boolean;
}

/** Todos os membros do grupo, do cargo mais alto para o mais baixo (e por nome). Qualquer membro pode ver a lista. */
export function listMembers(db: DbStore, actorId: string, groupId: string, presence: PresenceContext): GroupResult<MemberView[]> {
  const data = db.get();
  const group = data.groups.find((g) => g.id === groupId);
  const actorRole = group ? standingOf(group, actorId) : null;
  if (!group || !actorRole) return fail("not-found");

  const manage = can(actorRole, "members.manage");
  const groupRooms = new Set(group.channels.map((c) => channelRoomName(c.id)));
  const inGroupCall = new Set<string>();
  const inAnyCall = new Set<string>();
  for (const room of presence.rooms) {
    for (const p of room.participants) {
      const who = subjectOfIdentity(p.identity);
      inAnyCall.add(who);
      if (groupRooms.has(room.name)) inGroupCall.add(who);
    }
  }

  const views: MemberView[] = [];
  for (const id of group.memberIds) {
    const standing = standingOf(group, id);
    if (!standing) continue;
    const role = standing.role;
    const guest = isGuestId(id);
    const name = guest
      ? (data.sessions.find((s) => s.subjectId === id)?.displayName ?? "Convidado")
      : (data.users.find((u) => u.id === id)?.username ?? null);
    if (name === null) continue; // conta que não existe mais
    const nickname = guest ? null : nicknameOf(group, id);
    const profile = getPublicProfile(db, { kind: guest ? "guest" : "user", subjectId: id });
    const below = id !== actorId && outranks(actorRole, standing);
    const account = guest ? undefined : data.users.find((u) => u.id === id);
    const join = group.memberInfo?.[id];
    // Quem está invisível aparece offline (como na lista de amigos); para a própria pessoa, que está pedindo a lista, vale online.
    const hidden = id !== actorId && presenceOf(db, id) === "invisible";
    const here = presence.isOnline(id) || inAnyCall.has(id) || id === actorId;
    const status: MemberStatus = hidden ? "offline" : inGroupCall.has(id) ? "in-call" : here ? visibleMode(presenceOf(db, id)) : "offline";
    // Sem registro: se o Comandante nunca recebeu o comando de outra pessoa, ele criou o grupo (data = criação); os demais são membros antigos.
    const legacyCreator = !join && group.ownerId === id && !(group.audit ?? []).some((a) => a.action === "owner.transfer");
    const joinedAt = join ? join.joinedAt : legacyCreator ? group.createdAt : null;
    const origin: MemberOrigin = join
      ? join.via === "invite" && join.code
        ? { type: "invite", code: join.code }
        : { type: "creator" }
      : legacyCreator
        ? { type: "creator" }
        : { type: "unknown" };
    views.push({
      id,
      name: nickname ?? name,
      realName: nickname && nickname.toLowerCase() !== name.toLowerCase() ? name : null,
      guest,
      role,
      roleIds: standing.roleIds,
      canSetRoles: actorRole?.role === "owner" && !guest,
      ...profile,
      bio: account?.bio ?? null,
      birthday: account ? birthdayOf(db, id) : null,
      status,
      customStatus: hidden || guest ? null : customStatusOf(db, id),
      joinedAt,
      username: manage && account ? account.usernameKey : null,
      accountCreatedAt: manage && account ? account.createdAt : null,
      origin: manage ? origin : null,
      canKick: below && can(actorRole, "members.kick"),
      canDisconnect: below && can(actorRole, "calls.disconnect"),
      canBan: below && !guest && can(actorRole, "members.ban"),
      timeoutUntil: activeTimeout(group, id, Date.now())?.until ?? null,
      canTimeout: below && can(actorRole, "members.timeout"),
      canTransfer: id !== actorId && !guest && can(actorRole, "owner.transfer"),
      canSetRole: below && actorRole?.role === "owner" && !guest,
    });
  }
  const rankById = new Map(group.memberIds.map((id) => [id, rankOf(standingOf(group, id))]));
  return ok(views.sort((a, b) => (rankById.get(b.id) ?? 0) - (rankById.get(a.id) ?? 0) || a.name.localeCompare(b.name, "pt-BR")));
}
