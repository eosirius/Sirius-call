// Mensagens diretas: a conversa com um amigo tem a id "dm:<idA>:<idB>" (as duas ids de conta, em ordem alfabética).
// O servidor é quem decide o acesso; aqui só reconhecemos o formato.

const DIRECT = /^dm:(usr_[0-9a-f]{16}):(usr_[0-9a-f]{16})$/;

export function isDirectChannel(channelId: string): boolean {
  return DIRECT.test(channelId);
}

/** A id da conversa direta entre duas contas (a mesma, não importa quem pergunta; igual à do servidor). */
export function directChannelId(x: string, y: string): string {
  return x < y ? `dm:${x}:${y}` : `dm:${y}:${x}`;
}

/** A id do outro lado da conversa (ou null se `channelId` não é uma conversa direta ou eu não participo dela). */
export function directPeerId(channelId: string, selfId: string): string | null {
  const match = DIRECT.exec(channelId);
  if (!match) return null;
  if (match[1] === selfId) return match[2];
  if (match[2] === selfId) return match[1];
  return null;
}
