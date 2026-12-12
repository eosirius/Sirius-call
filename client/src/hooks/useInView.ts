import { useEffect, useRef, useState } from "react";

/**
 * true depois que o elemento chegou perto da tela (e continua true: o desenho não some ao rolar de volta).
 * Serve para só montar desenhos pesados (banners, molduras) de quem realmente está à vista; o resto é um espaço reservado.
 * Sem IntersectionObserver (ou fora do navegador) já nasce true.
 */
export function useInView<T extends Element>(rootMargin = "160px"): [(el: T | null) => void, boolean] {
  const supported = typeof IntersectionObserver !== "undefined";
  const [seen, setSeen] = useState(!supported);
  const observer = useRef<IntersectionObserver | null>(null);

  useEffect(() => () => observer.current?.disconnect(), []);

  const ref = (el: T | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el || seen || !supported) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin }
    );
    io.observe(el);
    observer.current = io;
  };

  return [ref, seen];
}
