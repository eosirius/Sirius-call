import { useEffect, useRef, useSyncExternalStore } from "react";
import { useFriends } from "../../hooks/useFriends";
import { isAutoAwayEnabled, isIdle, lastActivity, noteActivity, subscribeAutoAway } from "../../lib/presence/autoAway";

/** Atividade que conta: mexer o mouse, digitar, tocar, rolar ou voltar para a aba. O movimento do mouse é espaçado (5 s) para não pesar. */
const EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;
const THROTTLE_MS = 5_000;
const CHECK_MS = 30_000;

/**
 * Não desenha nada: põe o status em Ausente depois de 10 minutos sem uso (nunca durante uma chamada) e volta a Disponível
 * quando a pessoa mexe de novo. Quem decide o que pode mudar é o servidor: Não perturbar, Invisível e um Ausente escolhido
 * ficam como estão. Só para contas (convidado não tem status).
 */
export default function AutoAway({ inCall }: { inCall: boolean }) {
  const { enabled, overview, autoAway } = useFriends();
  const on = useSyncExternalStore(subscribeAutoAway, isAutoAwayEnabled, () => true);
  const auto = overview?.presenceAuto === true;
  const presence = overview?.presence ?? "online";
  // Valores lidos dentro dos ouvintes sem refazê-los a cada mudança.
  const live = useRef({ auto, presence, on, inCall, enabled });
  live.current = { auto, presence, on, inCall, enabled };
  const lastSent = useRef(0);
  const loaded = useRef(false);

  // Abrir o app é atividade: se ficou um Ausente automático da vez passada, volta a Disponível.
  useEffect(() => {
    if (!enabled || !overview || loaded.current) return;
    loaded.current = true;
    noteActivity();
    if (overview.presenceAuto) void autoAway("back").catch(() => undefined);
  }, [enabled, overview, autoAway]);

  // Entrou numa chamada, ou desligou a opção: se estava Ausente automático, volta.
  useEffect(() => {
    if (enabled && auto && (inCall || !on)) void autoAway("back").catch(() => undefined);
  }, [enabled, auto, inCall, on, autoAway]);

  useEffect(() => {
    if (!enabled) return;
    let lastWrite = 0;
    function activity() {
      const now = Date.now();
      if (now - lastWrite < THROTTLE_MS) return;
      lastWrite = now;
      noteActivity(now);
      // Voltou: se o Ausente era automático, desfaz (o servidor confere de novo).
      if (live.current.auto && now - lastSent.current > 2_000) {
        lastSent.current = now;
        void autoAway("back").catch(() => undefined);
      }
    }
    function visible() {
      if (document.visibilityState === "visible") activity();
    }
    for (const name of EVENTS) window.addEventListener(name, activity, { passive: true });
    window.addEventListener("focus", activity);
    document.addEventListener("visibilitychange", visible);
    const timer = window.setInterval(() => {
      const state = live.current;
      if (!state.on || state.inCall || state.presence !== "online") return;
      if (isIdle(Date.now(), lastActivity(lastWrite))) {
        lastSent.current = Date.now();
        void autoAway("away").catch(() => undefined);
      }
    }, CHECK_MS);
    return () => {
      for (const name of EVENTS) window.removeEventListener(name, activity);
      window.removeEventListener("focus", activity);
      document.removeEventListener("visibilitychange", visible);
      window.clearInterval(timer);
    };
  }, [enabled, autoAway]);

  return null;
}
