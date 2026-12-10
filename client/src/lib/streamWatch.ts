// Quem eu parei de assistir. Regras puras; o hook `useStreamWatch` liga isso aos eventos do LiveKit.
//
// Por padrão assistimos a toda transmissão (o LiveKit assina sozinho). Quando a pessoa clica em "Sair da transmissão"
// guardamos o id de quem transmite. Isso vale só enquanto aquela transmissão durar: quando ela termina,
// a próxima do mesmo amigo volta a ser assistida automaticamente.

export type LeftStreams = ReadonlySet<string>;

export const NO_LEFT_STREAMS: LeftStreams = new Set();

export function leaveStream(left: LeftStreams, identity: string): LeftStreams {
  if (left.has(identity)) return left;
  return new Set(left).add(identity);
}

export function rejoinStream(left: LeftStreams, identity: string): LeftStreams {
  if (!left.has(identity)) return left;
  const next = new Set(left);
  next.delete(identity);
  return next;
}

export function isWatching(left: LeftStreams, identity: string): boolean {
  return !left.has(identity);
}

/** Depois de uma reconexão o LiveKit pode assinar tudo de novo: se eu tinha saído, cancela outra vez. */
export function shouldForceUnsubscribe(left: LeftStreams, identity: string): boolean {
  return left.has(identity);
}
