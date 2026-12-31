import type { NotifyLevel, NotifyPrefs } from "./notify/levels";

const API_BASE = import.meta.env.VITE_API_URL ?? "";

/** Erro de uma chamada ao servidor. `status` é o código HTTP (0 quando o servidor nem respondeu). */
/** Status que a API usa para "recebi, mas a mensagem ficou na fila de revisão do AutoMod". */
export const HELD_STATUS = 202;

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

// ---- Sessão de login ----------------------------------------------------------------------------

let authToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

/** Define o token da sessão. Ele passa a ser enviado em todas as chamadas seguintes. */
export function setAuthToken(token: string | null): void {
  authToken = token;
}

/** Chamado quando o servidor recusa a sessão atual (venceu ou foi encerrada): hora de pedir login de novo. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

// ---- Tipos --------------------------------------------------------------------------------------

/** Dados necessários para entrar em uma sala do LiveKit. */
export interface Session {
  token: string;
  url: string;
  /** Nome da sala no LiveKit (identifica a sala atual). */
  room: string;
  username: string;
  /** Como a sala aparece no topo da tela, ex.: "# geral". */
  title: string;
  /** Nome do grupo, quando a sala é um canal de grupo. */
  subtitle: string | null;
  /** O que o seu cargo permite na chamada (ausente = tudo). O servidor aplica de verdade; o app só desliga os botões. */
  canSpeak?: boolean;
  canVideo?: boolean;
  /** Só nos canais de palco: o papel de quem entra (a plateia entra sem poder falar). */
  stageRole?: StageRole;
}

/** Onde entrar: uma sala rápida (pelo nome) ou um canal de grupo (pelo id). */
export type JoinTarget = { kind: "room"; room: string } | { kind: "channel"; channelId: string } | { kind: "call"; callId: string };

export interface Participant {
  identity: string;
  name: string;
  /** "p:rigel" (boneco de Órion), "u:<chave>" (foto) ou null. Veja lib/avatars/descriptor.ts. */
  avatar?: string | null;
  /** Id do banner do perfil (veja lib/banners/catalog.ts) ou null. */
  banner?: string | null;
  /** Id da moldura do avatar (veja lib/frames/catalog.ts) ou null. */
  frame?: string | null;
  /** Id do selo (veja lib/badges/catalog.ts) ou null. */
  badge?: string | null;
  /** O cargo desta pessoa NESTE grupo (o servidor calcula na hora). Ausente em salas rápidas. */
  role?: Role;
  /** Cargos personalizados desta pessoa NESTE grupo (ids, do mais alto ao mais baixo). Ausente em salas rápidas. */
  roleIds?: string[];
}

/** Cargo numa constelação: Comandante (dono), Oficial (moderador) ou Tripulante. */
export type Role = "owner" | "moderator" | "member";

/** O que um cargo pode fazer. O servidor manda a lista pronta; o app só decide o que mostrar. */
export type Permission =
  | "channels.create"
  | "channels.edit"
  | "channels.delete"
  | "group.delete"
  | "roles.manage"
  | "invites.manage"
  | "members.kick"
  | "members.timeout"
  | "calls.disconnect"
  | "messages.moderate"
  | "members.ban"
  | "audit.view"
  | "owner.transfer"
  | "group.edit"
  | "members.manage"
  | "chat.send"
  | "chat.attach"
  | "chat.react"
  | "chat.mention-all"
  | "call.connect"
  | "call.speak"
  | "call.video"
  | "stage.moderate"
  | "stage.speak"
  | "stage.request";

/** Um cargo personalizado da constelação (criado pelo Comandante). A ordem da lista é a hierarquia: o primeiro é o mais alto. */
export interface CustomRole {
  id: string;
  name: string;
  /** Id da paleta (lib/roles.ts, ROLE_COLORS) ou null = cor padrão do texto. */
  color: string | null;
  /** Um emoji ao lado do nome, ou null. */
  icon: string | null;
  /** Mostra quem tem o cargo num grupo à parte na lista de membros. */
  hoist: boolean;
  /** Qualquer membro pode @mencionar o cargo. */
  mentionable: boolean;
  permissions: Permission[];
}

export interface Channel {
  id: string;
  name: string;
  /** Nome da sala no LiveKit, para comparar com `Session.room`. */
  room: string;
  /** Quem está conectado agora. */
  participants: Participant[];
  /** Quantos tópicos ativos o canal tem agora (ausente = nenhum). */
  activeThreads?: number;
  /** Modo lento do canal em ms (ausente ou 0 = desligado). */
  slowmodeMs?: number;
  /** Tópico curto do chat do canal (null/ausente = sem tópico). */
  chatTopic?: string | null;
  /** Categoria (pasta) do canal na barra lateral: id em `Group.categories` (null/ausente = fora de categoria). */
  categoryId?: string | null;
  /** Só canal de voz: máximo de pessoas na chamada (null/ausente = sem limite). */
  userLimit?: number | null;
  /** "stage" = canal de palco (poucos falam, muitos ouvem); "text" = canal só de texto (sem chamada); ausente ou "voice" = canal de voz comum. */
  type?: "voice" | "stage" | "text";
  /** Só em canal de texto: o canal de voz/palco a que ele é vinculado ("Chat do canal de voz"); null/ausente = texto comum. */
  linkedChannelId?: string | null;
  /** Canal de texto privado: só a equipe e os cargos liberados enxergam. */
  private?: boolean;
  /** Cargos liberados num canal privado. Só vem preenchido para quem pode gerir canais. */
  allowedRoles?: string[];
  /** O palco (tópico, fila, quem fala). Só nos canais de palco. */
  stage?: StageView | null;
}

/** O papel de alguém num palco: moderador (gere o palco), speaker (fala) ou plateia (só ouve). */
export type StageRole = "moderator" | "speaker" | "audience";

export interface StageQueueItem {
  id: string;
  name: string;
  /** Quando levantou a mão (ms). */
  at: number;
}

export interface StageView {
  topic: string | null;
  description: string | null;
  closed: boolean;
  /** Minutos de espera até a promoção automática (0 = desligada). */
  autoPromoteMin: number;
  /** Ids de quem modera o palco. */
  moderators: string[];
  /** Ids de quem fala sem ser moderador. */
  speakers: string[];
  /** A fila de "levantar mão", do mais antigo para o mais novo. */
  queue: StageQueueItem[];
  myRole: StageRole;
  myHand: boolean;
  canModerate: boolean;
  /** Dá para levantar a mão agora (tem a permissão, o palco está aberto e você está na plateia). */
  canRequest: boolean;
}

export interface ChannelCategory {
  id: string;
  name: string;
}

export interface Group {
  id: string;
  name: string;
  /** A foto da constelação: "g:<id>" (galeria do universo), "u:<chave>" (foto enviada) ou null (figura de constelação padrão). */
  icon: string | null;
  /** True se você é o Comandante (dono). Para decidir o que mostrar, use `permissions` (lib/roles.ts `can`). */
  isOwner: boolean;
  /** Seu cargo nesta constelação. */
  role: Role;
  /** O que o seu cargo permite. */
  permissions: Permission[];
  /** Seu apelido NESTA constelação (null = você aparece com o nome da conta). */
  nickname: string | null;
  /** Comandante e Oficiais (quem não está aqui é Tripulante). */
  staff: { id: string; role: Role }[];
  /** Cargos personalizados, do mais alto ao mais baixo. */
  roles: CustomRole[];
  /** Quem tem cargo personalizado (id da pessoa -> ids dos cargos, do mais alto ao mais baixo). */
  roleHolders: Record<string, string[]>;
  /** O que TODOS os membros podem nesta constelação. */
  everyone: Permission[];
  memberCount: number;
  /** Até quando VOCÊ está em timeout nesta constelação (ms), ou null. */
  myTimeoutUntil?: number | null;
  /** O Acolhimento desta constelação espera a sua resposta (o app abre a tela de boas-vindas). */
  welcomePending?: boolean;
  /** Categorias de canais (pastas da barra lateral), na ordem. */
  categories?: ChannelCategory[];
  channels: Channel[];
}

export interface Invite {
  /** 8 letras e números, ex.: "K7QM3XPD". */
  code: string;
  createdAt: number;
  /** null = não expira. */
  expiresAt: number | null;
  /** null = sem limite de usos. */
  maxUses: number | null;
  uses: number;
  /** Você pode revogar este convite (Oficial só revoga os próprios). */
  canRevoke?: boolean;
}

export type MemberStatus = "in-call" | "online" | "idle" | "dnd" | "offline";

/** Como a pessoa entrou: criou a constelação, usou o convite com este código, ou "unknown" (membro antigo, de antes do registro). */
export type MemberOrigin = { type: "creator" } | { type: "invite"; code: string } | { type: "unknown" };

/** Uma pessoa da tripulação (a lista completa, esteja ou não numa chamada). */
export interface GroupMember {
  id: string;
  /** "Sobre mim" da conta (null/ausente = vazio). */
  bio?: string | null;
  /** Aniversário da conta (só dia e mês; null/ausente = não informou). */
  birthday?: { day: number; month: number } | null;
  /** O nome mostrado nesta constelação (o apelido da pessoa aqui, ou o nome da conta). */
  name: string;
  /** O nome da conta, quando a pessoa usa um apelido aqui; senão null. */
  realName: string | null;
  guest: boolean;
  role: Role;
  avatar: string | null;
  banner: string | null;
  frame: string | null;
  badge: string | null;
  /** Em chamada (num canal desta constelação), online (app aberto) ou offline (ou invisível). */
  status: MemberStatus;
  /** Status personalizado (null se não tem, venceu ou a pessoa está invisível). */
  customStatus?: CustomStatus | null;
  /** Quando entrou na constelação, ou null em membros antigos (a data não foi registrada). */
  joinedAt: number | null;
  /** Só o Comandante recebe estes três (para os outros vêm null): o @usuário, quando a conta foi criada e como a pessoa entrou. */
  username: string | null;
  accountCreatedAt: number | null;
  origin: MemberOrigin | null;
  /** Você pode expulsar esta pessoa DA CONSTELAÇÃO (ela perde o acesso e só volta com convite). */
  canKick: boolean;
  /** Você pode tirar esta pessoa DA CHAMADA (ela continua na constelação e pode entrar de novo). */
  canDisconnect: boolean;
  /** Você pode BANIR esta pessoa (só contas; sai da constelação e não volta por convite enquanto banida). */
  canBan: boolean;
  /** Até quando esta pessoa está em timeout (ms), ou null. */
  timeoutUntil: number | null;
  /** Você pode pôr esta pessoa em timeout (ou tirar). */
  canTimeout: boolean;
  /** Você (o Comandante) pode passar o comando a esta pessoa (só contas). */
  canTransfer: boolean;
  /** Você pode dar ou tirar o cargo de Oficial desta pessoa. */
  canSetRole: boolean;
  /** Cargos personalizados da pessoa (ids, do mais alto ao mais baixo). */
  roleIds: string[];
  /** Você (o Comandante) pode dar cargos personalizados a esta pessoa (só contas). */
  canSetRoles: boolean;
}

/** Resposta de login, cadastro e convidado. */
export interface AuthSession {
  token: string;
  kind: "user" | "guest";
  displayName: string;
  expiresAt: number;
  /** Id da pessoa (o mesmo que aparece como autor das mensagens do chat). */
  id: string;
  avatar: string | null;
  banner?: string | null;
  frame?: string | null;
  badge?: string | null;
}

export interface AuthUser {
  /** Id da pessoa (o mesmo que aparece como autor das mensagens do chat). */
  id: string;
  kind: "user" | "guest";
  displayName: string;
  avatar: string | null;
  /** Só contas têm banner. */
  banner?: string | null;
  /** Só contas têm moldura. */
  frame?: string | null;
  /** Só contas têm selo. */
  badge?: string | null;
}

export interface RoomInfo {
  name: string;
  numParticipants: number;
  participants: Participant[];
}

export interface ServerConfig {
  /** Como os e-mails saem: "log" = nenhum provedor configurado (o código só aparece no log do servidor). */
  emailDelivery?: "resend" | "smtp" | "log";
  smsDelivery?: "twilio" | "log";
  /** Link (https) do instalador do app de computador, quando o servidor tem um configurado. */
  desktopDownloadUrl?: string | null;
  androidDownloadUrl?: string | null;
  /** Limites de foto e vídeo no chat (bytes), definidos pelo servidor (CHAT_IMAGE_MAX_MB e CHAT_VIDEO_MAX_MB). */
  chatMedia?: { imageMaxBytes: number; videoMaxBytes: number };
}

// ---- Chamada base -------------------------------------------------------------------------------

async function request<T>(path: string, init: RequestInit = {}, extraHeaders: Record<string, string> = {}): Promise<T> {
  const headers = new Headers(init.headers);
  for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value);
  const sentToken = authToken;
  if (sentToken) headers.set("Authorization", `Bearer ${sentToken}`);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch {
    throw new ApiError("Não foi possível falar com o servidor. Ele está rodando?", 0);
  }

  const data: unknown = await res.json().catch(() => null);

  if (!res.ok) {
    const message =
      data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : `Erro ${res.status} ao falar com o servidor.`;

    // 401 com uma sessão enviada = a sessão não vale mais. (Sem sessão, 401 é só "senha ou código errado".)
    if (res.status === 401 && sentToken && sentToken === authToken) unauthorizedHandler?.();

    throw new ApiError(message, res.status);
  }

  return data as T;
}

function postJson<T>(path: string, body: unknown, extraHeaders: Record<string, string> = {}): Promise<T> {
  return request<T>(
    path,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
    extraHeaders
  );
}

// ---- Endpoints ----------------------------------------------------------------------------------

// Webhooks de entrada (só o Comandante). O token só vem ao criar ou gerar de novo.
export interface WebhookView {
  id: string;
  channelId: string;
  name: string;
  createdAt: number;
  createdBy: string;
  lastUsedAt: number | null;
}
export interface WebhookSecret {
  webhook: WebhookView;
  token: string;
  /** "/api/webhooks/<id>/<token>": junte com o endereço do site. */
  path: string;
}
export const WEBHOOK_LIMITS = { perChannel: 10, perGroup: 25 } as const;

const webhooksPath = (groupId: string) => `/api/groups/${encodeURIComponent(groupId)}/webhooks`;

export async function fetchWebhooks(groupId: string): Promise<WebhookView[]> {
  return (await request<{ webhooks: WebhookView[] }>(webhooksPath(groupId))).webhooks;
}
export function createWebhook(groupId: string, channelId: string, name: string): Promise<WebhookSecret> {
  return postJson<WebhookSecret>(`/api/groups/${encodeURIComponent(groupId)}/channels/${encodeURIComponent(channelId)}/webhooks`, { name });
}
export function regenerateWebhook(groupId: string, webhookId: string): Promise<WebhookSecret> {
  return postJson<WebhookSecret>(`${webhooksPath(groupId)}/${encodeURIComponent(webhookId)}/regenerate`, {});
}
export async function deleteWebhook(groupId: string, webhookId: string): Promise<void> {
  await request<{ ok: true }>(`${webhooksPath(groupId)}/${encodeURIComponent(webhookId)}`, { method: "DELETE" });
}
/** O endereço completo para colar no outro serviço. */
export function webhookUrl(path: string): string {
  return `${API_BASE || window.location.origin}${path}`;
}

export function fetchConfig(): Promise<ServerConfig> {
  return request<ServerConfig>("/api/config");
}

export function registerAccount(username: string, password: string, avatar?: string): Promise<AuthSession> {
  return postJson<AuthSession>("/api/auth/register", { username, password, avatar });
}

/** A senha estava certa, mas a conta tem verificação em duas etapas: falta o código do app autenticador. */
export interface TwoFactorChallenge {
  twoFactorRequired: true;
}

export function isTwoFactorChallenge(result: AuthSession | TwoFactorChallenge): result is TwoFactorChallenge {
  return "twoFactorRequired" in result;
}

/** Entra. Com 2FA ligado, a primeira chamada (sem `code`) devolve o desafio; a segunda leva o código (ou um código de backup). */
export function loginAccount(username: string, password: string, code?: string): Promise<AuthSession | TwoFactorChallenge> {
  return postJson<AuthSession | TwoFactorChallenge>("/api/auth/login", { username, password, ...(code ? { code } : {}) });
}

export function loginGuest(displayName: string, avatar?: string): Promise<AuthSession> {
  return postJson<AuthSession>("/api/auth/guest", { displayName, avatar });
}

export function fetchMe(): Promise<AuthUser> {
  return request<AuthUser>("/api/auth/me");
}

export function logoutRequest(): Promise<void> {
  return postJson<void>("/api/auth/logout", {});
}

// ---- Conta e segurança: e-mail, celular e senha ---------------------------------------------------

/** Por onde um código pode ir: e-mail ou celular (SMS). */
export type ContactChannel = "email" | "phone";

export interface AccountOverview {
  username: string;
  /** Quando o nome foi trocado pela última vez (null = nunca). */
  nameChangedAt: number | null;
  /** Quando dá para trocar o nome de novo (ms), ou null se já dá agora. Só uma troca a cada 72 horas. */
  nameChangeAvailableAt: number | null;
  email: string | null;
  emailVerified: boolean;
  /** E-mail pedido que ainda aguarda o código. */
  pendingEmail: string | null;
  phone: string | null;
  phoneVerified: boolean;
  pendingPhone: string | null;
  canResetByEmail: boolean;
  canResetBySms: boolean;
  /** "log" = o servidor ainda não tem provedor: o código aparece só no log dele (modo de teste). */
  delivery: { email: "resend" | "smtp" | "log"; sms: "twilio" | "log" };
  /** Verificação em duas etapas (app autenticador). */
  twoFactor: { enabled: boolean; enabledAt: number | null; backupLeft: number };
}

export function fetchAccount(): Promise<AccountOverview> {
  return request<AccountOverview>("/api/account");
}

/** Pede o código para vincular (ou trocar) o e-mail ou o celular. A senha atual confirma que é você. */
export function startContactLink(channel: ContactChannel, value: string, password: string): Promise<{ value: string; ttlMinutes: number }> {
  return postJson(`/api/account/${channel}`, { value, password });
}

export function confirmContactLink(channel: ContactChannel, code: string): Promise<{ value: string }> {
  return postJson(`/api/account/${channel}/confirm`, { code });
}

export function cancelContactLink(channel: ContactChannel): Promise<void> {
  return postJson<void>(`/api/account/${channel}/cancel`, {});
}

export function removeContact(channel: ContactChannel, password: string): Promise<void> {
  return postJson<void>(`/api/account/${channel}/remove`, { password });
}

/** Troca o nome de usuário (4 a 24 caracteres, uma vez a cada 72 horas). A senha atual confirma que é você. */
export function changeUsername(username: string, password: string): Promise<{ username: string; nameChangedAt: number; nameChangeAvailableAt: number }> {
  return postJson("/api/account/username", { username, password });
}

/** Troca a senha sabendo a atual. As outras sessões (outros aparelhos) são encerradas. */
// ---- Verificação em duas etapas e sessões ativas ----

export interface TwoFactorSetup {
  /** O segredo em base32, para digitar no app autenticador. */
  secret: string;
  secretGrouped: string;
  /** O endereço otpauth:// (alguns apps abrem ao tocar). */
  otpauth: string;
}

export function setupTwoFactor(password: string): Promise<TwoFactorSetup> {
  return postJson<TwoFactorSetup>("/api/account/2fa/setup", { password });
}

/** Termina de ligar com o código que o app mostra. Devolve os códigos de backup (só aparecem esta vez). */
export async function enableTwoFactor(code: string): Promise<string[]> {
  const data = await postJson<{ backupCodes: string[] }>("/api/account/2fa/enable", { code });
  return data.backupCodes;
}

export function disableTwoFactor(password: string, code: string): Promise<void> {
  return postJson<void>("/api/account/2fa/disable", { password, code });
}

export async function regenerateBackupCodes(password: string, code: string): Promise<string[]> {
  const data = await postJson<{ backupCodes: string[] }>("/api/account/2fa/backup-codes", { password, code });
  return data.backupCodes;
}

export interface SessionInfo {
  id: string;
  current: boolean;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
  userAgent: string | null;
  ipHint: string | null;
}

export async function fetchSessions(): Promise<SessionInfo[]> {
  const data = await request<{ sessions: SessionInfo[] }>("/api/account/sessions");
  return data.sessions;
}

export function revokeSessionById(id: string): Promise<void> {
  return request<void>(`/api/account/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** Encerra todas as sessões, menos a atual. Devolve quantas foram encerradas. */
export async function revokeOtherSessions(): Promise<number> {
  const data = await postJson<{ revoked: number }>("/api/account/sessions/revoke-others", {});
  return data.revoked;
}

export function changePassword(currentPassword: string, newPassword: string, confirmPassword: string): Promise<void> {
  return postJson<void>("/api/account/password", { currentPassword, newPassword, confirmPassword });
}

/** Já logado: pede um código para trocar a senha sem digitar a atual (vai para o contato confirmado). */
export function requestPasswordCode(channel: ContactChannel): Promise<{ ttlMinutes: number }> {
  return postJson("/api/account/password/code", { channel });
}

export function changePasswordWithCode(code: string, newPassword: string, confirmPassword: string): Promise<void> {
  return postJson<void>("/api/account/password/reset", { code, newPassword, confirmPassword });
}

/** "Esqueci minha senha": pede o código. `no-contact` = a conta não tem aquele e-mail/celular confirmado. */
export function forgotPassword(identifier: string, channel: ContactChannel): Promise<{ status: "sent" | "no-contact"; channel: ContactChannel; ttlMinutes: number }> {
  return postJson("/api/auth/forgot", { identifier, channel });
}

export function resetForgottenPassword(identifier: string, code: string, newPassword: string, confirmPassword: string): Promise<void> {
  return postJson<void>("/api/auth/reset", { identifier, code, newPassword, confirmPassword });
}

/** Pede o token para entrar. O nome de quem entra vem da sessão, não é enviado por aqui. */
export function fetchToken(target: JoinTarget): Promise<Session> {
  const body =
    target.kind === "room" ? { room: target.room } : target.kind === "call" ? { callId: target.callId } : { channelId: target.channelId };
  return postJson<Session>("/api/token", body);
}

// ---- Ligação direta entre amigos --------------------------------------------------------------------

/** Uma ligação direta (tocando ou em andamento), do ponto de vista de quem pergunta. Só existe enquanto a ligação dura. */
export interface DirectCallView {
  id: string;
  state: "ringing" | "active";
  /** "caller" = eu liguei; "callee" = estão me ligando. */
  role: "caller" | "callee";
  /** Nome da sala no LiveKit (começa com "dc:"). */
  room: string;
  createdAt: number;
  answeredAt: number | null;
  peer: { id: string; name: string; avatar: string | null; frame: string | null; badge: string | null };
}

export type DirectCallEnd = "declined" | "canceled" | "missed" | "hangup" | "expired";

/** Aviso de tempo real sobre uma ligação. */
export type DirectCallEvent = { type: "update"; call: DirectCallView } | { type: "ended"; id: string; reason: DirectCallEnd; peerName: string };

/** Liga para um amigo: devolve a ligação (tocando). Só contas, só amigos com o app aberto. */
export async function inviteCall(userId: string): Promise<DirectCallView> {
  const data = await postJson<{ call: DirectCallView }>("/api/calls/invite", { userId });
  return data.call;
}

/** Atende (accept = true) ou recusa uma ligação que está tocando. */
export async function answerCall(id: string, accept: boolean): Promise<DirectCallView | null> {
  const data = await postJson<{ call: DirectCallView | null }>(`/api/calls/${encodeURIComponent(id)}/answer`, { accept });
  return data.call;
}

/** Cancela (enquanto toca) ou desliga. */
export function endCall(id: string): Promise<void> {
  return postJson<void>(`/api/calls/${encodeURIComponent(id)}/end`, {});
}

/** A ligação em que estou agora, se houver (para retomar depois de recarregar). */
export async function fetchCurrentCall(): Promise<DirectCallView | null> {
  const data = await request<{ call: DirectCallView | null }>("/api/calls/current");
  return data.call;
}

/** Token do app Android para transmitir a tela na sala em que estou (`room` é o nome da sala no LiveKit). */
export function fetchScreenToken(room: string): Promise<{ token: string; url: string }> {
  return postJson<{ token: string; url: string }>("/api/token/screen", { room });
}

export async function fetchRooms(): Promise<RoomInfo[]> {
  const data = await request<{ rooms: RoomInfo[] }>("/api/rooms");
  return data.rooms;
}

// ---- Grupos e canais ----------------------------------------------------------------------------

export async function fetchGroups(): Promise<Group[]> {
  const data = await request<{ groups: Group[] }>("/api/groups");
  return data.groups;
}

/** Cria a constelação. `icon` é opcional e só aceita uma da galeria ("g:sol"); a foto enviada vem depois, por `uploadGroupIcon`. */
export async function createGroup(name: string, icon?: string | null): Promise<Group> {
  const data = await postJson<{ group: Group }>("/api/groups", icon ? { name, icon } : { name });
  return data.group;
}

/** Só o Comandante: troca o nome e/ou a foto da galeria (`icon: null` volta à figura de constelação). */
export async function updateGroup(groupId: string, edit: { name?: string; icon?: string | null }): Promise<Group> {
  const data = await request<{ group: Group }>(`/api/groups/${encodeURIComponent(groupId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(edit),
  });
  return data.group;
}

/** Só o Comandante: envia a foto da constelação (já recortada e reduzida por `prepareAvatarPhoto`). */
export async function uploadGroupIcon(groupId: string, photo: Blob): Promise<Group> {
  const data = await request<{ group: Group }>(`/api/groups/${encodeURIComponent(groupId)}/icon/photo`, {
    method: "PUT",
    headers: { "Content-Type": photo.type },
    body: photo,
  });
  return data.group;
}

export function deleteGroup(groupId: string): Promise<void> {
  return request<void>(`/api/groups/${encodeURIComponent(groupId)}`, { method: "DELETE" });
}

export function createChannel(
  groupId: string,
  name: string,
  options: { type?: "voice" | "stage" | "text"; topic?: string; description?: string; linkedChannelId?: string; private?: boolean; allowedRoles?: string[] } = {}
): Promise<void> {
  return postJson<void>(`/api/groups/${encodeURIComponent(groupId)}/channels`, { name, ...options });
}

// ---- Palco (canais de palco) --------------------------------------------------------------------

const stageUrl = (groupId: string, channelId: string, tail: string) => `/api/groups/${encodeURIComponent(groupId)}/channels/${encodeURIComponent(channelId)}${tail}`;

/** Edita o tópico, a descrição e a promoção automática do palco (null apaga o texto). Exige "stage.moderate". */
export async function updateStage(groupId: string, channelId: string, edit: { topic?: string | null; description?: string | null; autoPromoteMin?: number }): Promise<void> {
  await request<unknown>(stageUrl(groupId, channelId, ""), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(edit) });
}

/** Levanta a mão: entra no fim da fila do palco. */
export async function raiseHand(groupId: string, channelId: string): Promise<void> {
  await postJson<unknown>(stageUrl(groupId, channelId, "/hand-raise"), {});
}

/** Baixa a mão: sai da fila. */
export async function lowerHand(groupId: string, channelId: string): Promise<void> {
  await request<unknown>(stageUrl(groupId, channelId, "/hand-raise"), { method: "DELETE" });
}

/** Convida alguém a falar no palco. Exige "stage.moderate". */
export async function inviteToStage(groupId: string, channelId: string, userId: string): Promise<void> {
  await postJson<unknown>(stageUrl(groupId, channelId, "/invite"), { userId });
}

/** Tira alguém do palco (vira plateia). Com o seu próprio id é "sair do palco" e não pede permissão. */
export async function removeFromStage(groupId: string, channelId: string, userId: string): Promise<void> {
  await request<unknown>(stageUrl(groupId, channelId, `/invite/${encodeURIComponent(userId)}`), { method: "DELETE" });
}

/** Fecha o palco (todos viram plateia, a fila zera) ou reabre. Exige "stage.moderate". */
export async function closeStage(groupId: string, channelId: string): Promise<void> {
  await postJson<unknown>(stageUrl(groupId, channelId, "/close"), {});
}

export async function openStage(groupId: string, channelId: string): Promise<void> {
  await postJson<unknown>(stageUrl(groupId, channelId, "/open"), {});
}

/** Troca o nome do canal (o chat e a chamada de voz dele são o mesmo canal). Exige "channels.edit". */
export async function renameChannel(groupId: string, channelId: string, name: string): Promise<void> {
  await request<unknown>(`/api/groups/${encodeURIComponent(groupId)}/channels/${encodeURIComponent(channelId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
}

/**
 * Muda a privacidade e o vínculo de um canal de TEXTO (o tipo nunca muda). Exige "channels.edit".
 * `linkedChannelId`: um canal de voz/palco, ou null para desvincular (vincular torna o canal público). `private` + `allowedRoles`: só a equipe e esses cargos.
 */
export async function updateChannelAccess(groupId: string, channelId: string, edit: { private?: boolean; allowedRoles?: string[]; linkedChannelId?: string | null; chatTopic?: string | null }): Promise<void> {
  await request<unknown>(`/api/groups/${encodeURIComponent(groupId)}/channels/${encodeURIComponent(channelId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(edit),
  });
}

/** Define a nova ordem dos canais da constelação (todos os ids, sem faltar nem repetir). Exige "channels.edit". */
export async function reorderChannels(groupId: string, ids: string[]): Promise<void> {
  await request<unknown>(`/api/groups/${encodeURIComponent(groupId)}/channels-order`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
}

/** Cria uma categoria de canais. Exige "channels.edit". */
export async function createCategory(groupId: string, name: string): Promise<ChannelCategory> {
  const r = await request<{ category: ChannelCategory }>(`/api/groups/${encodeURIComponent(groupId)}/categories`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  return r.category;
}

export async function renameCategory(groupId: string, categoryId: string, name: string): Promise<void> {
  await request<unknown>(`/api/groups/${encodeURIComponent(groupId)}/categories/${encodeURIComponent(categoryId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
}

/** Apaga a categoria; os canais dela continuam, só ficam sem categoria. */
export async function deleteCategory(groupId: string, categoryId: string): Promise<void> {
  await request<unknown>(`/api/groups/${encodeURIComponent(groupId)}/categories/${encodeURIComponent(categoryId)}`, { method: "DELETE" });
}

/** Põe o canal numa categoria (ou tira, com null). */
export async function setChannelCategory(groupId: string, channelId: string, categoryId: string | null): Promise<void> {
  await request<unknown>(`/api/groups/${encodeURIComponent(groupId)}/channels/${encodeURIComponent(channelId)}/category`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ categoryId }),
  });
}

/** Liga, muda ou tira (null) o limite de pessoas de um canal de voz. Exige "channels.edit". */
export async function setChannelUserLimit(groupId: string, channelId: string, userLimit: number | null): Promise<void> {
  await request<unknown>(`/api/groups/${encodeURIComponent(groupId)}/channels/${encodeURIComponent(channelId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userLimit }),
  });
}

/** Liga, muda ou desliga o modo lento de um canal (ms; 0 = desligado). Exige "channels.edit". */
export async function setChannelSlowmode(groupId: string, channelId: string, slowmodeMs: number): Promise<void> {
  await request<unknown>(`/api/groups/${encodeURIComponent(groupId)}/channels/${encodeURIComponent(channelId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slowmodeMs }),
  });
}

/** Põe alguém em timeout por `durationMs` (de 1 minuto a 28 dias). Exige "members.timeout". Devolve até quando vale (ms). */
export async function setMemberTimeout(groupId: string, userId: string, durationMs: number, reason?: string): Promise<number> {
  const data = await postJson<{ until: number }>(`/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}/timeout`, { durationMs, ...(reason ? { reason } : {}) });
  return data.until;
}

/** Tira o timeout antes da hora. */
export async function clearMemberTimeout(groupId: string, userId: string): Promise<void> {
  await request<unknown>(`/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}/timeout`, { method: "DELETE" });
}

export type AutomodRuleType = "words" | "links" | "spam" | "mentions" | "new-users";
export type AutomodAction = "delete" | "alert" | "timeout";

/** Uma regra do AutoMod. Os campos que valem dependem do tipo. */
export interface AutomodRule {
  type: AutomodRuleType;
  enabled: boolean;
  action: AutomodAction;
  durationMs?: number;
  words?: string[];
  allowedDomains?: string[];
  count?: number;
  windowSec?: number;
  max?: number;
  hours?: number;
}

/** Uma mensagem de conta nova retida, esperando um moderador. */
export interface HeldMessage {
  id: string;
  at: number;
  authorId: string;
  authorName: string;
  channelId: string;
  channelName: string;
  body: string;
}

export interface AutomodState {
  rules: AutomodRule[];
  held: HeldMessage[];
}

const automodPath = (groupId: string) => `/api/groups/${encodeURIComponent(groupId)}/automod`;

export async function fetchAutomod(groupId: string): Promise<AutomodState> {
  return request<AutomodState>(automodPath(groupId));
}

/** Grava (ou troca) a regra do tipo. Exige "messages.moderate". */
export async function saveAutomodRule(groupId: string, rule: AutomodRule): Promise<AutomodRule> {
  const data = await request<{ rule: AutomodRule }>(`${automodPath(groupId)}/rules/${rule.type}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(rule),
  });
  return data.rule;
}

/** Aprova (publica no canal) ou recusa uma mensagem retida. */
export async function decideHeldMessage(groupId: string, heldId: string, approve: boolean): Promise<boolean> {
  const data = await postJson<{ published: boolean }>(`${automodPath(groupId)}/held/${encodeURIComponent(heldId)}/${approve ? "approve" : "reject"}`, {});
  return data.published;
}

export function deleteChannel(groupId: string, channelId: string): Promise<void> {
  return request<void>(
    `/api/groups/${encodeURIComponent(groupId)}/channels/${encodeURIComponent(channelId)}`,
    { method: "DELETE" }
  );
}

// ---- Convites -----------------------------------------------------------------------------------

/** Sem login: descobre a que grupo um convite dá acesso (a tela de entrada mostra isso). */
export function previewInvite(code: string): Promise<{ groupName: string }> {
  return request<{ groupName: string }>(`/api/invites/${encodeURIComponent(code)}`);
}

/** Entra num grupo com um convite (conta ou convidado). */
export function joinInvite(code: string): Promise<{ group: Group; alreadyMember: boolean }> {
  return postJson<{ group: Group; alreadyMember: boolean }>("/api/invites/join", { code });
}

export async function fetchInvites(groupId: string): Promise<Invite[]> {
  const data = await request<{ invites: Invite[] }>(`/api/groups/${encodeURIComponent(groupId)}/invites`);
  return data.invites;
}

export async function createInvite(
  groupId: string,
  options: { expiresIn: "1h" | "1d" | "7d" | "never"; maxUses: number | null }
): Promise<Invite> {
  const data = await postJson<{ invite: Invite }>(`/api/groups/${encodeURIComponent(groupId)}/invites`, options);
  return data.invite;
}

export function revokeInvite(groupId: string, code: string): Promise<void> {
  return request<void>(`/api/groups/${encodeURIComponent(groupId)}/invites/${encodeURIComponent(code)}`, {
    method: "DELETE",
  });
}

// ---- Tripulação e cargos ------------------------------------------------------------------------

export async function fetchMembers(groupId: string): Promise<GroupMember[]> {
  const data = await request<{ members: GroupMember[] }>(`/api/groups/${encodeURIComponent(groupId)}/members`);
  return data.members;
}

/** Só o Comandante: dá ("moderator") ou tira ("member") o cargo de Oficial. */
export async function setMemberRole(groupId: string, userId: string, role: "moderator" | "member"): Promise<void> {
  await request<{ role: string }>(`/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}/role`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
}

/** Um banimento em vigor. */
export interface GroupBan {
  userId: string;
  name: string;
  bannedAt: number;
  bannedByName: string;
  /** Você pode desbanir (o Oficial só desfaz o que ele baniu ou o de quem está abaixo dele). */
  canUnban: boolean;
}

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

/** Uma linha do registro de moderação (os nomes são os de quando aconteceu). */
export interface AuditEntry {
  id: number;
  at: number;
  action: AuditAction;
  actorId: string;
  actorName: string;
  targetId: string | null;
  targetName: string | null;
  detail: string | null;
}

/** Bane da constelação: sai (e é desconectado da chamada) e não volta por convite enquanto banido. */
export function banMember(groupId: string, userId: string): Promise<void> {
  return postJson<void>(`/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}/ban`, {});
}

export async function fetchBans(groupId: string): Promise<GroupBan[]> {
  const data = await request<{ bans: GroupBan[] }>(`/api/groups/${encodeURIComponent(groupId)}/bans`);
  return data.bans;
}

export function unbanMember(groupId: string, userId: string): Promise<void> {
  return request<void>(`/api/groups/${encodeURIComponent(groupId)}/bans/${encodeURIComponent(userId)}`, { method: "DELETE" });
}

/** Só o Comandante. `confirmName` precisa ser o nome da constelação, exatamente (o servidor confere). Devolve o cargo que você passa a ter. */
export async function transferOwnership(groupId: string, userId: string, confirmName: string): Promise<"moderator" | "member"> {
  const data = await postJson<{ formerOwnerRole: "moderator" | "member" }>(`/api/groups/${encodeURIComponent(groupId)}/transfer`, { userId, confirmName });
  return data.formerOwnerRole;
}

/** O registro de moderação, do mais novo para o mais antigo. `before`: só entradas com id menor que este. */
export function fetchAudit(groupId: string, before?: number): Promise<{ entries: AuditEntry[]; hasMore: boolean }> {
  const query = before === undefined ? "" : `?before=${before}`;
  return request<{ entries: AuditEntry[]; hasMore: boolean }>(`/api/groups/${encodeURIComponent(groupId)}/audit${query}`);
}

/** Tira a pessoa da chamada em que estiver (ela continua na constelação). Comandante e Oficiais, só em quem tem nível menor. */
export function disconnectMember(groupId: string, userId: string): Promise<void> {
  return postJson<void>(`/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}/disconnect`, {});
}

/** Como o chamado chegou: `live` (app aberto), `push` (aviso com o app fechado) ou `none` (não foi possível avisar agora). */
export type CallInviteDelivery = "live" | "push" | "none";

/** "Chamar para a chamada": avisa um membro da constelação para entrar no canal de voz em que você está. */
export function inviteToCall(groupId: string, channelId: string, userId: string): Promise<{ ok: true; delivered: CallInviteDelivery }> {
  return postJson(`/api/groups/${encodeURIComponent(groupId)}/channels/${encodeURIComponent(channelId)}/ping`, { userId });
}

/** Muta o microfone da pessoa para todos na chamada em que estiver ("mutar para todos"). Mesma permissão de tirar da chamada; ela pode ligar de novo. */
export function muteMember(groupId: string, userId: string): Promise<void> {
  return postJson<void>(`/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}/mute`, {});
}

/** Expulsa da CONSTELAÇÃO: perde o acesso aos canais e ao chat, e só volta com um convite válido. Comandante e Oficiais, só em quem tem nível menor. */
export function kickMember(groupId: string, userId: string): Promise<void> {
  return request<void>(`/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}`, { method: "DELETE" });
}

export function leaveGroup(groupId: string): Promise<void> {
  return postJson<void>(`/api/groups/${encodeURIComponent(groupId)}/leave`, {});
}

/** Define (ou tira, com null) o seu apelido nesta constelação. Vale só nela. Devolve o apelido gravado. */
export async function setGroupNickname(groupId: string, nickname: string | null): Promise<string | null> {
  const data = await request<{ nickname: string | null }>(`/api/groups/${encodeURIComponent(groupId)}/nickname`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nickname }),
  });
  return data.nickname;
}

// ---- Perfil e avatar ----------------------------------------------------------------------------

/** Endereço da foto de perfil (o nome do arquivo muda a cada troca, então o navegador pode guardá-la para sempre). */
export function avatarPhotoUrl(key: string): string {
  return `${API_BASE}/api/avatars/${encodeURIComponent(key)}`;
}

/** Escolhe um boneco de Órion (conta ou convidado). Devolve o avatar novo, no formato "p:rigel". */
export async function setPresetAvatar(preset: string): Promise<string | null> {
  const data = await request<{ avatar: string | null }>("/api/profile/avatar", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ preset }),
  });
  return data.avatar;
}

/** Remove o avatar (volta a mostrar a inicial do nome). */
export async function removeAvatar(): Promise<string | null> {
  const data = await request<{ avatar: string | null }>("/api/profile/avatar", { method: "DELETE" });
  return data.avatar;
}

/** Envia a foto de perfil (já reduzida por prepareAvatarPhoto). Só contas. */
export async function uploadAvatarPhoto(photo: Blob): Promise<string | null> {
  const data = await request<{ avatar: string | null }>("/api/profile/photo", {
    method: "PUT",
    headers: { "Content-Type": photo.type },
    body: photo,
  });
  return data.avatar;
}

// ---- Banners, molduras e Coleção ---------------------------------------------------------------

export interface BannerState {
  id: string;
  kind: "preset" | "reward" | "achievement";
  requiredDays: number;
  unlocked: boolean;
  daysLeft: number;
  animated: boolean;
}

export interface BannerOverview {
  banner: string | null;
  /** Chave da foto própria já enviada (ou null), mesmo que outro banner esteja escolhido. */
  photoKey: string | null;
  /** Há quantos dias a conta existe. */
  ageDays: number;
  items: BannerState[];
  /** O próximo prêmio a abrir (null depois do de 1 ano). */
  next: BannerState | null;
}

export interface FrameState {
  id: string;
  /** "time" abre pelo tempo de conta; "achievement" por conquista. */
  kind: "time" | "achievement";
  requiredDays: number;
  animated: boolean;
  unlocked: boolean;
  daysLeft: number;
}

export interface FrameOverview {
  frame: string | null;
  ageDays: number;
  items: FrameState[];
  /** A próxima a abrir (null depois da de 1 ano). */
  next: FrameState | null;
}

export interface BadgeOverview {
  badge: string | null;
  items: { id: string; unlocked: boolean }[];
}

export type Metric = "callSeconds" | "streamSeconds" | "watchSeconds" | "messages" | "activeDays" | "event";

export interface Reward {
  type: "banner" | "frame" | "badge" | "sound";
  id: string;
}

/** Um som do soundboard por conquista: se já abriu e a conquista que o abre (com o progresso). */
export interface SoundState {
  id: string;
  unlocked: boolean;
  unlockedAt: number | null;
  achievement: { id: string; name: string; description: string; metric: Metric; target: number; progress: number };
}

/** Uma conquista como o servidor entrega (textos, meta, progresso, prazo e o que ela dá). */
export interface Achievement {
  id: string;
  name: string;
  description: string;
  group: "uso" | "temporada";
  metric: Metric;
  /** Segundos, mensagens ou dias (1 nos eventos). */
  target: number;
  progress: number;
  unlocked: boolean;
  unlockedAt: number | null;
  status: "done" | "active" | "upcoming" | "expired";
  /** Prazo (milissegundos), quando houver. */
  from: number | null;
  until: number | null;
  rewards: Reward[];
}

export interface ActivityStats {
  callSeconds: number;
  streamSeconds: number;
  watchSeconds: number;
  messages: number;
  activeDays: number;
  /** Dias seguidos de uso até hoje (0 = a sequência acabou). */
  streak?: number;
  bestStreak?: number;
}

/** Tudo da aba Coleção. */
export interface Collection {
  /** O relógio do servidor (milissegundos): os prazos são contados a partir dele. */
  now: number;
  createdAt: number;
  ageDays: number;
  banners: BannerOverview;
  frames: FrameOverview;
  badges: BadgeOverview;
  achievements: Achievement[];
  /** Conquistas ganhas que você ainda não viu aqui (selo "Novo"). */
  unseenAchievements?: string[];
  /** Os avatares de conquista: cada um, se já abriu e quais conquistas ele pede (ids de `achievements`). */
  avatars: { id: string; unlocked: boolean; requires: string[] }[];
  /** Os sons do soundboard por conquista (servidor antigo sem o campo: lista vazia). */
  sounds?: SoundState[];
  stats: ActivityStats;
}

/** Banners, molduras e idade da conta de uma vez. Só contas. */
/** O que o evento `achievement_unlocked` traz: só dados do catálogo. */
export interface AchievementUnlock {
  achievementId: string;
  name: string;
  description: string;
  rewards: Reward[];
}

/** Conquistas ganhas que ainda não foram vistas na Coleção. Só contas. */
export async function fetchUnseenAchievements(): Promise<string[]> {
  const data = await request<{ ids: string[] }>("/api/profile/achievements/unseen");
  return data.ids;
}

/** Marca conquistas como vistas (sem `ids` = todas). Devolve as que continuam sem ver. */
export async function markAchievementsSeen(ids?: string[]): Promise<string[]> {
  const data = await request<{ ids: string[] }>("/api/profile/achievements/seen", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(ids ? { ids } : {}),
  });
  return data.ids;
}

export function fetchCollection(): Promise<Collection> {
  return request<Collection>("/api/profile/collection");
}

/** Escolhe o banner (ou null para tirar). O servidor recusa os que ainda não abriram. */
export async function setProfileBanner(banner: string | null): Promise<string | null> {
  const data = await request<{ banner: string | null }>("/api/profile/banner", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ banner }),
  });
  return data.banner;
}

/** Envia a foto do banner (já recortada e reduzida por prepareBannerPhoto) e a escolhe. Devolve o banner novo ("u:<chave>"). */
export async function uploadBannerPhoto(photo: Blob): Promise<{ banner: string; photoKey: string }> {
  return request<{ banner: string; photoKey: string }>("/api/profile/banner-photo", {
    method: "PUT",
    headers: { "Content-Type": photo.type },
    body: photo,
  });
}

/** Apaga a foto do banner (se estava em uso, a conta fica sem banner). Devolve o banner que ficou. */
export async function removeBannerPhoto(): Promise<string | null> {
  const data = await request<{ banner: string | null }>("/api/profile/banner-photo", { method: "DELETE" });
  return data.banner;
}

/** Escolhe a moldura (ou null para tirar). O servidor recusa as que ainda não abriram. */
export async function setProfileFrame(frame: string | null): Promise<string | null> {
  const data = await request<{ frame: string | null }>("/api/profile/frame", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ frame }),
  });
  return data.frame;
}

/** Escolhe o selo (ou null para tirar). O servidor recusa os que ainda não foram conquistados. */
export async function setProfileBadge(badge: string | null): Promise<string | null> {
  const data = await request<{ badge: string | null }>("/api/profile/badge", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ badge }),
  });
  return data.badge;
}

/** Avisa o servidor que a pessoa está assistindo a uma transmissão (a cada minuto). O servidor confere e credita o tempo. */
export function reportWatching(): Promise<{ credited: boolean }> {
  return request<{ credited: boolean }>("/api/activity/watching", { method: "POST" });
}

// ---- Amigos e mensagens diretas -----------------------------------------------------------------
// Só contas. As mensagens diretas usam as mesmas funções do chat de canal, com a id da conversa (`dm:...`).

/** Os modos do menu de status: Disponível, Ausente, Não perturbar e Invisível. */
export type Presence = "online" | "idle" | "dnd" | "invisible";
/** O que os outros veem: Invisível aparece como "offline". */
export type FriendStatus = "online" | "idle" | "dnd" | "in-call" | "offline";

/** Onde o amigo está em chamada: o canal (se você é do mesmo grupo) ou só "em chamada". */
export type FriendCall =
  | { kind: "channel"; groupId: string; groupName: string; channelId: string; channelName: string }
  | { kind: "hidden" };

export interface FriendPerson {
  id: string;
  name: string;
  avatar: string | null;
  frame: string | null;
  badge: string | null;
  /** Quando o pedido (ou o bloqueio) foi feito. */
  at: number;
}

/** Status personalizado: texto curto (até 60) e um emoji opcional. Só texto: nunca vira HTML. */
export interface CustomStatus {
  text: string;
  emoji: string | null;
}

export interface Friend {
  id: string;
  name: string;
  avatar: string | null;
  banner: string | null;
  frame: string | null;
  badge: string | null;
  status: FriendStatus;
  /** Status personalizado do amigo (null se não tem, venceu ou ele está invisível). */
  customStatus?: CustomStatus | null;
  call: FriendCall | null;
  since: number;
  dm: {
    /** A id da conversa (`dm:<idA>:<idB>`), usada nas rotas do chat. */
    channelId: string;
    unread: number;
    lastAt: number | null;
    lastAuthorId: string | null;
    lastBody: string | null;
  };
}

/** Solicitação de mensagem recebida: alguém que não é seu amigo (mas está numa constelação com você) escreveu. */
export interface MessageRequest extends FriendPerson {
  channelId: string;
  lastBody: string;
  unread: number;
}

/** Conversa direta com quem não é amigo: solicitação aceita, ou a que você mandou e ainda espera resposta. */
export interface DirectConversation {
  id: string;
  name: string;
  avatar: string | null;
  banner: string | null;
  frame: string | null;
  badge: string | null;
  channelId: string;
  state: "accepted" | "sent";
  unread: number;
  lastAt: number | null;
  lastAuthorId: string | null;
  lastBody: string | null;
}

export interface FriendsOverview {
  presence: Presence;
  /** O "Ausente" atual veio da inatividade (volta a Disponível sozinho quando eu mexo). */
  presenceAuto?: boolean;
  /** Quando o modo vence e eu volto a "online" (ms), ou null se vale até eu mudar. */
  presenceUntil: number | null;
  /** O MEU status personalizado e quando vence (ms; null = até eu mudar). */
  customStatus?: CustomStatus | null;
  customStatusUntil?: number | null;
  friends: Friend[];
  /** O máximo de amigos por pessoa (o servidor é quem manda; o app só mostra e bloqueia os botões ao chegar nele). */
  friendLimit: number;
  incoming: FriendPerson[];
  outgoing: FriendPerson[];
  blocked: FriendPerson[];
  messageRequests: MessageRequest[];
  conversations: DirectConversation[];
  /** Pedidos recebidos mais mensagens não lidas: o número do selo no dock. */
  attention: number;
}

export function fetchFriends(): Promise<FriendsOverview> {
  return request<FriendsOverview>("/api/friends");
}

/** Pede amizade por nome de usuário ou, entre quem é do mesmo grupo, pelo id. `accepted` = a pessoa já tinha pedido e viraram amigos. */
export async function sendFriendRequest(target: { username: string } | { userId: string }): Promise<"pending" | "accepted"> {
  const data = await postJson<{ state: "pending" | "accepted" }>("/api/friends/requests", target);
  return data.state;
}

export async function acceptFriendRequest(userId: string): Promise<void> {
  await postJson<unknown>(`/api/friends/${encodeURIComponent(userId)}/accept`, {});
}

/** Desfaz a amizade, recusa o pedido recebido ou cancela o enviado. */
export async function removeFriendRelation(userId: string): Promise<void> {
  await request<unknown>(`/api/friends/${encodeURIComponent(userId)}`, { method: "DELETE" });
}

export async function blockPerson(userId: string): Promise<void> {
  await postJson<unknown>(`/api/friends/${encodeURIComponent(userId)}/block`, {});
}

export async function unblockPerson(userId: string): Promise<void> {
  await request<unknown>(`/api/friends/blocks/${encodeURIComponent(userId)}`, { method: "DELETE" });
}

/** Troca o modo de status. `minutes` = por quanto tempo vale antes de voltar a "online"; sem ele vale até eu mudar. */
export async function setFriendPresence(presence: Presence, minutes?: number): Promise<{ presence: Presence; presenceUntil: number | null }> {
  return request<{ presence: Presence; presenceUntil: number | null }>("/api/friends/status", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(minutes === undefined ? { status: presence } : { status: presence, minutes }),
  });
}

/** O app avisa que fiquei parado ("away") ou voltei ("back"). O servidor só muda um Disponível (away) ou um Ausente automático (back). */
export async function setAutoAway(kind: "away" | "back"): Promise<{ presence: Presence; applied: boolean; presenceAuto: boolean }> {
  return request<{ presence: Presence; applied: boolean; presenceAuto: boolean }>("/api/friends/status", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ auto: kind }),
  });
}

/** Define o status personalizado. Texto e emoji vazios apagam. `minutes` = quando some sozinho (sem ele vale até eu mudar). */
export async function setCustomStatus(
  text: string,
  emoji: string | null,
  minutes?: number
): Promise<{ customStatus: CustomStatus | null; customStatusUntil: number | null }> {
  return request<{ customStatus: CustomStatus | null; customStatusUntil: number | null }>("/api/friends/custom-status", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, emoji, ...(minutes === undefined ? {} : { minutes }) }),
  });
}

/** Aceita (ou recusa) a solicitação de mensagem de quem não é seu amigo. Aceitar libera a conversa sem virar amizade. */
export async function answerMessageRequest(userId: string, accept: boolean): Promise<void> {
  await postJson<unknown>(`/api/friends/${encodeURIComponent(userId)}/dm/${accept ? "accept" : "decline"}`, {});
}

/** Abri a conversa direta com este amigo: o servidor zera as não lidas. */
export async function markDirectRead(userId: string): Promise<void> {
  await postJson<unknown>(`/api/friends/${encodeURIComponent(userId)}/read`, {});
}

// ---- Chat de texto ------------------------------------------------------------------------------

/** Uma mensagem de um canal, como o servidor entrega (com o avatar, o banner e a moldura atuais de quem escreveu). */
export interface ChatMessage {
  id: number;
  channelId: string;
  authorId: string;
  authorName: string;
  avatar: string | null;
  banner: string | null;
  frame: string | null;
  badge: string | null;
  /** O texto (ou a legenda da foto/vídeo). Vazio quando a mensagem é só uma figurinha ou só uma mídia. */
  body: string;
  /** Foto ou vídeo anexado. */
  attachment: ChatAttachment | null;
  /** Figurinha: "s:<avatar>.<ação>" ou "r:<conquista>" (raras). */
  sticker: string | null;
  /** Reações com emoji: quem reagiu a cada um (inclui você). */
  reactions: ChatReaction[];
  /** A mensagem que esta responde (null = não é uma resposta). */
  replyTo: ChatReply | null;
  /** Quando foi editada (null/ausente = nunca). */
  editedAt?: number | null;
  /** Fixada: quando e por quem. */
  pinnedAt?: number | null;
  pinnedBy?: string | null;
  /** Pessoas mencionadas com @nome (só em canais de constelação). */
  mentions?: { id: string; name: string }[];
  /** Menções coletivas que valeram (@todos: roleId null; @cargo): o texto delas é destacado. */
  mentionTags?: { name: string; roleId: string | null }[];
  /** A constelação do canal (null/ausente nas conversas diretas): serve para aplicar o nível de aviso da constelação. */
  groupId?: string | null;
  /** Resposta dentro de um tópico: o id da mensagem de origem (null/ausente = mensagem normal do canal). */
  threadId?: number | null;
  /** Só na mensagem de origem de um tópico: o resumo dele (null/ausente = sem tópico). */
  thread?: ThreadSummary | null;
  /** Enquete (null/ausente = a mensagem não é uma). */
  poll?: PollView | null;
  /** Evento marcado (null/ausente = a mensagem não é um). */
  event?: EventView | null;
  createdAt: number;
}

/** Uma enquete como o servidor a entrega. `mine` = as suas escolhas (ausente quando o servidor não sabe quem lê; o app guarda as suas). */
export interface PollView {
  question: string;
  options: { id: string; text: string; votes: number; voters?: { id: string; name: string }[] }[];
  voterCount: number;
  anonymous: boolean;
  multiple: boolean;
  closed: boolean;
  closedAt: number | null;
  createdBy: string;
  mine?: string[];
}

export type RsvpAnswer = "yes" | "maybe" | "no";
export type EventStatus = "upcoming" | "live" | "ended" | "cancelled";

/** Um evento marcado com /evento. As respostas não são secretas: `people` diz quem vai, quem talvez vá e quem não vai. */
export interface EventView {
  title: string;
  description: string;
  /** Início em milissegundos (cada pessoa vê no relógio dela). */
  startsAt: number;
  createdBy: string;
  createdByName: string;
  status: EventStatus;
  counts: { yes: number; maybe: number; no: number };
  people: { yes: { id: string; name: string }[]; maybe: { id: string; name: string }[]; no: { id: string; name: string }[] };
  cancelled: boolean;
}

/** Um evento da lista "/eventos". */
export interface UpcomingEvent {
  channelId: string;
  messageId: number;
  channelName: string;
  groupName: string;
  event: EventView;
}

/** Um lembrete pessoal (/lembrar). `late`: o horário passou há mais de 2 minutos (o servidor estava dormindo). */
export interface ReminderView {
  id: string;
  text: string;
  dueAt: number;
  channelId: string;
  createdAt: number;
  late?: boolean;
  /** Aviso de um evento (começa em 15 min, começou, cancelado). */
  kind?: "event";
}

/** A resposta do servidor a "/lembrar ...": não vira mensagem do canal. */
export type ReminderCommandResponse =
  | { kind: "created"; reminder: ReminderView; notice: string }
  | { kind: "list"; reminders: ReminderView[]; notice: string }
  | { kind: "cancelled"; count: number; notice: string }
  | { kind: "events"; events: UpcomingEvent[]; notice: string }
  | { kind: "info"; notice: string };

/** O que o envio de uma mensagem devolve: a mensagem criada, ou a resposta de um comando pessoal (/lembrar). */
export type SendResult = { kind: "message"; message: ChatMessage } | { kind: "command"; command: ReminderCommandResponse };

/** O resumo de um tópico, que vai na mensagem de origem. */
export interface ThreadSummary {
  title: string;
  replies: number;
  lastAt: number;
  /** Arquivado à mão ou por 24 h sem resposta: só leitura. */
  archived: boolean;
  /** Quando se arquiva sozinho se ninguém responder (null = já foi arquivado à mão). */
  archiveAt: number | null;
}

/** Um tópico (thread) com a mensagem de origem. `id` é o id da origem. */
export interface ThreadView extends ThreadSummary {
  id: number;
  channelId: string;
  groupId: string | null;
  createdBy: string;
  createdByName: string;
  createdAt: number;
  parent: ChatMessage;
}

export interface ThreadPage extends ChatPage {
  thread: ThreadView;
}

export interface ChatReaction {
  emoji: string;
  users: string[];
}

export interface ChatReply {
  id: number;
  authorId: string;
  authorName: string;
  /** Começo do texto da original (vazio se era só foto, vídeo ou figurinha). */
  preview: string;
  kind: "text" | "photo" | "video" | "sticker";
}

export interface ChatAttachment {
  key: string;
  kind: "image" | "video";
  mime: string;
  size: number;
  width?: number;
  height?: number;
}

/** Endereço de uma foto ou vídeo do chat (público; o nome do arquivo é aleatório). */
export function chatMediaUrl(key: string): string {
  return `${API_BASE}/api/chat-media/${encodeURIComponent(key)}`;
}

export interface ChatPage {
  /** Da mais antiga para a mais nova. */
  messages: ChatMessage[];
  hasMore: boolean;
}

/** Sem opções: as mensagens mais recentes. `before`: o histórico anterior a um id. `after`: o que veio depois de um id. */
export function fetchChatMessages(channelId: string, options: { before?: number; after?: number; limit?: number } = {}): Promise<ChatPage> {
  const params = new URLSearchParams();
  if (options.before !== undefined) params.set("before", String(options.before));
  if (options.after !== undefined) params.set("after", String(options.after));
  if (options.limit !== undefined) params.set("limit", String(options.limit));
  const query = params.toString();
  return request<ChatPage>(`/api/chat/${encodeURIComponent(channelId)}/messages${query ? `?${query}` : ""}`);
}

export async function sendChatMessage(channelId: string, body: string, replyTo?: number, threadId?: number): Promise<SendResult> {
  const data = await postJson<{ message?: ChatMessage; command?: ReminderCommandResponse; held?: boolean; notice?: string }>(`/api/chat/${encodeURIComponent(channelId)}/messages`, { body, ...(replyTo ? { replyTo } : {}), ...(threadId ? { threadId } : {}) });
  // "/lembrar ...": o servidor atende sem escrever no canal e responde só a quem pediu.
  if (data.command) return { kind: "command", command: data.command };
  // AutoMod: mensagem de conta nova retida para os moderadores (202). A tela mostra o aviso e limpa o campo.
  if (!data.message) throw new ApiError(data.notice ?? "Sua mensagem foi enviada para a revisão dos moderadores.", HELD_STATUS);
  return { kind: "message", message: data.message };
}

/** Vota numa opção da enquete (sem `on`, alterna). Devolve a enquete como todos a veem e as suas escolhas. */
export async function voteChatPoll(channelId: string, messageId: number, option: string, on?: boolean): Promise<{ poll: PollView; mine: string[] }> {
  return postJson<{ poll: PollView; mine: string[] }>(`/api/chat/${encodeURIComponent(channelId)}/polls/${messageId}/vote`, { option, ...(on === undefined ? {} : { on }) });
}

/** Encerra a enquete (quem criou, ou quem modera o canal). */
export async function closeChatPoll(channelId: string, messageId: number): Promise<{ poll: PollView; mine: string[] }> {
  return postJson<{ poll: PollView; mine: string[] }>(`/api/chat/${encodeURIComponent(channelId)}/polls/${messageId}/close`, {});
}

/** Responde a um evento: "yes", "maybe", "no" ou null (tira a resposta). Devolve o evento como todos o veem. */
export async function answerChatEvent(channelId: string, messageId: number, answer: RsvpAnswer | null): Promise<EventView> {
  const data = await request<{ event: EventView }>(`/api/chat/${encodeURIComponent(channelId)}/events/${messageId}/rsvp`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer }) });
  return data.event;
}

/** Cancela o evento (quem criou, ou quem modera o canal). */
export async function cancelChatEvent(channelId: string, messageId: number): Promise<EventView> {
  return (await postJson<{ event: EventView }>(`/api/chat/${encodeURIComponent(channelId)}/events/${messageId}/cancel`, {})).event;
}

/** Os seus lembretes ativos, do que vence primeiro. */
export async function fetchReminders(): Promise<ReminderView[]> {
  return (await request<{ reminders: ReminderView[] }>("/api/chat/reminders")).reminders;
}

/** Cria um lembrete daqui a `afterMs` (de 10 s a 1 ano). Usado pelo "Adiar". */
export async function createReminder(channelId: string, text: string, afterMs: number): Promise<ReminderView> {
  return (await postJson<{ reminder: ReminderView }>("/api/chat/reminders", { channelId, text, afterMs })).reminder;
}

/** Cancela um lembrete seu (ou todos, com "all"). */
export async function cancelReminder(id: string): Promise<void> {
  await request<{ ok: true }>(`/api/chat/reminders/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** Reage (ou tira a reação) com um emoji. Devolve a lista de reações nova da mensagem. */
export async function setChatReaction(channelId: string, messageId: number, emoji: string, on: boolean): Promise<ChatReaction[]> {
  const data = await request<{ reactions: ChatReaction[] }>(
    `/api/chat/${encodeURIComponent(channelId)}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`,
    { method: on ? "PUT" : "DELETE" }
  );
  return data.reactions;
}

/** Manda uma figurinha ("s:rigel.oi" ou "r:voz-1h"). As raras só valem para quem ganhou a conquista (o servidor confere). */
export async function sendChatSticker(channelId: string, sticker: string, replyTo?: number, threadId?: number): Promise<ChatMessage> {
  const data = await postJson<{ message: ChatMessage }>(`/api/chat/${encodeURIComponent(channelId)}/messages`, { sticker, ...(replyTo ? { replyTo } : {}), ...(threadId ? { threadId } : {}) });
  return data.message;
}

export interface UploadOptions {
  /** Legenda (opcional). */
  caption?: string;
  /** A mensagem que esta responde. */
  replyTo?: number;
  /** O tópico onde escrever (id da mensagem de origem). */
  threadId?: number;
  width?: number;
  height?: number;
  /** De 0 a 1, enquanto o arquivo sobe. */
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/**
 * Envia uma foto ou vídeo para um canal (os bytes vão direto no corpo do pedido). Usa XMLHttpRequest porque o fetch
 * não informa o andamento do envio. O servidor confere o tipo e o tamanho de novo e responde com a mensagem criada.
 */
export function uploadChatMedia(channelId: string, file: Blob, options: UploadOptions = {}): Promise<ChatMessage> {
  return new Promise((resolve, reject) => {
    const params = new URLSearchParams();
    if (options.width && options.height) {
      params.set("w", String(Math.round(options.width)));
      params.set("h", String(Math.round(options.height)));
    }
    const query = params.toString();
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}/api/chat/${encodeURIComponent(channelId)}/media${query ? `?${query}` : ""}`);
    const sentToken = authToken;
    if (sentToken) xhr.setRequestHeader("Authorization", `Bearer ${sentToken}`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    if (options.caption?.trim()) xhr.setRequestHeader("X-Caption", encodeURIComponent(options.caption.trim()));
    if (options.replyTo) xhr.setRequestHeader("X-Reply-To", String(options.replyTo));
    if (options.threadId) xhr.setRequestHeader("X-Thread", String(options.threadId));
    xhr.responseType = "json";

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && options.onProgress) options.onProgress(event.loaded / event.total);
    };
    xhr.onerror = () => reject(new ApiError("Não foi possível falar com o servidor. Ele está rodando?", 0));
    xhr.onabort = () => reject(new ApiError("Envio cancelado.", 0));
    xhr.onload = () => {
      const data: unknown = xhr.response;
      if (xhr.status >= 200 && xhr.status < 300 && data && typeof data === "object" && "message" in data) {
        options.onProgress?.(1);
        resolve((data as { message: ChatMessage }).message);
        return;
      }
      if (xhr.status === 401 && sentToken && sentToken === authToken) unauthorizedHandler?.();
      const message =
        data && typeof data === "object" && "error" in data && typeof (data as { error: unknown }).error === "string"
          ? (data as { error: string }).error
          : xhr.status === 413
            ? "O arquivo passa do limite de tamanho."
            : `Erro ${xhr.status} ao enviar o arquivo.`;
      reject(new ApiError(message, xhr.status));
    };
    options.signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}

/** O estado de cada figurinha rara para esta conta: se abriu e o que falta (com o progresso das conquistas). */
export interface RareStickerState {
  id: string;
  unlocked: boolean;
  requires: { id: string; name: string; description: string; unlocked: boolean; progress: number; target: number }[];
}

/** Os sons do soundboard por conquista desta pessoa (convidado recebe todos trancados). */
export async function fetchSoundStates(): Promise<{ sounds: SoundState[]; guest: boolean }> {
  return request<{ sounds: SoundState[]; guest: boolean }>("/api/profile/sounds");
}

export async function fetchRareStickers(): Promise<RareStickerState[]> {
  const data = await request<{ rare: RareStickerState[] }>("/api/stickers");
  return data.rare;
}

/** Edita o texto de uma mensagem sua. */
export async function editChatMessage(channelId: string, id: number, body: string): Promise<ChatMessage> {
  const data = await request<{ message: ChatMessage }>(`/api/chat/${encodeURIComponent(channelId)}/messages/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body }),
  });
  return data.message;
}

/** Fixa (on) ou desafixa uma mensagem. */
export async function pinChatMessage(channelId: string, id: number, on: boolean): Promise<ChatMessage> {
  const data = await request<{ message: ChatMessage }>(`/api/chat/${encodeURIComponent(channelId)}/messages/${id}/pin`, { method: on ? "PUT" : "DELETE" });
  return data.message;
}

/** As mensagens fixadas do canal. */
export async function fetchPins(channelId: string): Promise<ChatMessage[]> {
  const data = await request<{ messages: ChatMessage[] }>(`/api/chat/${encodeURIComponent(channelId)}/pins`);
  return data.messages;
}

// ---- Tópicos (threads) ---------------------------------------------------------------------------

/** Abre um tópico a partir de uma mensagem do canal (o título, se faltar, vem do começo da mensagem). */
export async function createChatThread(channelId: string, messageId: number, title?: string): Promise<ThreadView> {
  const data = await postJson<{ thread: ThreadView }>(`/api/chat/${encodeURIComponent(channelId)}/messages/${messageId}/thread`, title ? { title } : {});
  return data.thread;
}

/** Os tópicos do canal (o que teve resposta mais recentemente primeiro). */
export async function fetchChatThreads(channelId: string, state: "active" | "archived" | "all" = "all"): Promise<ThreadView[]> {
  const data = await request<{ threads: ThreadView[] }>(`/api/chat/${encodeURIComponent(channelId)}/threads?state=${state}`);
  return data.threads;
}

/** O tópico e as respostas dele. Sem opções: as mais recentes; `before`: o histórico; `after`: o que veio depois de um id. */
export function fetchThreadMessages(channelId: string, threadId: number, options: { before?: number; after?: number; limit?: number } = {}): Promise<ThreadPage> {
  const params = new URLSearchParams();
  if (options.before !== undefined) params.set("before", String(options.before));
  if (options.after !== undefined) params.set("after", String(options.after));
  if (options.limit !== undefined) params.set("limit", String(options.limit));
  const query = params.toString();
  return request<ThreadPage>(`/api/chat/${encodeURIComponent(channelId)}/threads/${threadId}/messages${query ? `?${query}` : ""}`);
}

/** Arquiva (`archived: true`), reabre (`false`) ou renomeia (`title`) um tópico. Quem abriu ou quem modera o canal. */
export async function updateChatThread(channelId: string, threadId: number, changes: { archived?: boolean; title?: string }): Promise<ThreadView> {
  const data = await request<{ thread: ThreadView }>(`/api/chat/${encodeURIComponent(channelId)}/threads/${threadId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(changes),
  });
  return data.thread;
}

/** Avisa que você está escrevendo (o servidor repassa aos outros; erros não importam). */
export function sendTyping(channelId: string): Promise<void> {
  return request<void>(`/api/chat/${encodeURIComponent(channelId)}/typing`, { method: "POST" });
}

export function deleteChatMessage(channelId: string, id: number): Promise<void> {
  return request<void>(`/api/chat/${encodeURIComponent(channelId)}/messages/${id}`, { method: "DELETE" });
}

/**
 * Abre a conexão de tempo real (SSE) do chat. Usamos fetch em vez de EventSource porque o EventSource
 * não deixa mandar o cabeçalho Authorization. Devolve a resposta já aberta; quem chama lê o corpo.
 */
export async function openChatStream(signal: AbortSignal): Promise<Response> {
  const sentToken = authToken;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/chat/stream`, {
      headers: { Accept: "text/event-stream", ...(sentToken ? { Authorization: `Bearer ${sentToken}` } : {}) },
      signal,
    });
  } catch (err) {
    if (signal.aborted) throw err;
    throw new ApiError("Não foi possível falar com o servidor.", 0);
  }
  if (res.status === 401 && sentToken && sentToken === authToken) unauthorizedHandler?.();
  if (!res.ok || !res.body) throw new ApiError(`Erro ${res.status} ao abrir o chat.`, res.status);
  return res;
}

// ---- Notificações (níveis por constelação/canal e aviso com o app fechado) ------------------------

export interface NotificationsInfo {
  prefs: NotifyPrefs;
  push: {
    /** O servidor tem as chaves VAPID (sem elas não há aviso com o app fechado). */
    available: boolean;
    /** Chave pública para o navegador criar a inscrição. */
    publicKey: string | null;
    /** Quantos aparelhos já estão inscritos nesta conta (navegador + apps). */
    devices: number;
    /** O que este servidor sabe enviar: Web Push (VAPID), FCM (app Android) e APNs (app iOS). */
    providers: { web: boolean; fcm: boolean; apns: boolean };
    /** Aparelhos da conta por tipo. */
    deviceCounts: { web: number; fcm: number; apns: number };
  };
}

export function fetchNotifications(): Promise<NotificationsInfo> {
  return request<NotificationsInfo>("/api/notifications");
}

/** Muda só o que veio: `null` num canal ou constelação volta ao padrão. Devolve as preferências completas. */
export async function saveNotifyPrefs(patch: {
  dm?: NotifyLevel;
  groups?: Record<string, NotifyLevel | null>;
  channels?: Record<string, NotifyLevel | null>;
  /** Horário silencioso; `null` desliga. */
  quiet?: { from: number; to: number } | null;
}): Promise<NotifyPrefs> {
  const data = await request<{ prefs: NotifyPrefs }>("/api/notifications", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  return data.prefs;
}

export function registerPushSubscription(subscription: PushSubscriptionJSON): Promise<{ ok: true }> {
  return postJson("/api/notifications/push", subscription);
}

/** App Android nativo: entrega o token do Firebase ao servidor (só conta; 503 se o servidor não tem o FCM). */
export function registerFcmToken(token: string): Promise<{ ok: true }> {
  return postJson("/api/push/fcm", { token });
}

export function removeFcmToken(token: string): Promise<{ ok: true }> {
  return request("/api/push/fcm", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
}

export function removePushSubscription(endpoint: string): Promise<{ ok: true }> {
  return request("/api/notifications/push", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint }),
  });
}

// ---- Acolhimento (tela de boas-vindas da constelação) -------------------------------------------------

export type WelcomeQuestionType = "single_choice" | "multiple_choice" | "text" | "channel_select";

/** O que quem entra vê (sem o cargo de cada opção). */
export interface WelcomeMemberView {
  title: string;
  description: string;
  image: string | null;
  questions: { id: string; text: string; type: WelcomeQuestionType; required: boolean; channelId: string | null; options: { id: string; label: string }[] }[];
  /** Todas as perguntas são opcionais: dá para pular a tela inteira. */
  canSkipAll: boolean;
}

/** O que o Comandante edita. `id` só existe nas perguntas e opções já salvas (o servidor cria os novos). */
export interface WelcomeConfig {
  enabled: boolean;
  title: string;
  description: string;
  image: string | null;
  questions: { id?: string; text: string; type: WelcomeQuestionType; required: boolean; channelId?: string | null; options: { id?: string; label: string; roleId?: string | null }[] }[];
}

export const WELCOME_LIMITS = { title: 100, description: 500, question: 200, option: 80, textAnswer: 500, questions: 10, options: 10 } as const;

export function fetchWelcome(groupId: string): Promise<{ welcome: WelcomeMemberView | null; pending: boolean; config?: WelcomeConfig | null }> {
  return request(`/api/groups/${encodeURIComponent(groupId)}/welcome`);
}

export async function saveWelcome(groupId: string, config: WelcomeConfig): Promise<WelcomeConfig> {
  const data = await request<{ config: WelcomeConfig }>(`/api/groups/${encodeURIComponent(groupId)}/welcome`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(config),
  });
  return data.config;
}

/** Envia as respostas (`answers`: pergunta -> opção, lista de opções, texto ou canal) ou pula a tela inteira (`skip`). */
export function submitWelcomeAnswers(
  groupId: string,
  body: { answers: Record<string, string | string[]> } | { skip: true }
): Promise<{ channelId: string | null; roleIds: string[] }> {
  return postJson(`/api/groups/${encodeURIComponent(groupId)}/welcome/answers`, body);
}

export interface WelcomeAnswerView {
  userId: string;
  name: string;
  at: number;
  skipped: boolean;
  answers: { question: string; answer: string }[];
}

export async function fetchWelcomeAnswers(groupId: string): Promise<WelcomeAnswerView[]> {
  const data = await request<{ answers: WelcomeAnswerView[] }>(`/api/groups/${encodeURIComponent(groupId)}/welcome/answers`);
  return data.answers;
}

// ---- Cargos personalizados (só o Comandante) ---------------------------------------------------------

/** Os campos de um cargo (na criação só o nome é obrigatório; na edição, só vão os que mudam). */
export interface RoleChange {
  name?: string;
  color?: string | null;
  icon?: string | null;
  hoist?: boolean;
  mentionable?: boolean;
  permissions?: Permission[];
}

const rolePath = (groupId: string, rest = "") => `/api/groups/${encodeURIComponent(groupId)}${rest}`;
const jsonInit = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export async function createRole(groupId: string, change: RoleChange & { name: string }): Promise<CustomRole> {
  const data = await request<{ role: CustomRole }>(rolePath(groupId, "/roles"), jsonInit("POST", change));
  return data.role;
}

export async function updateRole(groupId: string, roleId: string, change: RoleChange): Promise<CustomRole> {
  const data = await request<{ role: CustomRole }>(rolePath(groupId, `/roles/${encodeURIComponent(roleId)}`), jsonInit("PATCH", change));
  return data.role;
}

export async function deleteRole(groupId: string, roleId: string): Promise<void> {
  await request<unknown>(rolePath(groupId, `/roles/${encodeURIComponent(roleId)}`), { method: "DELETE" });
}

/** A nova ordem dos cargos (ids, do mais alto ao mais baixo). */
export async function reorderRoles(groupId: string, ids: string[]): Promise<CustomRole[]> {
  const data = await request<{ roles: CustomRole[] }>(rolePath(groupId, "/roles-order"), jsonInit("PUT", { ids }));
  return data.roles;
}

/** O que TODOS os membros podem. */
export async function setEveryonePermissions(groupId: string, permissions: Permission[]): Promise<Permission[]> {
  const data = await request<{ permissions: Permission[] }>(rolePath(groupId, "/everyone"), jsonInit("PUT", { permissions }));
  return data.permissions;
}

/** Os cargos personalizados de uma pessoa (a lista toda). */
export async function setMemberCustomRoles(groupId: string, userId: string, roleIds: string[]): Promise<string[]> {
  const data = await request<{ roleIds: string[] }>(rolePath(groupId, `/members/${encodeURIComponent(userId)}/roles`), jsonInit("PUT", { roleIds }));
  return data.roleIds;
}

// ---- Busca global (Ctrl+K) -----------------------------------------------------------------------------

export interface SearchMessageHit {
  id: number;
  channelId: string;
  /** Nome do canal; numa conversa direta, o nome da outra pessoa. */
  channelName: string;
  groupId: string | null;
  groupName: string | null;
  direct: boolean;
  authorId: string;
  authorName: string;
  avatar: string | null;
  /** O trecho do texto em volta do que foi achado. */
  snippet: string;
  /** Resposta de um tópico: o id da origem e o título dele (null = mensagem normal do canal). */
  threadId: number | null;
  threadTitle: string | null;
  createdAt: number;
}

export interface SearchThreadHit {
  /** O id da mensagem de origem (é também o id do tópico). */
  id: number;
  channelId: string;
  channelName: string;
  groupId: string;
  groupName: string;
  title: string;
  replies: number;
  archived: boolean;
}

export interface SearchPersonHit {
  id: string;
  name: string;
  avatar: string | null;
  groupId: string | null;
  groupName: string | null;
  friend: boolean;
}

export interface SearchChannelHit {
  channelId: string;
  name: string;
  groupId: string;
  groupName: string;
}

export interface SearchRoleHit {
  roleId: string;
  name: string;
  color: string | null;
  icon: string | null;
  groupId: string;
  groupName: string;
}

export interface SearchResult {
  query: string;
  messages: SearchMessageHit[];
  people: SearchPersonHit[];
  channels: SearchChannelHit[];
  roles: SearchRoleHit[];
  threads: SearchThreadHit[];
  /** Filtros entendidos na busca (de:, em:, depois:, antes:, tem:); null = nenhum. Com filtro só vêm mensagens. */
  filters?: { from: string | null; channel: string | null; after: number | null; before: number | null; has?: string[] } | null;
}

/** Procura mensagens, pessoas, canais, cargos e tópicos onde a pessoa pode ler. `signal` cancela a busca anterior quando ela digita mais. */
export function searchEverything(query: string, signal?: AbortSignal): Promise<SearchResult> {
  return request<SearchResult>(`/api/search?q=${encodeURIComponent(query)}`, { signal });
}

/** As últimas mensagens que citam a pessoa (nome, apelido, @todos ou cargo dela), da mais nova para a mais antiga. */
export async function listMentions(): Promise<SearchMessageHit[]> {
  return (await request<{ mentions: SearchMessageHit[] }>("/api/mentions")).mentions;
}

/** Uma mensagem salva (lista pessoal). */
export interface SavedMessageItem {
  savedAt: number;
  channelId: string;
  /** "# geral" ou "Conversa com Ana". */
  channelLabel: string;
  groupName: string | null;
  message: ChatMessage;
}

/** As minhas mensagens salvas (a mais recente salva primeiro). Convidado recebe a lista vazia. */
export async function listSavedMessages(): Promise<{ items: SavedMessageItem[]; limit: number }> {
  return request<{ items: SavedMessageItem[]; limit: number }>("/api/chat/saved");
}

/** Salva (`on`) ou tira da lista de salvas uma mensagem que eu posso ler. */
export async function setMessageSaved(channelId: string, messageId: number, on: boolean): Promise<void> {
  await request<unknown>(`/api/chat/${encodeURIComponent(channelId)}/messages/${messageId}/saved`, { method: on ? "PUT" : "DELETE" });
}

/** Pede uma cópia dos dados da conta (JSON). Exige a senha; o servidor nunca manda senha, chaves nem mensagens. */
export async function exportAccountData(password: string): Promise<Record<string, unknown>> {
  return postJson<Record<string, unknown>>("/api/account/export", { password });
}

/** Minhas notas privadas sobre outras contas (só eu vejo). */
export async function listNotes(): Promise<{ notes: Record<string, string>; limit: number }> {
  return request<{ notes: Record<string, string>; limit: number }>("/api/friends/notes");
}

/** Escreve a nota sobre uma conta; texto vazio apaga. */
export async function saveNote(userId: string, text: string): Promise<{ text: string | null }> {
  return request<{ text: string | null }>(`/api/friends/notes/${encodeURIComponent(userId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
}

/** Meu "Sobre mim" (só contas). */
export async function getMyBio(): Promise<{ bio: string | null; max: number }> {
  return request<{ bio: string | null; max: number }>("/api/profile/bio");
}

/** Meu aniversário (só dia e mês; só contas). */
export async function getMyBirthday(): Promise<{ birthday: { day: number; month: number } | null }> {
  return request<{ birthday: { day: number; month: number } | null }>("/api/profile/birthday");
}

/** Salva o aniversário; null apaga. */
export async function saveMyBirthday(birthday: { day: number; month: number } | null): Promise<{ birthday: { day: number; month: number } | null }> {
  return request<{ birthday: { day: number; month: number } | null }>("/api/profile/birthday", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ birthday }),
  });
}

/** Salva o "Sobre mim"; texto vazio apaga. */
export async function saveMyBio(bio: string): Promise<{ bio: string | null }> {
  return request<{ bio: string | null }>("/api/profile/bio", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bio }),
  });
}
