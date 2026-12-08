import { useCallback, useEffect, useState } from "react";
import { useMaybeRoomContext } from "@livekit/components-react";
import { Room, RoomEvent } from "livekit-client";

/** Só alguns navegadores (Chrome e Edge) deixam escolher a saída de som. */
export function supportsOutputSelection(): boolean {
  return typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;
}

/**
 * Lista os dispositivos de um tipo (microfone, saída de som ou câmera) e acompanha qual está em uso.
 * Atualiza sozinho quando um dispositivo é conectado ou removido.
 *
 * Funciona dentro de uma chamada (o dispositivo em uso vem da sala) e fora dela, como no lobby
 * (o dispositivo mostrado é o que a pessoa salvou, `savedId`, e será aplicado ao entrar).
 */
export function useMediaDevices(kind: MediaDeviceKind, savedId: string | null = null) {
  const room = useMaybeRoomContext();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [activeId, setActiveId] = useState("");

  const refresh = useCallback(
    async (requestPermissions = false) => {
      try {
        // Sem permissão, o navegador esconde os nomes dos dispositivos.
        const list = await Room.getLocalDevices(kind, requestPermissions);
        setDevices(list);
        setActiveId(room?.getActiveDevice(kind) ?? "");
      } catch {
        setDevices([]);
      }
    },
    [kind, room]
  );

  useEffect(() => {
    void refresh(false);

    const handleDeviceChange = () => void refresh(false);
    const handleActiveChanged = (changedKind: MediaDeviceKind, deviceId: string) => {
      if (changedKind === kind) setActiveId(deviceId);
    };

    navigator.mediaDevices?.addEventListener("devicechange", handleDeviceChange);
    room?.on(RoomEvent.ActiveDeviceChanged, handleActiveChanged);
    return () => {
      navigator.mediaDevices?.removeEventListener("devicechange", handleDeviceChange);
      room?.off(RoomEvent.ActiveDeviceChanged, handleActiveChanged);
    };
  }, [kind, room, refresh]);

  // Quando nada foi escolhido ainda, o que está valendo é o dispositivo "padrão" do sistema.
  const currentId = room ? activeId : (savedId ?? "");
  const selectedId = devices.some((d) => d.deviceId === currentId)
    ? currentId
    : (devices.find((d) => d.deviceId === "default")?.deviceId ?? devices[0]?.deviceId ?? "");

  return {
    devices,
    selectedId,
    /** true quando o navegador já liberou os nomes dos dispositivos. */
    hasLabels: devices.some((d) => d.label.length > 0),
    refresh,
  };
}
