/**
 * A transmissão de tela do app Android entra na sala como uma segunda conexão da mesma pessoa, com identidade "<id>.scr<hex>"
 * (veja `phoneScreenIdentity` no servidor). Ela só traz o vídeo da tela: não é alguém a mais na chamada, então fica fora da grade,
 * das listas, das contagens e dos sons de entrada e saída. O vídeo aparece normalmente no palco de transmissões.
 */
export function isPhoneScreenIdentity(identity: string): boolean {
  return /^[^.]+\.scr[0-9a-f]+$/.test(identity);
}

function subjectOf(identity: string): string {
  const dot = identity.indexOf(".");
  return dot === -1 ? identity : identity.slice(0, dot);
}

/** É a tela do celular de quem está neste site (não precisa ser assistida: seria um espelho infinito). */
export function isOwnPhoneScreen(identity: string, localIdentity: string): boolean {
  return isPhoneScreenIdentity(identity) && subjectOf(identity) === subjectOf(localIdentity);
}
