/**
 * Esqueleto de carregamento: barras cinzas que pulsam de leve no lugar do conteúdo (como o Riot Client faz antes de a
 * tela chegar). Quando o conteúdo real chega, ele entra com `ui-fade`. Cores do tema; o pulso para junto com as outras animações.
 */
export function SkeletonBar({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`ui-skeleton block rounded-md bg-surface-600 ${className}`} />;
}

/** Linhas de lista (círculo + duas barras) para avatares e nomes carregando. */
export default function SkeletonRows({ count = 4, label = "Carregando..." }: { count?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-2.5">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-2.5" style={{ animationDelay: `${i * 90}ms` }}>
          <SkeletonBar className="h-8 w-8 shrink-0 rounded-full" />
          <span className="min-w-0 flex-1 space-y-1.5">
            <SkeletonBar className={i % 2 ? "h-3 w-2/3" : "h-3 w-1/2"} />
            <SkeletonBar className="h-2.5 w-1/3" />
          </span>
        </div>
      ))}
    </div>
  );
}
