// Estrelas repetíveis para os fundos desenhados dos temas (components/ThemeBackdrop.tsx e components/theme/*).

/** Gerador de números repetível: as estrelas ficam sempre nos mesmos lugares. */
export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

export interface Star {
  x: number;
  y: number;
  r: number;
  o: number;
}

export function makeStars(count: number, width: number, height: number, seed: number, band?: { angle: number; spread: number }): Star[] {
  const rand = seeded(seed);
  const stars: Star[] = [];
  for (let i = 0; i < count; i++) {
    let x = rand() * width;
    let y = rand() * height;
    if (band && rand() < 0.7) {
      // Concentra as estrelas ao longo da faixa da galáxia (distribuição quase gaussiana).
      const along = (rand() - 0.5) * width * 1.5;
      const across = (rand() + rand() + rand() - 1.5) * band.spread;
      const rad = (band.angle * Math.PI) / 180;
      x = width / 2 + along * Math.cos(rad) - across * Math.sin(rad);
      y = height / 2 + along * Math.sin(rad) + across * Math.cos(rad);
    }
    stars.push({ x, y, r: 0.5 + rand() * rand() * 1.8, o: 0.25 + rand() * 0.75 });
  }
  return stars;
}
