import { useEffect, useRef } from "react";
import { useRoomContext } from "@livekit/components-react";
import { ConnectionState, Room, RoomEvent } from "livekit-client";
import { DEVICE_KINDS } from "../lib/devices/prefs";
import { supportsOutputSelection } from "./useMediaDevices";
import { useSettings } from "./useSettings";

/**
 * Ao entrar na sala, aplica o microfone, a saída de som e a câmera que o usuário escolheu antes.
 * Só usa um dispositivo salvo se ele ainda estiver conectado; senão, fica o padrão do sistema.
 */
export function useApplyDevicePrefs(): void {
  const room = useRoomContext();
  const { devices } = useSettings();

  // Lemos as preferências no momento da conexão, sem reaplicar a cada mudança nas Configurações
  // (lá a troca já é feita na hora).
  const prefsRef = useRef(devices);
  prefsRef.current = devices;

  useEffect(() => {
    let cancelled = false;

    async function apply() {
      for (const kind of DEVICE_KINDS) {
        const wanted = prefsRef.current[kind];
        if (!wanted) continue;
        if (kind === "audiooutput" && !supportsOutputSelection()) continue;

        try {
          const available = await Room.getLocalDevices(kind, false);
          if (cancelled) return;
          if (!available.some((d) => d.deviceId === wanted)) continue;
          if (room.getActiveDevice(kind) === wanted) continue;
          await room.switchActiveDevice(kind, wanted);
        } catch {
          // Dispositivo em uso ou sem permissão: seguimos com o padrão.
        }
      }
    }

    const handleConnected = () => void apply();
    if (room.state === ConnectionState.Connected) {
      handleConnected();
    } else {
      room.once(RoomEvent.Connected, handleConnected);
    }

    return () => {
      cancelled = true;
      room.off(RoomEvent.Connected, handleConnected);
    };
  }, [room]);
}
