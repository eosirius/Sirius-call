import { useRef, type ReactNode } from "react";
import { usePresent } from "../hooks/usePresent";

interface PresenceProps {
  show: boolean;
  /** false = na primeira vez que aparece (o app abrindo com o painel já aberto) não anima a entrada. Padrão: anima. */
  appear?: boolean;
  children: ReactNode;
}

/**
 * Mantém os filhos na tela por um instante depois de `show` virar false, para a animação de saída tocar.
 * Os filhos marcam o que anima com as classes `.ui-*` (styles/index.css), que olham o `data-state` deste invólucro
 * (`display: contents`: ele não muda o layout). Enquanto sai, não recebe cliques.
 */
export default function Presence({ show, appear = true, children }: PresenceProps) {
  const { present, state } = usePresent(show);
  // Guarda o último conteúdo mostrado: na saída, o pai já mandou null/outro valor, mas a tela ainda precisa do que estava aberto.
  const last = useRef<ReactNode>(children);
  if (show) last.current = children;
  // O app abriu com isto já aberto: sem animação de entrada até a primeira vez que for fechado.
  const quiet = useRef(!appear && show);
  if (state === "closed") quiet.current = false;

  if (!present) return null;
  return (
    <div className="ui-presence" data-state={state} data-quiet={quiet.current ? "true" : undefined}>
      {last.current}
    </div>
  );
}
