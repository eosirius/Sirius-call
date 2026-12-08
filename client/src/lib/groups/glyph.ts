/**
 * Desenho de constelação de cada grupo: de 5 a 6 estrelas ligadas por linhas, sempre o mesmo para o mesmo nome.
 * Substitui as "iniciais em círculo": cada grupo ganha uma figura própria no seletor, no menu e na paleta.
 * O desenho cabe numa grade de 24 x 24.
 */
export interface Glyph {
  stars: { x: number; y: number; r: number }[];
  /** Pares de índices de `stars` ligados por uma linha. */
  links: [number, number][];
}

/** Resumo numérico do texto (FNV-1a): o mesmo texto sempre dá o mesmo número. */
function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Gerador de números "aleatórios" que repete a mesma sequência para a mesma semente (mulberry32). */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (n: number) => Math.round(n * 10) / 10;

export function constellationGlyph(seed: string): Glyph {
  const random = seededRandom(hashText(seed.trim().toLowerCase() || "sirius"));
  const wanted = 5 + Math.floor(random() * 2);
  const stars: Glyph["stars"] = [];

  // Estrelas espalhadas, sem ficarem coladas umas nas outras.
  for (let attempt = 0; stars.length < wanted && attempt < 300; attempt += 1) {
    const x = round(3 + random() * 18);
    const y = round(3 + random() * 18);
    const r = round(1 + random() * 0.9);
    if (stars.every((s) => Math.hypot(s.x - x, s.y - y) >= 5)) stars.push({ x, y, r });
  }
  // Garantia para o caso raro de a sorte não achar lugar: um desenho mínimo fixo.
  if (stars.length < 3) {
    return {
      stars: [
        { x: 5, y: 17, r: 1.2 },
        { x: 12, y: 7, r: 1.8 },
        { x: 19, y: 15, r: 1.3 },
      ],
      links: [
        [0, 1],
        [1, 2],
      ],
    };
  }

  // Da esquerda para a direita, ligando uma estrela à seguinte; às vezes uma ligação extra fecha um triângulo.
  stars.sort((a, b) => a.x - b.x);
  const links: [number, number][] = [];
  for (let i = 0; i < stars.length - 1; i += 1) links.push([i, i + 1]);
  if (stars.length >= 4 && random() > 0.45) {
    const from = Math.floor(random() * (stars.length - 2));
    links.push([from, from + 2]);
  }
  return { stars, links };
}
