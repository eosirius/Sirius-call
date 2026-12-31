// Cargos de uma constelação, do lado do app. O servidor é quem decide (server/src/groups/roles.ts):
// aqui só ficam os nomes, o nível (para esconder botões que não fariam nada) e atalhos para ler `group.permissions`.
import type { Channel, CustomRole, Group, Permission, Role } from "./api";

/** Como cada cargo aparece na tela. */
export const ROLE_LABEL: Record<Role, string> = {
  owner: "Comandante",
  moderator: "Oficial",
  member: "Tripulante",
};

const RANK: Record<Role, number> = { owner: 3, moderator: 2, member: 1 };

export function roleRank(role: Role | null): number {
  return role ? RANK[role] : 0;
}

/** O cargo atual pode fazer isto? (A lista vem pronta do servidor.) */
export function can(group: Group | null | undefined, permission: Permission): boolean {
  return !!group && group.permissions.includes(permission);
}

/**
 * Canais: o servidor só manda os canais que a pessoa enxerga (server/src/groups/channelAccess.ts), então estar na lista já é "ver" e "entrar".
 * Escrever também exige "chat.send"; gerir (editar, privacidade, apagar) exige "channels.edit". O servidor confere tudo de novo.
 */
export function canViewChannel(group: Group | null | undefined, channel: Pick<Channel, "id">): boolean {
  return !!group && group.channels.some((c) => c.id === channel.id);
}
export function canJoinChannel(group: Group | null | undefined, channel: Pick<Channel, "id">): boolean {
  return canViewChannel(group, channel);
}
export function canSendInChannel(group: Group | null | undefined, channel: Pick<Channel, "id">): boolean {
  return canViewChannel(group, channel) && can(group, "chat.send");
}
export function canManageChannel(group: Group | null | undefined, channel: Pick<Channel, "id">): boolean {
  return canViewChannel(group, channel) && can(group, "channels.edit");
}

/** O cargo de alguém que o servidor listou como Comandante ou Oficial; quem não está na lista é Tripulante. */
export function roleOfId(group: Group, subjectId: string): Role {
  return group.staff.find((s) => s.id === subjectId)?.role ?? "member";
}

/** Mostrar o botão "Apagar" numa mensagem de `authorId`: a própria, ou de quem tem nível menor (o servidor confere de novo). */
export function canModerateMessage(group: Group, selfId: string, authorId: string): boolean {
  if (!can(group, "messages.moderate") || authorId === selfId) return false;
  return roleRank(group.role) > roleRank(roleOfId(group, authorId));
}

// ---- Cargos personalizados -----------------------------------------------------------------------------------------

/**
 * A paleta dos cargos (os mesmos ids do servidor, groups/customRoles.ts). As classes ficam escritas por extenso
 * para o Tailwind encontrá-las; `text` colore o nome, `dot` é a bolinha/amostra.
 */
export const ROLE_COLORS: readonly { id: string; label: string; text: string; dot: string }[] = [
  { id: "slate", label: "Cinza", text: "text-slate-300", dot: "bg-slate-400" },
  { id: "red", label: "Vermelho", text: "text-red-400", dot: "bg-red-400" },
  { id: "orange", label: "Laranja", text: "text-orange-400", dot: "bg-orange-400" },
  { id: "amber", label: "Âmbar", text: "text-amber-300", dot: "bg-amber-300" },
  { id: "lime", label: "Limão", text: "text-lime-300", dot: "bg-lime-300" },
  { id: "green", label: "Verde", text: "text-green-400", dot: "bg-green-400" },
  { id: "teal", label: "Turquesa", text: "text-teal-300", dot: "bg-teal-300" },
  { id: "cyan", label: "Ciano", text: "text-cyan-300", dot: "bg-cyan-300" },
  { id: "blue", label: "Azul", text: "text-blue-400", dot: "bg-blue-400" },
  { id: "indigo", label: "Índigo", text: "text-indigo-300", dot: "bg-indigo-300" },
  { id: "violet", label: "Violeta", text: "text-violet-300", dot: "bg-violet-300" },
  { id: "fuchsia", label: "Fúcsia", text: "text-fuchsia-300", dot: "bg-fuchsia-300" },
  { id: "pink", label: "Rosa", text: "text-pink-300", dot: "bg-pink-300" },
  { id: "rose", label: "Rosé", text: "text-rose-300", dot: "bg-rose-400" },
];

/** A classe de texto da cor de um cargo (ou "" = a cor normal). */
export function roleTextClass(color: string | null | undefined): string {
  return ROLE_COLORS.find((c) => c.id === color)?.text ?? "";
}

export function roleDotClass(color: string | null | undefined): string {
  return ROLE_COLORS.find((c) => c.id === color)?.dot ?? "bg-gray-400";
}

/** Os cargos personalizados de uma pessoa, do mais alto ao mais baixo (a ordem do servidor). */
export function customRolesOf(group: Group, subjectId: string): CustomRole[] {
  const ids = group.roleHolders[subjectId];
  if (!ids || ids.length === 0) return [];
  return group.roles.filter((r) => ids.includes(r.id));
}

/** O cargo que dá a cor ao nome da pessoa: o mais alto que tem cor. */
export function colorRoleOf(group: Group | null | undefined, subjectId: string): CustomRole | null {
  if (!group) return null;
  return customRolesOf(group, subjectId).find((r) => r.color !== null) ?? null;
}

/** Mostrar o cargo de cor na frente do nome (classe vazia = sem cor). */
export function nameColorClass(group: Group | null | undefined, subjectId: string): string {
  return roleTextClass(colorRoleOf(group, subjectId)?.color);
}

/** As permissões que o Comandante pode ligar num cargo, agrupadas como no editor. A ordem aqui é a ordem na tela. */
export const PERMISSION_GROUPS: readonly { title: string; items: readonly { id: Permission; label: string; hint: string }[] }[] = [
  {
    title: "Chamada de voz",
    items: [
      { id: "call.connect", label: "Conectar", hint: "Entrar nos canais de voz da constelação." },
      { id: "call.speak", label: "Falar", hint: "Usar o microfone na chamada." },
      { id: "call.video", label: "Vídeo e tela", hint: "Ligar a câmera e compartilhar a tela." },
    ],
  },
  {
    title: "Chat",
    items: [
      { id: "chat.send", label: "Enviar mensagens", hint: "Escrever, responder, editar e mandar figurinhas." },
      { id: "chat.attach", label: "Anexar arquivos", hint: "Mandar fotos e vídeos nos canais." },
      { id: "chat.react", label: "Reagir", hint: "Reagir às mensagens com emojis." },
      { id: "chat.mention-all", label: "Mencionar todos", hint: "Usar @todos e @mencionar qualquer cargo." },
    ],
  },
  {
    title: "Canais",
    items: [
      { id: "channels.create", label: "Criar canais", hint: "Criar novos canais de voz e texto." },
      { id: "channels.edit", label: "Renomear canais", hint: "Mudar o nome dos canais (botão direito no canal)." },
      { id: "channels.delete", label: "Apagar canais", hint: "Apagar canais da constelação." },
    ],
  },
  {
    title: "Canais de palco",
    items: [
      { id: "stage.moderate", label: "Gerir o palco", hint: "Convidar e tirar speakers, fechar o palco e editar o tópico." },
      { id: "stage.speak", label: "Falar no palco", hint: "Já entra falando nos palcos, sem precisar levantar a mão." },
      { id: "stage.request", label: "Levantar a mão", hint: "Entrar na fila para pedir a palavra no palco." },
    ],
  },
  {
    title: "Moderação",
    items: [
      { id: "messages.moderate", label: "Apagar mensagens de outros", hint: "Remover mensagens de quem tem cargo menor." },
      { id: "calls.disconnect", label: "Tirar da chamada", hint: "Desconectar ou mutar alguém na chamada." },
      { id: "members.kick", label: "Expulsar membros", hint: "Tirar alguém da constelação (volta só com convite)." },
      { id: "members.timeout", label: "Dar timeout", hint: "Silenciar alguém por um tempo (sem chat nem chamada)." },
      { id: "members.ban", label: "Banir membros", hint: "Expulsar e impedir que volte por convite." },
      { id: "audit.view", label: "Ver o registro", hint: "Abrir o registro de moderação." },
      { id: "invites.manage", label: "Gerir convites", hint: "Criar e revogar convites." },
    ],
  },
];

/** Todas as permissões delegáveis (as mesmas do servidor), na ordem da tela. */
export const ASSIGNABLE_PERMISSIONS: readonly Permission[] = PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.id));

/** O que um Tripulante pode por padrão (o servidor usa isto quando o Comandante nunca mexeu em "todos"). */
export const MEMBER_DEFAULT: readonly Permission[] = ["chat.send", "chat.attach", "chat.react", "call.connect", "call.speak", "call.video", "stage.request"];
