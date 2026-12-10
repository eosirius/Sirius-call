// Formato dos dados guardados no servidor.

export interface UserRecord {
  id: string;
  /** Nome como a pessoa digitou (ex.: "Sirius"). */
  username: string;
  /** Nome em minúsculas, usado para garantir que não existam dois iguais ("Sirius" e "sirius"). */
  usernameKey: string;
  /** Hash da senha no formato "scrypt$N$r$p$salt$hash". Nunca guardamos a senha em si. */
  passwordHash: string;
  createdAt: number;
  /** Avatar da conta ("p:rigel" ou "u:<chave>"). Contas antigas não têm o campo: vale como sem avatar. */
  avatar?: string | null;
  /** Banner do perfil (id de profile/banners.ts). Só contas têm; sem o campo = sem banner. */
  banner?: string | null;
  /** Chave da foto própria usada como banner (guardada junto das fotos de avatar). Dá para trocar de banner sem perder a foto. */
  bannerPhoto?: string | null;
  /** Moldura do avatar (id de profile/frames.ts). Só contas têm; sem o campo = sem moldura. */
  frame?: string | null;
  /** Selo (título pequeno) em uso: id de profile/badges.ts. Só abre por conquista. */
  badge?: string | null;
  /** Uso medido pelo servidor (profile/activity.ts). Conta só do que aconteceu depois que o recurso entrou no ar. */
  stats?: UserStats;
  /** Conquistas já ganhas: id (profile/achievements.ts) -> quando foi ganha. Uma vez ganha, vale para sempre. */
  achievements?: Record<string, number>;
}

export interface UserStats {
  /** Segundos em chamada com pelo menos mais uma pessoa. */
  callSeconds: number;
  /** Segundos transmitindo a tela (numa chamada com mais gente). */
  streamSeconds: number;
  /** Segundos assistindo a transmissão de outra pessoa. */
  watchSeconds: number;
  /** Mensagens de chat enviadas. */
  messages: number;
  /** Quantos dias diferentes a pessoa usou o app (chamada ou chat). */
  activeDays: number;
  /** Último dia contado, "AAAA-MM-DD" no horário de Brasília. */
  lastDay: string;
}

export interface SessionRecord {
  /** Guardamos só o hash do token: quem ler o arquivo não consegue se passar por ninguém. */
  tokenHash: string;
  kind: "user" | "guest";
  /** Id da conta, ou um id temporário no caso de convidado. */
  subjectId: string;
  displayName: string;
  createdAt: number;
  expiresAt: number;
  /** Avatar de quem entrou como convidado (contas guardam o avatar na própria conta). */
  avatar?: string | null;
}

/** Um canal de voz dentro de um grupo. Cada canal é uma sala de chamada. */
export interface ChannelRecord {
  id: string;
  name: string;
  createdAt: number;
}

export interface GroupRecord {
  id: string;
  name: string;
  /** Id da conta que criou e administra o grupo. */
  ownerId: string;
  /** Quem pode ver e entrar nos canais (inclui o dono). Os convites da Etapa 4 acrescentam gente aqui. */
  memberIds: string[];
  channels: ChannelRecord[];
  createdAt: number;
}

/** Um convite para entrar num grupo. O código é o segredo: quem o tem, entra (enquanto valer). */
export interface InviteRecord {
  /** 8 letras e números sem confusão (ex.: "K7QM3XPD"). */
  code: string;
  groupId: string;
  createdBy: string;
  createdAt: number;
  /** Quando deixa de valer. null = nunca expira. */
  expiresAt: number | null;
  /** Quantas pessoas podem usar. null = sem limite. */
  maxUses: number | null;
  uses: number;
}

export interface Database {
  users: UserRecord[];
  sessions: SessionRecord[];
  groups: GroupRecord[];
  invites: InviteRecord[];
}

export function emptyDatabase(): Database {
  return { users: [], sessions: [], groups: [], invites: [] };
}
