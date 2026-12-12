import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { activeMutes, mutesSnapshot, subscribeMutes, type MuteMap } from "../lib/groups/mute";

/** As constelações silenciadas agora, atualizando quando o silêncio muda ou termina. */
export function useMutedGroups(): MuteMap {
  const snapshot = useSyncExternalStore(subscribeMutes, mutesSnapshot, () => "");
  const [tick, setTick] = useState(0);
  const map = useMemo(() => activeMutes(), [snapshot, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quando o silêncio mais próximo acaba, recalcula.
  useEffect(() => {
    const ends = Object.values(map).filter((until) => until > 0);
    if (ends.length === 0) return;
    const wait = Math.min(...ends) - Date.now();
    const timer = setTimeout(() => setTick((n) => n + 1), Math.min(Math.max(wait, 0) + 50, 2_000_000_000));
    return () => clearTimeout(timer);
  }, [map]);

  return map;
}
