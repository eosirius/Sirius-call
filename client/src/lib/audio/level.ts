// Medidor de volume do microfone (Configurações → Áudio e vídeo → "Testar microfone"). Contas puras, sem navegador.

/** Volume (RMS) de um trecho de som, de 0 a 1 (samples já entre -1 e 1). Trecho vazio ou com lixo = 0. */
export function rmsLevel(samples: ArrayLike<number>): number {
  const n = samples.length;
  if (n === 0) return 0;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const v = samples[i];
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    sum += v * v;
    count++;
  }
  return count === 0 ? 0 : Math.min(1, Math.sqrt(sum / count));
}

/** Da escala em dB para a barra: -60 dB (quase silêncio) = 0 e 0 dB (o máximo) = 1. A voz fica na faixa do meio. */
export const FLOOR_DB = -60;
export function levelToFraction(rms: number): number {
  if (!(rms > 0)) return 0;
  const db = 20 * Math.log10(Math.min(1, rms));
  return Math.min(1, Math.max(0, (db - FLOOR_DB) / -FLOOR_DB));
}

/** A barra sobe rápido e desce devagar (senão pisca demais). `attack` e `release` são frações de 0 a 1 por leitura. */
export function smoothLevel(previous: number, next: number, attack = 0.6, release = 0.12): number {
  const p = Number.isFinite(previous) ? previous : 0;
  const n = Number.isFinite(next) ? next : 0;
  const rate = n > p ? attack : release;
  return Math.min(1, Math.max(0, p + (n - p) * rate));
}

/** Perto do máximo: o som está estourando (ou o microfone está alto demais). */
export const CLIP_FRACTION = 0.97;
export function isClipping(fraction: number): boolean {
  return fraction >= CLIP_FRACTION;
}

/** O que dizer sobre o volume, para a pessoa saber se está bom. `peak` é o maior valor da barra durante o teste. */
export function micVerdict(peak: number): { tone: "none" | "low" | "ok" | "loud"; text: string } {
  if (!(peak > 0.08)) return { tone: "none", text: "Não ouvi nada. Fale algo ou confira se o microfone certo está escolhido e não está mutado no sistema." };
  if (peak < 0.45) return { tone: "low", text: "Está baixo. Chegue mais perto do microfone ou aumente o volume de entrada no sistema." };
  if (isClipping(peak)) return { tone: "loud", text: "Está estourando. Afaste-se um pouco do microfone ou diminua o volume de entrada." };
  return { tone: "ok", text: "Está bom! Seus amigos vão te ouvir bem." };
}
