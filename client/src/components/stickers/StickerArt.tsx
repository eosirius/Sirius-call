import { useEffect, useRef, useState, type CSSProperties } from "react";
import { parseStickerId, stickerImageUrl, stickerTitle, type RareTier } from "../../lib/stickers/catalog";

// Uma figurinha. As livres são imagens que se mexem em loop (balançar, quicar, tremer de raiva...). As raras (conquistas)
// ganham um efeito próprio: aura que pulsa atrás, um brilho que passa por cima só do desenho (a máscara é o próprio
// recorte da imagem) e estrelinhas que acendem; a lendária ainda tem um anel de arco-íris girando. Tudo isso é CSS em
// styles/index.css ("Figurinhas animadas"), só com transform e opacity. A figurinha só anima enquanto está na tela, e
// para no modo desempenho, em "reduzir animações" e no pedido de menos movimento do sistema.

interface StickerArtProps {
  /** "s:oi" ou "r:voz-1h" (ids antigos "s:<avatar>.<ação>" viram a figurinha equivalente). */
  id: string;
  /** Figurinha rara ainda não conquistada: fica escura, parada, com um cadeado. */
  locked?: boolean;
  /** Tamanho e posição, por exemplo "h-24 w-24". A figurinha é quadrada. */
  className?: string;
}

/** Só anima enquanto a figurinha está na tela: uma lista longa não deixa dezenas de animações rodando fora de vista. */
function useOnScreen() {
  const ref = useRef<HTMLSpanElement>(null);
  const [live, setLive] = useState(true);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) setLive(entry.isIntersecting);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, live };
}

/** Um número de 0 a 1 que depende só do texto: cada figurinha começa o loop num ponto diferente. */
function seed(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return (h % 1000) / 1000;
}

/** A estrelinha de quatro pontas (as "Sirius" que piscam em volta das raras). */
function Spark({ className, style }: { className: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`stk-spark stk-m ${className}`} style={style}>
      <path d="M12 0c.8 7 5.2 11.200 12 12-6.800.8-11.200 5.200-12 12-.8-6.800-5.200-11.200-12-12C6.800 11.200 11.200 6.800 12 0z" fill="currentColor" />
    </svg>
  );
}

/** Onde as estrelinhas ficam (em % da figurinha) e quantas aparecem em cada nível. */
const SPARKS: readonly { cls: string; left: string; top: string }[] = [
  { cls: "stk-sp1", left: "6%", top: "8%" },
  { cls: "stk-sp2", left: "84%", top: "16%" },
  { cls: "stk-sp3", left: "2%", top: "62%" },
  { cls: "stk-sp4", left: "88%", top: "68%" },
  { cls: "stk-sp5", left: "46%", top: "-2%" },
  { cls: "stk-sp6", left: "60%", top: "86%" },
];
const SPARK_COUNT: Record<RareTier, number> = { 1: 2, 2: 4, 3: 6 };

/** Desenha uma figurinha. Um id desconhecido vira um quadradinho com "?". */
export default function StickerArt({ id, locked = false, className = "h-24 w-24" }: StickerArtProps) {
  const { ref, live } = useOnScreen();
  const parsed = parseStickerId(id);
  const label = stickerTitle(id);
  const image = parsed ? stickerImageUrl(parsed.kind === "rare" ? parsed.rare.image : parsed.info.name) : null;

  if (!parsed || !image) {
    return (
      <span ref={ref} role="img" aria-label="Figurinha desconhecida" className={`stk relative inline-flex aspect-square items-center justify-center rounded-2xl bg-surface-700 text-3xl font-extrabold text-gray-400 ${className}`}>
        ?
      </span>
    );
  }

  if (parsed.kind === "free") {
    const delay = `${(-seed(parsed.info.name) * 2).toFixed(2)}s`;
    return (
      <span ref={ref} role="img" aria-label={label} className={`stk relative inline-block aspect-square select-none ${className}`} data-live={live}>
        <img src={image} alt="" draggable={false} loading="lazy" decoding="async" data-a={parsed.info.motion} style={{ "--d": delay } as CSSProperties} className="stk-img stk-m absolute inset-0 h-full w-full object-contain" />
      </span>
    );
  }

  const { rare } = parsed;
  const text = locked ? `${label} (bloqueada)` : label;
  const delay = `${(-seed(rare.id) * 3).toFixed(2)}s`;
  return (
    <span ref={ref} role="img" aria-label={text} className={`stk stk-rare relative inline-block aspect-square select-none ${className}`} data-live={live} data-locked={locked} data-tier={rare.tier} style={{ "--d": delay } as CSSProperties}>
      {!locked && <span aria-hidden="true" className="stk-glow stk-m" />}
      {!locked && rare.tier === 3 && <span aria-hidden="true" className="stk-ring stk-m" />}
      <span className="stk-body stk-m absolute inset-0">
        <img src={image} alt="" draggable={false} loading="lazy" decoding="async" className={`absolute inset-0 h-full w-full object-contain ${locked ? "stk-locked" : ""}`} />
        {!locked && (
          <span aria-hidden="true" className="stk-shine" style={{ WebkitMaskImage: `url("${image}")`, maskImage: `url("${image}")` }}>
            <span className="stk-band stk-m" />
            {rare.tier >= 2 && <span className="stk-band stk-band2 stk-m" />}
          </span>
        )}
      </span>
      {!locked && SPARKS.slice(0, SPARK_COUNT[rare.tier]).map((s) => <Spark key={s.cls} className={s.cls} style={{ left: s.left, top: s.top }} />)}
      {locked && (
        <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
          <svg viewBox="0 0 24 24" className="h-1/3 w-1/3 text-gray-200 drop-shadow" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round">
            <rect x="5" y="11" width="14" height="10" rx="2.500" fill="currentColor" fillOpacity="0.2" />
            <path d="M8 11V7.500a4 4 0 0 1 8 0V11" />
          </svg>
        </span>
      )}
    </span>
  );
}
