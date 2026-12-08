import { useEffect, useState } from "react";
import { fetchRooms, type RoomInfo } from "../lib/api";

/** Lista as salas ativas, atualizando a cada poucos segundos (e pausando com a aba escondida). */
export function useActiveRooms(intervalMs = 5000): RoomInfo[] {
  const [rooms, setRooms] = useState<RoomInfo[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (document.hidden) return;
      try {
        const next = await fetchRooms();
        if (!cancelled) setRooms(next);
      } catch {
        // A lista é só um atalho. Se falhar, a entrada manual continua funcionando.
      }
    }

    void load();
    const timer = setInterval(() => void load(), intervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [intervalMs]);

  return rooms;
}
