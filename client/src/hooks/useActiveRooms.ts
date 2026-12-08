import { useEffect, useState } from "react";
import { fetchRooms, type RoomInfo } from "../lib/api";
import { samePayload } from "../lib/samePayload";

/** Lista as salas ativas, atualizando a cada poucos segundos (e pausando com a aba escondida). */
export function useActiveRooms(intervalMs = 5000): RoomInfo[] {
  const [rooms, setRooms] = useState<RoomInfo[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (document.hidden) return;
      try {
        const next = await fetchRooms();
        if (!cancelled) setRooms((current) => (samePayload(current, next) ? current : next));
      } catch {
        // A lista é só um atalho. Se falhar, a entrada manual continua funcionando.
      }
    }

    void load();
    const timer = setInterval(() => void load(), intervalMs);
    const onVisible = () => void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs]);

  return rooms;
}
