import { createHash, randomBytes } from "node:crypto";
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import { env } from "../config/env.js";
import { createAsyncCache } from "../lib/asyncCache.js";
import { avatarFromMetadata, avatarToMetadata } from "../profile/avatars.js";

// A API administrativa do LiveKit usa https, enquanto o client usa wss.
const httpUrl = env.livekitUrl.replace(/^wss:/, "https:").replace(/^ws:/, "http:");

const roomService = new RoomServiceClient(httpUrl, env.livekitApiKey, env.livekitApiSecret);

/** Identidade no LiveKit: começa com o id da pessoa (é assim que achamos quem trocou de avatar) e termina com um sufixo, para duas abas da mesma pessoa não colidirem. */
export function participantIdentity(subjectId: string): string {
  return `${subjectId}.${randomBytes(3).toString("hex")}`;
}

function belongsTo(identity: string, subjectId: string): boolean {
  return identity.startsWith(`${subjectId}.`);
}

/** Cria um token de acesso para o usuário entrar em uma sala. O avatar vai junto, no metadata (que só o servidor define). */
export async function createRoomToken(input: {
  subjectId: string;
  username: string;
  room: string;
  avatar: string | null;
}): Promise<string> {
  const { subjectId, username, room, avatar } = input;

  const token = new AccessToken(env.livekitApiKey, env.livekitApiSecret, {
    identity: participantIdentity(subjectId),
    name: username,
    metadata: avatarToMetadata(avatar),
    ttl: "6h",
  });

  token.addGrant({
    room,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return await token.toJwt();
}

export interface RoomParticipant {
  identity: string;
  name: string;
  avatar: string | null;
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
      const participants = await roomService.listParticipants(room.name);
      return {
        name: room.name,
        numParticipants: participants.length,
        participants: participants.map((p) => ({
          identity: p.identity,
          name: p.name || p.identity,
          avatar: avatarFromMetadata(p.metadata),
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
 * Quando alguém troca de avatar durante uma chamada, atualiza quem já está conectado (o metadata do participante).
 * É um "melhor esforço": se o LiveKit falhar, o avatar novo vale na próxima vez que a pessoa entrar numa sala.
 */
export async function updateLiveAvatar(subjectId: string, avatar: string | null): Promise<void> {
  try {
    const rooms = await getRoomSnapshot();
    const metadata = avatarToMetadata(avatar);
    await Promise.all(
      rooms.flatMap((room) =>
        room.participants
          .filter((p) => belongsTo(p.identity, subjectId))
          .map((p) => roomService.updateParticipant(room.name, p.identity, metadata).catch(() => undefined))
      )
    );
  } catch {
    // Sem LiveKit agora: tudo bem, o avatar já está salvo.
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
