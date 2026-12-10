// Cronômetro da chamada: contas puras, sem React nem LiveKit (fáceis de testar).
//
// O LiveKit informa o instante em que cada participante entrou na sala, medido no relógio do SERVIDOR.
// O relógio do computador de quem assiste pode estar adiantado ou atrasado; por isso medimos a diferença
// usando a própria entrada (o servidor diz quando eu entrei; eu sei que horas eram aqui nesse momento)
// e corrigimos a de todo mundo com ela.

/** Diferença (relógio daqui − relógio do servidor) em ms. Sem a hora do servidor, assume 0. */
export function clockOffset(serverJoinedAtMs: number | null, seenHereAtMs: number): number {
  if (serverJoinedAtMs === null || !Number.isFinite(serverJoinedAtMs)) return 0;
  const offset = seenHereAtMs - serverJoinedAtMs;
  // Entrar leva um instante (rede, conexão da mídia), então diferenças pequenas são só isso, não relógio errado.
  return Math.abs(offset) < 5_000 ? 0 : offset;
}

/** Quando a pessoa entrou, no relógio daqui. */
export function joinedAtHere(serverJoinedAtMs: number, offsetMs: number): number {
  return serverJoinedAtMs + offsetMs;
}

/** "0:07", "12:34", "1:02:03". Nunca negativo. */
export function formatElapsed(ms: number): string {
  const total = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;
  const seconds = total % 60;
  const minutes = Math.floor(total / 60) % 60;
  const hours = Math.floor(total / 3600);
  const ss = String(seconds).padStart(2, "0");
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${ss}`;
  return `${minutes}:${ss}`;
}

/** Texto para leitor de tela: "12 minutos e 34 segundos". */
export function describeElapsed(ms: number): string {
  const total = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const seconds = total % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? "hora" : "horas"}`);
  if (minutes > 0) parts.push(`${minutes} ${minutes === 1 ? "minuto" : "minutos"}`);
  if (hours === 0 && (seconds > 0 || parts.length === 0)) parts.push(`${seconds} ${seconds === 1 ? "segundo" : "segundos"}`);
  return parts.join(" e ");
}
