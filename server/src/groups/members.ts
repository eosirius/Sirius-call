import { isGuestId } from "../auth/sessions.js";
import { getPublicProfile } from "../profile/profile.js";
import type { DbStore } from "../storage/database.js";
import { fail, ok, type GroupResult } from "./result.js";
import { can, outranks, rankOf, roleOf, type Role } from "./roles.js";

/** Uma pessoa da tripulação, para a lista completa (quem está ou não numa chamada). */
export interface MemberView {
  id: string;
  name: string;
  /** Convidado: nome temporário, sem conta, sem cargo acima de Tripulante. */
  guest: boolean;
  role: Role;
  avatar: string | null;
  banner: string | null;
  frame: string | null;
  badge: string | null;
  /** Quem pediu pode expulsar esta pessoa DA CONSTELAÇÃO (tem a permissão e nível maior). */
  canKick: boolean;
  /** Quem pediu pode tirar esta pessoa DA CHAMADA (ela continua na constelação). */
  canDisconnect: boolean;
  /** Quem pediu pode BANIR esta pessoa (só contas, e com nível maior). */
  canBan: boolean;
  /** Quem pediu (o Comandante) pode passar o comando a esta pessoa (só contas). */
  canTransfer: boolean;
  /** Quem pediu pode mudar o cargo desta pessoa (só o Comandante, e só de contas). */
  canSetRole: boolean;
}

/** Todos os membros do grupo, do cargo mais alto para o mais baixo (e por nome). Qualquer membro pode ver a lista. */
export function listMembers(db: DbStore, actorId: string, groupId: string): GroupResult<MemberView[]> {
  const data = db.get();
  const group = data.groups.find((g) => g.id === groupId);
  const actorRole = group ? roleOf(group, actorId) : null;
  if (!group || !actorRole) return fail("not-found");

  const views: MemberView[] = [];
  for (const id of group.memberIds) {
    const role = roleOf(group, id);
    if (!role) continue;
    const guest = isGuestId(id);
    const name = guest
      ? (data.sessions.find((s) => s.subjectId === id)?.displayName ?? "Convidado")
      : (data.users.find((u) => u.id === id)?.username ?? null);
    if (name === null) continue; // conta que não existe mais
    const profile = getPublicProfile(db, { kind: guest ? "guest" : "user", subjectId: id });
    const below = id !== actorId && outranks(actorRole, role);
    views.push({
      id,
      name,
      guest,
      role,
      ...profile,
      canKick: below && can(actorRole, "members.kick"),
      canDisconnect: below && can(actorRole, "calls.disconnect"),
      canBan: below && !guest && can(actorRole, "members.ban"),
      canTransfer: id !== actorId && !guest && can(actorRole, "owner.transfer"),
      canSetRole: below && actorRole === "owner" && !guest,
    });
  }
  return ok(views.sort((a, b) => rankOf(b.role) - rankOf(a.role) || a.name.localeCompare(b.name, "pt-BR")));
}
