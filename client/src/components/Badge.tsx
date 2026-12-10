import { badgeInfo, parseBadge } from "../lib/badges/catalog";
import { BadgeGlyph } from "../lib/badges/art";

interface BadgeProps {
  /** Id do selo ("bg_voz"...). Vazio ou desconhecido = nada é desenhado. */
  badge: string | null | undefined;
  /** Mostra só o ícone (para o chat e lugares apertados); o título vai no `title`/leitor de tela. */
  compact?: boolean;
  className?: string;
}

/** O selo de uma pessoa: um ícone e o título, numa pílula discreta. */
export default function Badge({ badge, compact = false, className = "" }: BadgeProps) {
  const id = parseBadge(badge);
  if (!id) return null;
  const info = badgeInfo(id);
  return (
    <span
      title={info.title}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-px align-middle text-[10px] font-semibold leading-4 ${className}`}
      style={{ color: info.color, borderColor: `${info.color}66`, backgroundColor: `${info.color}1a` }}
    >
      <BadgeGlyph id={id} className="h-3 w-3" />
      {compact ? <span className="sr-only">{info.title}</span> : <span className="truncate">{info.title}</span>}
    </span>
  );
}
