import { useEffect, useState } from "react";

// Fila de montagem dos banners de uma lista: no máximo UM desenho novo por quadro. Sem isso, ao abrir a Coleção ou o Perfil
// todos os banners à vista montam no mesmo instante (junto com a animação de abertura da janela) e a tela dá uma engasgada.
// Com a fila, a lista aparece em poucos quadros seguidos, cada um com o custo de um só desenho.

const waiting: Array<() => void> = [];
let scheduled = false;

function pump(): void {
  scheduled = false;
  waiting.shift()?.();
  if (waiting.length > 0) schedule();
}

function schedule(): void {
  if (scheduled) return;
  scheduled = true;
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(pump);
  else setTimeout(pump, 16);
}

/** Pede uma vaga na fila; devolve a função que desiste dela (se o banner sair da tela antes da vez). */
export function whenSlot(run: () => void): () => void {
  waiting.push(run);
  schedule();
  return () => {
    const i = waiting.indexOf(run);
    if (i >= 0) waiting.splice(i, 1);
  };
}

/** true quando chegou a vez deste banner (só pede a vaga se `want`). Depois de true, continua true. */
export function useMountSlot(want: boolean): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!want || ready) return;
    return whenSlot(() => setReady(true));
  }, [want, ready]);
  return ready;
}
