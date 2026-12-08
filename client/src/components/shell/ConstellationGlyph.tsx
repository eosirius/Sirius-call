import { useMemo } from "react";
import { constellationGlyph } from "../../lib/groups/glyph";

interface ConstellationGlyphProps {
  /** O que define o desenho (o id do grupo): o mesmo texto dá sempre a mesma constelação. */
  seed: string;
  className?: string;
}

/** A figura de constelação de um grupo: estrelas ligadas por linhas finas, na cor do texto. */
export default function ConstellationGlyph({ seed, className = "h-6 w-6" }: ConstellationGlyphProps) {
  const glyph = useMemo(() => constellationGlyph(seed), [seed]);
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      {glyph.links.map(([from, to]) => (
        <line
          key={`${from}-${to}`}
          x1={glyph.stars[from].x}
          y1={glyph.stars[from].y}
          x2={glyph.stars[to].x}
          y2={glyph.stars[to].y}
          stroke="currentColor"
          strokeOpacity={0.45}
          strokeWidth={0.9}
          strokeLinecap="round"
        />
      ))}
      {glyph.stars.map((star, i) => (
        <circle key={i} cx={star.x} cy={star.y} r={star.r} fill="currentColor" />
      ))}
    </svg>
  );
}
