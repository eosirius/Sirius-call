import { useCallback, useEffect, useState } from "react";
import { fetchRareStickers, type RareStickerState } from "../lib/api";

/** O estado das figurinhas raras desta conta (quais abriram e o que falta). Consulta quando o seletor abre. */
export function useRareStickers(active: boolean): { rare: RareStickerState[] | null; error: string | null; reload: () => void } {
  const [rare, setRare] = useState<RareStickerState[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    setError(null);
    fetchRareStickers()
      .then((value) => alive && setRare(value))
      .catch((err: unknown) => alive && setError(err instanceof Error ? err.message : "Não foi possível carregar as figurinhas raras."));
    return () => {
      alive = false;
    };
  }, [active, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { rare, error, reload };
}
