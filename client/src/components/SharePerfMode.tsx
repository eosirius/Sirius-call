import { useEffect } from "react";
import { useLocalParticipant } from "@livekit/components-react";
import { useSettings } from "../hooks/useSettings";
import { applyPerfMode } from "../lib/perfMode";

/** Liga o modo desempenho enquanto a transmissão de tela estiver ativa (se a pessoa não desligou a opção). Não desenha nada. */
export default function SharePerfMode() {
  const { isScreenShareEnabled } = useLocalParticipant();
  const { screenShare } = useSettings();
  const active = isScreenShareEnabled && screenShare.pauseAnimations;

  useEffect(() => {
    applyPerfMode(active);
    return () => applyPerfMode(false); // ao sair da sala, tudo volta ao normal
  }, [active]);

  return null;
}
