import { useEffect, useState } from "react";
import { searchEverything, type SearchResult } from "../lib/api";

export interface GlobalSearch {
  /** O que a pessoa digitou ficou curto demais (menos de 2 letras): não busca. */
  idle: boolean;
  loading: boolean;
  error: string | null;
  result: SearchResult | null;
}

const MIN_CHARS = 2;
const WAIT_MS = 250;

/**
 * Busca no servidor enquanto a pessoa digita: espera uma pausa (250 ms), cancela a busca anterior e guarda o último
 * resultado até o novo chegar (a lista não pisca). Com `enabled` falso (ex.: sem rede), não busca.
 */
export function useGlobalSearch(query: string, enabled = true): GlobalSearch {
  const text = query.replace(/\s+/g, " ").trim();
  const idle = !enabled || text.length < MIN_CHARS;
  const [state, setState] = useState<{ loading: boolean; error: string | null; result: SearchResult | null }>({ loading: false, error: null, result: null });

  useEffect(() => {
    if (idle) {
      setState({ loading: false, error: null, result: null });
      return;
    }
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    const timer = window.setTimeout(() => {
      searchEverything(text, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) setState({ loading: false, error: null, result });
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setState((s) => ({ ...s, loading: false, error: err instanceof Error ? err.message : "Não foi possível buscar." }));
        });
    }, WAIT_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [idle, text]);

  return { idle, loading: state.loading, error: state.error, result: idle ? null : state.result };
}
