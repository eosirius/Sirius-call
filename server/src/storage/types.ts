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
  /** Conquistas ganhas que a pessoa ainda não viu na aba Coleção (ids de profile/achievements.ts): alimenta o selo "Novo". Opcional: sem o campo = nada novo. */
  achievementsUnseen?: string[];
  /** Como a pessoa aparece para os amigos. Sem o campo = "online" (Disponível). "invisible" = aparece offline; "idle" = Ausente; "dnd" = Não perturbar (friends/friends.ts). */
  presence?: Presence;
  /** Quando o modo acima vence e a pessoa volta a "online" (ms desde 1970). Sem o campo = até ela mudar. */
  presenceUntil?: number;
  /** O "idle" (Ausente) veio da inatividade, não de uma escolha da pessoa: só então o app volta a "online" sozinho quando ela mexe. Qualquer troca manual apaga. */
  presenceAuto?: boolean;
  /** Mensagens salvas (lista pessoal, chat/saved.ts): só o endereço; o texto é lido na hora. Sem o campo = nenhuma. */
  savedMessages?: SavedMessageRecord[];
  /** Status personalizado (texto curto + emoji, com prazo opcional): friends/customStatus.ts. Sem o campo = sem status. */
  customStatus?: CustomStatusRecord;
  /** E-mail de recuperação, sempre em minúsculas e único entre as contas. Só entra aqui depois de confirmado por código. Opcional: sem ele a conta entra só com usuário e senha. */
  email?: string | null;
  /** Quando o e-mail foi confirmado. Presente sempre que `email` está. */
  emailVerifiedAt?: number | null;
  /** E-mail que a pessoa pediu para vincular e ainda não confirmou (com o código enviado a ele). */
  pendingEmail?: PendingContact | null;
  /** Celular de recuperação (por SMS), no formato internacional "+5511999999999" e único entre as contas. Só entra aqui depois de confirmado por código. Opcional. */
  phone?: string | null;
  phoneVerifiedAt?: number | null;
  pendingPhone?: PendingContact | null;
  /** Código de redefinição de senha em andamento (enviado ao e-mail ou celular confirmado). */
  passwordReset?: CodeRecord | null;
  /** Quando a senha foi trocada pela última vez (conta antiga = sem o campo). */
  passwordChangedAt?: number | null;
  /** Quando o nome de usuário foi trocado pela última vez (sem o campo = nunca trocou). Só uma troca a cada 72 horas. */
  nameChangedAt?: number | null;
  /** Verificação em duas etapas (app autenticador). Sem o campo ou null = desligada. */
  totp?: TotpRecord | null;
  /** "Sobre mim": texto curto do perfil (até 190 caracteres), visível a quem divide uma constelação com a pessoa. Veja profile/bio.ts. */
  bio?: string;
  /** Aniversário (só dia e mês, sem ano), visível a quem divide uma constelação com a pessoa. Opcional, sem migração. Veja profile/birthday.ts. */
  birthday?: { day: number; month: number };
  /** Notas privadas sobre outras contas (id -> texto até 256). Só o dono lê; opcional, sem migração. Veja friends/notes.ts. */
  notes?: Record<string, string>;
  /** Quanto a pessoa quer ser avisada (por conversa direta, constelação e canal). Sem o campo = tudo. */
  notify?: NotifyPrefs;
  /** Aparelhos que receberão aviso mesmo com o app fechado (Web Push). */
  pushSubs?: PushSubscriptionRecord[];
  /** Apps nativos (hoje só o app Android, via FCM) que receberão aviso com o app fechado. Veja push/native.ts. */
  nativePush?: NativePushRecord[];
}

export type NotifyLevel = "all" | "mentions" | "none";

export interface NotifyPrefs {
  /** Conversas diretas ("mentions" não existe nelas e vale como "all"). */
  dm: NotifyLevel;
  /** Por constelação (id do grupo). */
  groups: Record<string, NotifyLevel>;
  /** Por canal (id do canal); vale mais que o da constelação. */
  channels: Record<string, NotifyLevel>;
  /** Horário silencioso (opcional: ausente = desligado). */
  quiet?: QuietHours;
}

/** Faixa do dia sem avisos, em minutos desde a meia-noite (horário de Brasília). `from` > `to` passa da meia-noite. */
export interface QuietHours {
  from: number;
  to: number;
}

/** Um app nativo inscrito para aviso: o token que o FCM (Android) ou o APNs (iOS) deu ao aparelho. */
export interface NativePushRecord {
  kind: "fcm" | "apns";
  token: string;
  createdAt: number;
  /** Para a pessoa reconhecer o aparelho. */
  userAgent?: string;
}

/** Uma inscrição de Web Push: o endereço que o navegador do aparelho nos deu e as chaves para cifrar o aviso. */
export interface PushSubscriptionRecord {
  endpoint: string;
  /** Chave pública do aparelho (base64url, 65 bytes). */
  p256dh: string;
  /** Segredo de autenticação (base64url, 16 bytes). */
  auth: string;
  createdAt: number;
  /** Para a pessoa reconhecer o aparelho. */
  userAgent?: string;
}

/** Verificação em duas etapas por código de app autenticador (TOTP, RFC 6238). */
export interface TotpRecord {
  /** Segredo em base32, cifrado em repouso ("v1.iv.tag.texto", AES-256-GCM). Nunca sai do servidor depois de ativada. */
  secret: string;
  /** Quando a pessoa provou com um código que o app está certo. null = configuração ainda não concluída. */
  enabledAt: number | null;
  /** Último intervalo de 30 s aceito: o mesmo código não vale duas vezes. */
  lastStep: number;
  /** Hashes (sha256) dos códigos de backup ainda não usados. */
  backup: string[];
}

/** Um código temporário enviado por e-mail ou SMS. Nunca guardamos o código: só um HMAC com sal (auth/codes.ts). */
export interface CodeRecord {
  salt: string;
  hash: string;
  expiresAt: number;
  sentAt: number;
  /** Tentativas erradas. Ao passar do limite o código deixa de valer. */
  attempts: number;
}

/** Um e-mail ou celular que ainda aguarda a confirmação por código. */
export interface PendingContact extends CodeRecord {
  value: string;
}

/** Os modos do menu de status: Disponível, Ausente, Não perturbar e Invisível. */
export type Presence = "online" | "idle" | "dnd" | "invisible";

/** Um pedido de amizade ou uma amizade. `a` e `b` são os dois ids em ordem alfabética (um registro por par). */
export interface FriendshipRecord {
  a: string;
  b: string;
  /** Quem enviou o pedido. */
  requesterId: string;
  status: "pending" | "accepted";
  createdAt: number;
  /** Quando o pedido foi aceito. */
  acceptedAt?: number;
}

/** `blockerId` bloqueou `blockedId`: não recebe pedidos dele, e os dois não trocam mensagens diretas. */
export interface BlockRecord {
  blockerId: string;
  blockedId: string;
  createdAt: number;
}

/**
 * Solicitação de mensagem: quando duas pessoas que NÃO são amigas (mas dividem uma constelação) trocam mensagens, a primeira
 * conversa vira uma solicitação. Quem escreveu (`from`) manda só texto e até DM_REQUEST_LIMIT mensagens; `to` aceita (ou
 * responde, o que também aceita) ou recusa. Veja friends/dm.ts.
 */
export interface DmRequest {
  from: string;
  to: string;
  status: "pending" | "accepted" | "declined";
  /** Mensagens que `from` já mandou enquanto estava pendente. */
  sent: number;
  at: number;
}

/** O que o servidor sabe de uma conversa direta (as mensagens em si ficam no armazenamento de mensagens, como as dos canais). */
export interface DmState {
  lastId: number;
  lastAt: number;
  lastAuthorId: string;
  /** Começo da última mensagem (para a lista de amigos mostrar uma prévia). */
  lastBody: string;
  /** Por pessoa: mensagens do outro que ela ainda não leu. */
  unread: Record<string, number>;
  /** Por pessoa: a última mensagem que ela já tinha visto quando abriu a conversa. */
  reads: Record<string, number>;
  /** Só nas conversas entre quem não é amigo (ou deixou de ser). */
  request?: DmRequest;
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
  /** Dias seguidos de uso até `lastDay` (sem o campo = 1 se já usou). Para o valor de hoje use `currentStreak` (profile/activity.ts). */
  streak?: number;
  /** O maior número de dias seguidos que a pessoa já teve. */
  bestStreak?: number;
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
  /** Último pedido autenticado (atualizado no máximo a cada poucos minutos). Alimenta "Sessões ativas". */
  lastSeenAt?: number;
  /** O navegador/aparelho que entrou (cabeçalho User-Agent, cortado). Só para a pessoa reconhecer a sessão. */
  userAgent?: string;
  /** O endereço de rede de onde entrou, com o final apagado (ex.: "187.12.34.x"). */
  ipHint?: string;
}

/** Um canal de voz dentro de um grupo. Cada canal é uma sala de chamada. */
/** Uma mensagem que a pessoa salvou para ler depois. */
export interface SavedMessageRecord {
  channelId: string;
  messageId: number;
  savedAt: number;
}

/** Status personalizado de uma conta. `until` (ms) = quando some sozinho; sem ele vale até a pessoa mudar ou apagar. */
export interface CustomStatusRecord {
  text: string;
  emoji: string | null;
  until?: number;
}

export interface ChannelRecord {
  id: string;
  name: string;
  createdAt: number;
  /** Modo lento: intervalo mínimo (ms) entre mensagens de cada pessoa neste canal. Sem o campo ou 0 = desligado. */
  slowmodeMs?: number;
  /**
   * Tipo do canal: sem o campo = canal de voz (chamada + o chat embutido dele); "stage" = canal de palco (groups/stage.ts);
   * "text" = canal SÓ de texto (sem chamada), com chat próprio (groups/channelAccess.ts).
   */
  type?: "stage" | "text";
  /** Só em canal de texto: o canal de voz ou de palco a que ele é vinculado ("Chat do canal de voz"). Vinculado herda a privacidade pública. */
  linkedChannelId?: string;
  /** Só em canal de texto sem vínculo: privado = só o Comandante, os Oficiais, quem pode gerir canais e quem tem um cargo de `allowedRoles`. */
  private?: boolean;
  /** Ids de cargos personalizados que enxergam o canal privado (vazio = só a equipe). Cargos apagados saem daqui. */
  allowedRoles?: string[];
  /** Só nos canais de palco: tópico, fila de "levantar mão" e quem fala. */
  stage?: StageRecord;
  /** Só em canal de voz: máximo de PESSOAS na chamada (2 a 99). Sem o campo = sem limite. Quem pode tirar gente da chamada entra mesmo cheio. */
  userLimit?: number;
  /** Tópico curto do chat (até `CHANNEL_TOPIC_MAX` caracteres), mostrado no alto do chat. Canais de palco usam o tópico do palco. */
  chatTopic?: string;
  /** Categoria (pasta) do canal na barra lateral: id em `GroupRecord.categories`. Sem o campo = fora de categoria. Só organização, não muda acesso. */
  categoryId?: string;
}

/** Uma categoria de canais. A ordem do array `GroupRecord.categories` é a ordem na barra lateral. */
export interface CategoryRecord {
  id: string;
  name: string;
}

/**
 * O palco de um canal de palco. Poucos falam (speakers e moderadores), muitos ouvem (plateia). Quem manda no LiveKit é o servidor:
 * a plateia entra com o token sem permissão de publicar; ao ser convidada, a permissão muda na hora (sem reconectar).
 */
export interface StageRecord {
  topic: string | null;
  description: string | null;
  /** Palco fechado: ninguém levanta a mão e só os moderadores seguem com voz. Sem o campo = aberto. */
  closed?: boolean;
  /** Promove sozinho quem espera na fila há esta quantidade de minutos (0 ou sem o campo = desligado). */
  autoPromoteMin?: number;
  /** Quem foi convidado a falar (ids). Vale só nesta "sessão" do palco: fechar ou esvaziar o palco zera. */
  speakers?: string[];
  /** Quem tem "stage.speak" (entra falando) mas pediu para sair do palco ou foi removido nesta sessão. */
  benched?: string[];
  /** A fila de "levantar mão", do mais antigo para o mais novo. */
  queue?: { id: string; at: number }[];
}

/** Uma pessoa em "timeout" na constelação: sem escrever, reagir nem entrar em chamadas até `until`. */
export interface TimeoutRecord {
  /** Quando acaba (ms). */
  until: number;
  /** Quem aplicou (id da pessoa, ou "automod"). */
  by: string;
  at: number;
  reason: string | null;
}

export type AutomodRuleType = "words" | "links" | "spam" | "mentions" | "new-users";
/** O que fazer quando a regra pega: apagar (a mensagem nem chega a sair), só avisar no registro ou dar timeout. */
export type AutomodAction = "delete" | "alert" | "timeout";

/** Uma regra do AutoMod (uma por tipo). Os campos que valem dependem do tipo (groups/automod.ts). */
export interface AutomodRuleRecord {
  type: AutomodRuleType;
  enabled: boolean;
  action: AutomodAction;
  /** Duração do timeout (ms), quando `action` é "timeout". */
  durationMs?: number;
  /** words: as palavras (sem acento e em minúsculas; `*` vale por qualquer sequência de letras). */
  words?: string[];
  /** links: os domínios permitidos (sem eles, todo link é barrado). */
  allowedDomains?: string[];
  /** spam: quantas mensagens... */
  count?: number;
  /** ...em quantos segundos. */
  windowSec?: number;
  /** mentions: o máximo de menções por mensagem. */
  max?: number;
  /** new-users: contas com menos horas que isso têm as mensagens retidas para revisão. */
  hours?: number;
}

/** Mensagem de conta nova retida para um moderador aprovar ou recusar. */
export interface HeldMessageRecord {
  id: string;
  at: number;
  authorId: string;
  authorName: string;
  channelId: string;
  channelName: string;
  body: string;
}

export interface AutomodRecord {
  rules: AutomodRuleRecord[];
  held: HeldMessageRecord[];
}

export interface GroupRecord {
  id: string;
  name: string;
  /** Categorias de canais (groups/categories.ts), na ordem da barra lateral. Sem o campo = nenhuma; sem migração. */
  categories?: CategoryRecord[];
  /** Webhooks de entrada dos canais (groups/webhooks.ts). Sem o campo = nenhum; sem migração. */
  webhooks?: WebhookRecord[];
  /** Id da conta que criou e administra o grupo. */
  ownerId: string;
  /** Quem pode ver e entrar nos canais (inclui o dono). Os convites da Etapa 4 acrescentam gente aqui. */
  memberIds: string[];
  /**
   * Os Oficiais (moderadores) do grupo. Sem o campo = nenhum (grupos antigos continuam valendo, sem migração).
   * Quem manda é groups/roles.ts: dono, convidado e quem saiu do grupo nunca contam como Oficial, mesmo que o id esteja aqui.
   */
  moderatorIds?: string[];
  /** Contas banidas desta constelação: não entram por convite enquanto estiverem aqui. Sem o campo = ninguém banido. */
  bans?: BanRecord[];
  /** Registro de moderação (groups/audit.ts), só as últimas entradas. Sem o campo = vazio. */
  audit?: AuditEntry[];
  channels: ChannelRecord[];
  createdAt: number;
  /**
   * A foto da constelação: "g:<id>" (galeria do universo, groups/icons.ts) ou "u:<chave>" (foto enviada pelo Comandante).
   * Sem o campo (grupos antigos) ou null = sem foto: o app mostra a figura de constelação de sempre.
   */
  icon?: string | null;
  /**
   * Quando e como cada pessoa entrou (id da pessoa -> registro). Só existe para quem entrou depois que este recurso foi ao ar
   * (e para o criador de grupos novos); quem não tem registro é membro antigo: a data de entrada é desconhecida.
   */
  memberInfo?: Record<string, MemberJoin>;
  /**
   * Apelido de cada pessoa NESTA constelação (id da conta -> apelido). Vale só aqui: não muda o nome da conta nem o de
   * outras constelações. Sem o campo, ou sem a pessoa na lista = usa o nome da conta. Só contas têm apelido.
   */
  nicknames?: Record<string, string>;
  /**
   * Cargos personalizados (groups/customRoles.ts). A ORDEM da lista é a hierarquia: o primeiro é o mais alto (abaixo do Oficial).
   * Sem o campo = nenhum cargo personalizado (grupos antigos continuam valendo, sem migração).
   */
  roles?: RoleRecord[];
  /** Quem tem quais cargos personalizados (id da conta -> ids de cargos). Só contas; sem a pessoa na lista = só o que todos têm. */
  roleAssignments?: Record<string, string[]>;
  /** O que TODOS os membros podem (o "@todos" do editor de cargos). Sem o campo = o padrão (groups/roles.ts, MEMBER_DEFAULT). */
  everyonePermissions?: string[];
  /** Versão da lista acima: sem o campo (salva antes dos canais de palco) = "stage.request" continua valendo para todos. */
  everyoneRev?: number;
  /** Quem está em timeout (id da pessoa -> registro). Vale pelo relógio: o que já passou de `until` não conta (groups/moderation.ts). */
  timeouts?: Record<string, TimeoutRecord>;
  /** AutoMod: regras e fila de mensagens retidas (groups/automod.ts). Sem o campo = tudo desligado. */
  automod?: AutomodRecord;
  /** Acolhimento (tela de boas-vindas para quem entra, groups/welcome.ts). Sem o campo = desligado. */
  welcomeScreen?: WelcomeScreenRecord;
  /** Quem já respondeu (ou pulou) o Acolhimento: id da pessoa -> respostas. Fica mesmo se a pessoa sai: quem volta não vê de novo. */
  welcomeAnswers?: Record<string, WelcomeAnswerRecord>;
}

export type WelcomeQuestionType = "single_choice" | "multiple_choice" | "text" | "channel_select";

/** Uma opção de pergunta de escolha. `roleId` = o cargo personalizado que quem escolhe esta opção recebe (só contas). */
export interface WelcomeOptionRecord {
  id: string;
  label: string;
  roleId?: string | null;
}

export interface WelcomeQuestionRecord {
  id: string;
  text: string;
  type: WelcomeQuestionType;
  /** Só nas perguntas de escolha. */
  options: WelcomeOptionRecord[];
  required: boolean;
  /** Só em `channel_select`: o canal sugerido (já vem marcado). */
  channelId?: string | null;
}

export interface WelcomeScreenRecord {
  enabled: boolean;
  title: string;
  description: string;
  /** Imagem do topo: "g:<id>" da galeria do universo (groups/icons.ts), ou null. */
  image: string | null;
  questions: WelcomeQuestionRecord[];
  /** Desde quando está ligado: só quem entrou DEPOIS disto vê a tela (quem já estava na constelação não é incomodado). */
  since: number;
  updatedAt: number;
}

/** O que uma pessoa respondeu: pergunta -> id da opção (escolha única), ids (várias), texto ou id de canal. */
export interface WelcomeAnswerRecord {
  at: number;
  /** Pulou a tela inteira (só vale quando nenhuma pergunta é obrigatória). */
  skipped?: boolean;
  answers: Record<string, string | string[]>;
}

/** Um cargo personalizado de uma constelação: criado e dado pelo Comandante. */
export interface RoleRecord {
  id: string;
  name: string;
  /** Id da paleta de cores (groups/customRoles.ts, ROLE_COLORS) ou null = sem cor (cor padrão do texto). */
  color: string | null;
  /** Um emoji ao lado do nome, ou null. */
  icon: string | null;
  /** Mostra os membros do cargo num grupo à parte na lista de membros. */
  hoist: boolean;
  /** Qualquer membro pode @mencionar o cargo (senão, só quem tem a permissão de mencionar todos). */
  mentionable: boolean;
  /** Permissões que o cargo soma às de todos (só as que o Comandante pode delegar: groups/roles.ts, ASSIGNABLE_PERMISSIONS). */
  permissions: string[];
  createdAt: number;
}

/** Como uma pessoa entrou na constelação. */
export interface MemberJoin {
  joinedAt: number;
  /** "creator" = criou a constelação; "invite" = entrou com um convite (o código fica gravado mesmo que o convite seja revogado depois). */
  via: "creator" | "invite";
  code?: string;
}

/** Alguém banido de uma constelação (só contas: o id de convidado é temporário). */
export interface BanRecord {
  userId: string;
  /** Quem baniu (para a regra de nível ao desbanir). */
  bannedBy: string;
  bannedAt: number;
}

/** O que foi feito, no registro de moderação. */
export type AuditAction =
  | "role.set"
  | "call.disconnect"
  | "call.mute"
  | "member.kick"
  | "member.ban"
  | "member.unban"
  | "owner.transfer"
  | "group.edit"
  | "channel.create"
  | "channel.delete"
  | "channel.rename"
  | "channel.privacy"
  | "channel.reorder"
  | "category.edit"
  | "role.create"
  | "role.edit"
  | "role.delete"
  | "role.assign"
  | "invite.revoke"
  | "message.remove"
  | "member.timeout"
  | "member.untimeout"
  | "channel.slowmode"
  | "automod.edit"
  | "automod.trigger"
  | "automod.alert"
  | "automod.review"
  | "stage.invite"
  | "stage.remove"
  | "stage.close"
  | "stage.open"
  | "stage.edit"
  | "webhook.create"
  | "webhook.delete"
  | "webhook.regenerate";

/** Uma linha do registro de moderação. Os nomes são os de quando aconteceu (ficam mesmo que a pessoa saia ou troque de nome). */
export interface AuditEntry {
  /** Cresce de 1 em 1 dentro do grupo (serve para paginar). */
  id: number;
  at: number;
  action: AuditAction;
  actorId: string;
  actorName: string;
  targetId: string | null;
  targetName: string | null;
  /** Complemento curto: o cargo novo, o nome do canal... (conforme a ação). */
  detail: string | null;
}

/**
 * Webhook de entrada: um endereço secreto (`/api/webhooks/<id>/<token>`) que posta texto num canal de texto da constelação
 * (para integrar GitHub, Render, scripts...). Só o hash SHA-256 do token fica gravado; o token aparece uma vez, ao criar.
 * A mensagem sai com `authorId` = `wh_<id>` (nunca é uma conta: não tem cargo, não menciona @todos, qualquer moderador apaga).
 */
export interface WebhookRecord {
  /** 16 caracteres hexadecimais. */
  id: string;
  channelId: string;
  name: string;
  /** SHA-256 (hex) do token. */
  tokenHash: string;
  createdBy: string;
  createdAt: number;
  /** Última mensagem postada (atualizado no máximo a cada 10 min, para não gravar o banco a cada uso). */
  lastUsedAt?: number;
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

/** Uma opção de enquete: o id é "o1".."o10" (estável: os votos apontam para ele). */
export interface PollOption {
  id: string;
  text: string;
}

/**
 * Uma enquete do chat. A mensagem do canal (`messageId`) carrega só o texto "📊 pergunta"; os dados e os votos ficam aqui, no
 * documento principal (as alterações são serializadas por `db.update`, então dois votos ao mesmo tempo não se perdem). Chave
 * em `Database.polls`: `<canal>:<id da mensagem>`. Veja chat/polls.ts.
 */
export interface PollRecord {
  channelId: string;
  messageId: number;
  question: string;
  options: PollOption[];
  /** Quem votou -> as opções escolhidas (uma só, ou várias se `multiple`). */
  votes: Record<string, string[]>;
  /** Voto secreto: o servidor nunca diz quem votou em quê. */
  anonymous: boolean;
  multiple: boolean;
  closed: boolean;
  closedAt: number | null;
  closedBy: string | null;
  createdBy: string;
  createdAt: number;
}

/** Resposta de presença num evento. */
export type RsvpAnswer = "yes" | "maybe" | "no";

/**
 * Um evento marcado num canal de constelação (/evento). A mensagem do canal leva só "📅 título"; o evento fica em
 * `Database.events`, chave `<canal>:<id da mensagem>`. Veja chat/events.ts.
 */
export interface EventRecord {
  channelId: string;
  messageId: number;
  title: string;
  description: string;
  /** Início, em milissegundos (instante absoluto; cada pessoa vê no relógio dela). */
  startsAt: number;
  createdBy: string;
  createdAt: number;
  /** Quem respondeu -> a resposta. */
  rsvps: Record<string, RsvpAnswer>;
  cancelled: boolean;
  cancelledAt: number | null;
  /** Quando os avisos (15 min antes e na hora) já saíram: o vigia nunca avisa duas vezes. */
  notifiedBefore?: number;
  notifiedStart?: number;
}

/** Um lembrete pessoal (/lembrar). Dispara uma vez e some. Veja chat/reminders.ts. */
export interface ReminderRecord {
  /** 4 caracteres hexadecimais, único por pessoa: é o que se digita em "/lembrar cancelar". */
  id: string;
  userId: string;
  /** Onde foi criado (o aviso leva a pessoa de volta para lá). */
  channelId: string;
  text: string;
  dueAt: number;
  createdAt: number;
  /** Ninguém recebeu o aviso (sem app aberto e sem push): tenta de novo a partir daqui, até 24 h depois do horário. */
  retryAt?: number;
}

export interface Database {
  users: UserRecord[];
  sessions: SessionRecord[];
  groups: GroupRecord[];
  invites: InviteRecord[];
  friendships: FriendshipRecord[];
  blocks: BlockRecord[];
  /** Conversas diretas, pela id `dm:<idA>:<idB>` (friends/dm.ts). */
  dms: Record<string, DmState>;
  /** Enquetes (opcional: sem migração). Chave `<canal>:<id da mensagem>`. */
  polls?: Record<string, PollRecord>;
  /** Eventos das constelações (opcional: sem migração). Chave `<canal>:<id da mensagem>`. */
  events?: Record<string, EventRecord>;
  /** Lembretes ativos de todas as pessoas (opcional: sem migração). */
  reminders?: ReminderRecord[];
}

export function emptyDatabase(): Database {
  return { users: [], sessions: [], groups: [], invites: [], friendships: [], blocks: [], dms: {} };
}
