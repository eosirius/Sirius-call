import { createHash, randomBytes } from "node:crypto";
import { AccessToken, RoomServiceClient, type VideoGrant } from "livekit-server-sdk";
import { env } from "../config/env.js";
import { createAsyncCache } from "../lib/asyncCache.js";
import { profileFromMetadata, profileToMetadata, type PublicProfile } from "../profile/avatars.js";

// A API administrativa do LiveKit usa https, enquanto o client usa wss.
const httpUrl = env.livekitUrl.replace(/^wss:/, "https:").replace(/^ws:/, "http:");

const roomService = new RoomServiceClient(httpUrl, env.livekitApiKey, env.livekitApiSecret);

/** Identidade no LiveKit: começa com o id da pessoa (é assim que achamos quem trocou de avatar) e termina com um sufixo, para duas abas da mesma pessoa não colidirem. */
export function participantIdentity(subjectId: string): string {
  return `${subjectId}.${randomBytes(3).toString("hex")}`;
}

/**
 * A transmissão de tela do app Android entra na sala como uma segunda conexão da mesma pessoa (o app nativo é quem captura
 * a tela), com identidade "<id>.scr<hex>". As letras "s" e "r" não existem em hexadecimal: nenhuma identidade comum colide.
 * O site e o servidor escondem essa conexão da lista de gente (ela só traz o vídeo da tela); quem transmite aparece como "transmitindo".
 */
export function phoneScreenIdentity(subjectId: string): string {
  return `${subjectId}.scr${randomBytes(3).toString("hex")}`;
}

export function isPhoneScreenIdentity(identity: string): boolean {
  return /^[^.]+\.scr[0-9a-f]+$/.test(identity);
}

function subjectOf(identity: string): string {
  const dot = identity.indexOf(".");
  return dot === -1 ? identity : identity.slice(0, dot);
}

function belongsTo(identity: string, subjectId: string): boolean {
  return identity.startsWith(`${subjectId}.`);
}

/** TrackSource do protocolo do LiveKit (números fixos): câmera, microfone, tela e áudio da tela. */
const SOURCE_CAMERA = 1;
const SOURCE_MICROPHONE = 2;
const SOURCE_SCREEN_SHARE = 3;
const SOURCE_SCREEN_SHARE_AUDIO = 4;

/** O que a pessoa pode publicar na sala (vem do cargo dela nos canais de uma constelação; fora disso é tudo). */
export interface PublishAccess {
  speak: boolean;
  video: boolean;
}

/**
 * As permissões de publicação de um LiveKit para o que o cargo permite. Sem falar nem vídeo = não publica nada (só escuta e vê).
 * `canPublishSources` vazio no LiveKit significa "todas": por isso, com as duas coisas liberadas, não mandamos a lista.
 */
export function publishPermissions(access: PublishAccess): { canPublish: boolean; canPublishSources?: number[] } {
  if (access.speak && access.video) return { canPublish: true };
  if (!access.speak && !access.video) return { canPublish: false };
  return {
    canPublish: true,
    canPublishSources: access.speak ? [SOURCE_MICROPHONE] : [SOURCE_CAMERA, SOURCE_SCREEN_SHARE, SOURCE_SCREEN_SHARE_AUDIO],
  };
}

/** Cria um token de acesso para o usuário entrar em uma sala. Avatar, banner e moldura vão junto, no metadata (que só o servidor define). */
export async function createRoomToken(input: {
  subjectId: string;
  username: string;
  room: string;
  profile: PublicProfile;
  /** Token do app Android só para transmitir a tela: não escuta ninguém nem envia dados (o som e o resto são do site). */
  phoneScreen?: boolean;
  /** O que a pessoa pode publicar (padrão: tudo). Veja `publishPermissions`. */
  access?: PublishAccess;
}): Promise<string> {
  const { subjectId, username, room, profile, phoneScreen = false, access = { speak: true, video: true } } = input;
  const publish = phoneScreen ? publishPermissions({ speak: false, video: access.video }) : publishPermissions(access);

  const token = new AccessToken(env.livekitApiKey, env.livekitApiSecret, {
    identity: phoneScreen ? phoneScreenIdentity(subjectId) : participantIdentity(subjectId),
    name: username,
    metadata: profileToMetadata(profile),
    ttl: "6h",
  });

  token.addGrant({
    room,
    roomJoin: true,
    canPublish: publish.canPublish,
    ...(publish.canPublishSources ? { canPublishSources: publish.canPublishSources as unknown as VideoGrant["canPublishSources"] } : {}),
    canSubscribe: !phoneScreen,
    canPublishData: !phoneScreen,
  });

  return await token.toJwt();
}

export interface RoomParticipant {
  identity: string;
  name: string;
  avatar: string | null;
  banner: string | null;
  frame: string | null;
  badge: string | null;
  /** Está transmitindo a tela agora. */
  sharing: boolean;
}

export interface RoomSummary {
  name: string;
  numParticipants: number;
  participants: RoomParticipant[];
}

async function loadRoomSnapshot(): Promise<RoomSummary[]> {
  const rooms = await roomService.listRooms();

  return await Promise.all(
    rooms.map(async (room) => {
      const all = await roomService.listParticipants(room.name);
      // 3 = TrackSource.SCREEN_SHARE no protocolo do LiveKit.
      const hasScreen = (p: (typeof all)[number]) => (p.tracks ?? []).some((t) => t.source === 3);
      // A conexão de tela do celular não é uma pessoa a mais: sai da lista e marca a dona como "transmitindo".
      const phoneSharers = new Set(all.filter((p) => isPhoneScreenIdentity(p.identity) && hasScreen(p)).map((p) => subjectOf(p.identity)));
      const participants = all.filter((p) => !isPhoneScreenIdentity(p.identity));
      return {
        name: room.name,
        numParticipants: participants.length,
        participants: participants.map((p) => ({
          identity: p.identity,
          name: p.name || p.identity,
          ...profileFromMetadata(p.metadata),
          sharing: hasScreen(p) || phoneSharers.has(subjectOf(p.identity)),
        })),
      };
    })
  );
}

// Todo mundo com o app aberto consulta isto a cada poucos segundos. O cache de 3 segundos faz o
// servidor perguntar ao LiveKit no máximo uma vez por esse tempo, não importa quantas pessoas pedirem.
const snapshot = createAsyncCache(3000, loadRoomSnapshot);

/** As salas ativas e quem está em cada uma (inclusive os canais de grupo; quem chama filtra o que pode mostrar). */
export function getRoomSnapshot(): Promise<RoomSummary[]> {
  return snapshot();
}

/**
 * Quando alguém troca de avatar, banner ou moldura durante uma chamada, atualiza quem já está conectado (o metadata do participante).
 * É um "melhor esforço": se o LiveKit falhar, o valor novo vale na próxima vez que a pessoa entrar numa sala.
 */
export async function updateLiveProfile(subjectId: string, profile: PublicProfile): Promise<void> {
  try {
    const rooms = await getRoomSnapshot();
    const metadata = profileToMetadata(profile);
    await Promise.all(
      rooms.flatMap((room) =>
        room.participants
          .filter((p) => belongsTo(p.identity, subjectId))
          .map((p) => roomService.updateParticipant(room.name, p.identity, metadata).catch(() => undefined))
      )
    );
  } catch {
    // Sem LiveKit agora: tudo bem, o perfil já está salvo.
  }
}

/**
 * O `updateParticipant` do SDK aceita o nome como 5º parâmetro (depois de metadata e permissões). Tipamos aqui só o que usamos,
 * para não depender de como cada versão do SDK declara as sobrecargas.
 */
type UpdateParticipantWithName = (room: string, identity: string, metadata?: string, permission?: undefined, name?: string) => Promise<unknown>;

/**
 * Troca o nome de quem já está conectado (nome ou apelido novo durante uma chamada). `nameFor` diz o nome em cada sala.
 * Mantém o metadata (avatar, banner...) como está. "Melhor esforço": se o LiveKit falhar, vale na próxima vez que a pessoa entrar.
 */
export async function updateLiveParticipantNames(subjectId: string, nameFor: (roomName: string) => string): Promise<void> {
  try {
    const update = roomService.updateParticipant.bind(roomService) as unknown as UpdateParticipantWithName;
    const rooms = (await getRoomSnapshot()).filter((room) => room.participants.some((p) => belongsTo(p.identity, subjectId)));
    await Promise.all(
      rooms.map(async (room) => {
        const people = await roomService.listParticipants(room.name);
        const name = nameFor(room.name);
        await Promise.all(
          people
            .filter((p) => belongsTo(p.identity, subjectId) && !isPhoneScreenIdentity(p.identity))
            .map((p) => update(room.name, p.identity, p.metadata, undefined, name).catch(() => undefined))
        );
      })
    );
  } catch {
    // Sem LiveKit agora: tudo bem, o nome já está salvo.
  }
}

/** Como `updateParticipant`, mas com as permissões (o SDK as aceita como objeto simples). */
type UpdateWithPermission = (room: string, identity: string, metadata: string | undefined, permission: Record<string, unknown>) => Promise<unknown>;

/**
 * Aplica, em quem JÁ está conectado nas salas dadas, o que o cargo permite agora: sem "entrar na chamada" a pessoa é desconectada;
 * senão as permissões de publicar (falar / câmera e tela) são trocadas na hora, sem derrubar a conexão. `accessFor` diz o acesso de
 * cada pessoa (null = não é mais do grupo: desconecta). Melhor esforço: se o LiveKit falhar, vale na próxima vez que a pessoa entrar.
 */
export async function syncParticipantAccess(
  roomNames: string[],
  accessFor: (subjectId: string, room: string) => (PublishAccess & { connect: boolean }) | null,
  /** Só esta pessoa (todas as abas dela); sem isto, todo mundo que está nas salas. */
  onlySubject?: string
): Promise<void> {
  try {
    const update = roomService.updateParticipant.bind(roomService) as unknown as UpdateWithPermission;
    await Promise.all(
      roomNames.map(async (room) => {
        let people: Awaited<ReturnType<typeof roomService.listParticipants>>;
        try {
          people = await roomService.listParticipants(room);
        } catch {
          return; // sala sem ninguém
        }
        await Promise.all(
          people
            .filter((p) => onlySubject === undefined || belongsTo(p.identity, onlySubject))
            .map(async (p) => {
            const access = accessFor(subjectOf(p.identity), room);
            if (!access || !access.connect) {
              await roomService.removeParticipant(room, p.identity).catch(() => undefined);
              return;
            }
            const phone = isPhoneScreenIdentity(p.identity);
            const publish = publishPermissions(phone ? { speak: false, video: access.video } : access);
            await update(room, p.identity, p.metadata, {
              canSubscribe: !phone,
              canPublish: publish.canPublish,
              canPublishData: !phone,
              canPublishSources: publish.canPublishSources ?? [],
            }).catch(() => undefined);
          })
        );
      })
    );
  } catch {
    // Sem LiveKit agora: tudo bem, o cargo vale quando a pessoa entrar de novo.
  }
}

/** Tipo de entrega "confiável" do canal de dados do LiveKit (DataPacket_Kind.RELIABLE = 1 no protocolo). */
const DATA_RELIABLE = 1;

/**
 * Avisa quem está na sala que algo mudou (o palco, por exemplo): um pacote de dados vazio com um tópico. O app reage
 * consultando o servidor de novo na hora, em vez de esperar o ciclo de poucos segundos. Melhor esforço; nunca lança.
 */
export async function notifyRoom(room: string, topic: string): Promise<void> {
  try {
    const send = roomService.sendData.bind(roomService) as unknown as (room: string, data: Uint8Array, kind: number, options: { topic: string }) => Promise<unknown>;
    await send(room, new Uint8Array(0), DATA_RELIABLE, { topic });
  } catch {
    // Sala vazia ou LiveKit fora do ar: o app descobre no próximo ciclo.
  }
}

/** Encerra uma sala e desconecta quem estiver nela (por exemplo, quando o canal é apagado). Não falha se a sala não existe. */
export async function closeRoom(name: string): Promise<void> {
  try {
    await roomService.deleteRoom(name);
  } catch {
    // Sala já vazia ou inexistente: nada a fazer.
  }
}

/** O que aconteceu ao tentar tirar alguém das salas: quantas conexões saíram e se alguma consulta ao LiveKit falhou. */
export interface RemoveResult {
  removed: number;
  /** Alguma sala não pôde ser consultada ou alguma conexão não pôde ser removida (LiveKit fora do ar, por exemplo). */
  failed: boolean;
}

/**
 * Desconecta uma pessoa de todas as salas dadas (todas as abas dela). Consulta cada sala na hora (sem o cache).
 * Sala que não existe (ninguém nela) não é falha. Quem chama decide o que fazer com `failed`:
 * ao expulsar da constelação é "melhor esforço" (os dados já mudaram); ao tirar da chamada é o que avisa o erro.
 */
export async function removeSubjectFromRooms(roomNames: string[], subjectId: string): Promise<RemoveResult> {
  const result: RemoveResult = { removed: 0, failed: false };
  await Promise.all(
    roomNames.map(async (room) => {
      let participants: Awaited<ReturnType<typeof roomService.listParticipants>>;
      try {
        participants = await roomService.listParticipants(room);
      } catch (err) {
        // Sala sem ninguém deixa de existir no LiveKit (404): não é falha.
        if ((err as { status?: number }).status !== 404) result.failed = true;
        return;
      }
      await Promise.all(
        participants
          .filter((p) => belongsTo(p.identity, subjectId))
          .map(async (p) => {
            try {
              await roomService.removeParticipant(room, p.identity);
              result.removed += 1;
            } catch {
              result.failed = true;
            }
          })
      );
    })
  );
  return result;
}

/** O que aconteceu ao mutar alguém para todos: quantos microfones foram mutados e se alguma consulta falhou. */
export interface MuteResult {
  muted: number;
  /** Alguma sala não pôde ser consultada ou algum microfone não pôde ser mutado. */
  failed: boolean;
  /** A pessoa estava numa chamada (mesmo que o microfone já estivesse mutado). */
  found: boolean;
}

/** 2 = TrackSource.MICROPHONE no protocolo do LiveKit. */
const MICROPHONE_SOURCE = 2;

/**
 * MUTAR PARA TODOS: silencia o microfone da pessoa nas salas dadas (todas as abas dela). É um "mutar" do servidor: vale para
 * todo mundo na sala; a própria pessoa pode ligar o microfone de novo quando quiser (como no Discord sem "mute forçado").
 * Consulta cada sala na hora (sem o cache). Sala inexistente (ninguém nela) não é falha.
 */
export async function muteSubjectInRooms(roomNames: string[], subjectId: string): Promise<MuteResult> {
  const result: MuteResult = { muted: 0, failed: false, found: false };
  await Promise.all(
    roomNames.map(async (room) => {
      let participants: Awaited<ReturnType<typeof roomService.listParticipants>>;
      try {
        participants = await roomService.listParticipants(room);
      } catch (err) {
        if ((err as { status?: number }).status !== 404) result.failed = true;
        return;
      }
      await Promise.all(
        participants
          .filter((p) => belongsTo(p.identity, subjectId) && !isPhoneScreenIdentity(p.identity))
          .map(async (p) => {
            result.found = true;
            for (const track of p.tracks ?? []) {
              if (track.source !== MICROPHONE_SOURCE || track.muted) continue;
              try {
                await roomService.mutePublishedTrack(room, p.identity, track.sid, true);
                result.muted += 1;
              } catch {
                result.failed = true;
              }
            }
          })
      );
    })
  );
  return result;
}

/**
 * Confere as credenciais do LiveKit ao iniciar e escreve o resultado no log, sem revelar o segredo:
 * só o tamanho e uma "impressão digital" curta, que dá para comparar entre o seu PC e o Render
 * (se forem iguais nos dois, o segredo é o mesmo).
 */
export async function logLiveKitDiagnostics(): Promise<void> {
  const fingerprint = createHash("sha256").update(env.livekitApiSecret).digest("hex").slice(0, 8);
  console.log(
    `LiveKit: ${httpUrl} | chave ${env.livekitApiKey} | segredo com ${env.livekitApiSecret.length} caracteres (impressão ${fingerprint})`
  );
  try {
    await roomService.listRooms();
    console.log("LiveKit: credenciais aceitas.");
  } catch (err) {
    const status = (err as { status?: number }).status;
    console.error(
      `LiveKit: credenciais RECUSADAS${status ? ` (HTTP ${status})` : ""}. ` +
        "Confira LIVEKIT_URL, LIVEKIT_API_KEY e LIVEKIT_API_SECRET: precisam ser do mesmo projeto.",
      err instanceof Error ? err.message : err
    );
  }
}
