import { BASIC_THEMES, THEMES, type ThemeId } from "../../lib/theme/themes";
import { drift } from "../../lib/theme/drift";
import Meteors from "../theme/Meteors";

/**
 * Uma telinha de exemplo já pintada no tema pedido (as variáveis do tema valem dentro do próprio elemento:
 * veja styles/themes.css). É só desenho (nada aqui é clicável), mas o "evento galáctico" do tema se mexe de verdade: chuva de
 * meteoros no Azul e nuvens de gás à deriva na Nebulosa, com as mesmas regras de movimento do fundo do app.
 */
export default function ThemePreview({ theme, compact = false }: { theme: ThemeId; compact?: boolean }) {
  const name = THEMES.find((t) => t.id === theme)?.name ?? BASIC_THEMES.find((t) => t.id === theme)?.name ?? theme;

  return (
    <div data-theme={theme} aria-hidden="true" className={`sky-bg relative flex gap-2 overflow-hidden rounded-xl p-2.5 text-ink ${compact ? "h-28" : "h-36"}`}>
      {theme === "escuro" && (
        <svg viewBox="0 0 120 80" className="absolute -right-2 -top-3 h-28 w-44 opacity-90" preserveAspectRatio="xMidYMid meet">
          <ellipse cx="60" cy="40" rx="56" ry="11" fill="none" stroke="#c9c4ec" strokeWidth="1.200" transform="rotate(-14 60 40)" opacity="0.7" />
          <path d="M42 40a18 18 0 0 1 36 0" fill="none" stroke="#fff" strokeWidth="1" opacity="0.8" />
          <circle cx="60" cy="40" r="17" fill="#000" stroke="#c4bfe8" strokeWidth="0.5" />
        </svg>
      )}
      {theme === "azul" && (
        <svg viewBox="0 0 120 80" className="absolute -right-2 -top-3 h-28 w-44 opacity-90" preserveAspectRatio="xMidYMid meet">
          <circle cx="60" cy="40" r="24" fill="#38bdf8" opacity="0.16" />
          <path d="M60 6L61.8 40L60 74L58.2 40Z" fill="#e0f2fe" />
          <path d="M20 40L60 38.2L100 40L60 41.8Z" fill="#e0f2fe" />
          <ellipse cx="60" cy="40" rx="30" ry="10" fill="none" stroke="#e0f2fe" strokeWidth="0.5" strokeDasharray="1.5 3" opacity="0.6" transform="rotate(-22 60 40)" />
          <circle cx="60" cy="40" r="3" fill="#fff" />
        </svg>
      )}
      {theme === "nebulosa" && (
        <svg viewBox="0 0 120 80" className="absolute -right-2 -top-3 h-28 w-44 opacity-90" preserveAspectRatio="xMidYMid meet">
          <g className="sky-cloud sky-anim sky-preview" style={drift(7, 3, 1.1, 6)}>
            <ellipse cx="60" cy="38" rx="52" ry="26" fill="#ff4fa3" opacity="0.18" />
          </g>
          <g className="sky-cloud sky-anim sky-preview" style={drift(-8, 2, 1.14, 7.5, -3)}>
            <ellipse cx="78" cy="44" rx="34" ry="18" fill="#d946ef" opacity="0.2" />
          </g>
          <path d="M70 80C71 62 73 52 76 44C78 40 82 38 84 44C86 52 88 62 90 80Z" fill="#2a0719" />
          <path d="M92 80C93 68 96 62 99 58C102 56 105 59 106 66C107 72 108 76 110 80Z" fill="#2a0719" />
          <circle cx="80" cy="41" r="2.2" fill="#fff" />
          <circle cx="101" cy="57" r="1.8" fill="#fff" />
        </svg>
      )}
      {/* faixa de constelações */}
      <div className="relative flex w-9 shrink-0 flex-col items-center gap-1.5 rounded-lg bg-surface-800/80 py-2">
        <span className="h-5 w-5 rounded-full bg-star-gradient" />
        <span className="h-5 w-5 rounded-full bg-surface-600" />
        <span className="h-5 w-5 rounded-full bg-surface-600" />
      </div>

      {/* chat */}
      <div className="panel relative flex min-w-0 flex-1 flex-col gap-1.5 rounded-lg bg-surface-700/90 p-2">
        <span className="text-[11px] font-semibold text-gray-100"># Geral</span>
        <div className="flex items-center gap-1.5">
          <span className="h-4 w-4 shrink-0 rounded-full bg-star-gradient" />
          <span className="h-2 w-16 rounded bg-gray-300/80" />
          <span className="h-2 w-8 rounded bg-surface-600" />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-4 w-4 shrink-0 rounded-full bg-surface-600" />
          <span className="h-2 w-24 rounded bg-gray-400/70" />
        </div>
        <div className="mt-auto flex items-center gap-1.5">
          <span className="h-5 flex-1 rounded bg-surface-800" />
          <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-surface-900">Enviar</span>
        </div>
      </div>

      {/* chamada */}
      <div className="relative flex w-20 shrink-0 flex-col gap-1.5">
        <div className="speaking-glow flex flex-1 items-center justify-center rounded-lg bg-surface-700">
          <span className="h-6 w-6 rounded-full bg-star-gradient" />
        </div>
        <div className="tile-rim flex flex-1 items-center justify-center rounded-lg bg-surface-700">
          <span className="h-6 w-6 rounded-full bg-surface-600" />
        </div>
      </div>
      {/* por cima da telinha, para a chuva de meteoros aparecer inteira na prévia */}
      {theme === "azul" && <Meteors mini />}
      <span className="sr-only">Prévia do tema {name}</span>
    </div>
  );
}
