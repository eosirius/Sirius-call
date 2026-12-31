import { useCallback, useEffect, useRef, useState } from "react";
import { useChat } from "../hooks/useChat";
import { useDirectCall } from "../hooks/useDirectCall";
import { useFriends } from "../hooks/useFriends";
import { useToast } from "../hooks/useToast";
import type { JoinTarget } from "../lib/api";
import { getTauriBridge } from "../lib/desktop";
import { parseDeepLink, type DeepLink } from "../lib/desktop/deepLink";
import Modal from "./Modal";
import Toast from "./Toast";

interface DesktopIntegrationProps {
  /** Entra num canal (ou palco): vai para a sala se não houver chamada, troca de sala se houver. */
  onJoin: (target: JoinTarget) => Promise<void>;
}

/**
 * A parte do app web que conversa com o app desktop em Tauri: status da bandeja, "Nova chamada", abrir o canal de um
 * aviso e links `sirius-call://`. Não desenha nada fora do navegador comum e do Electron (devolve null).
 *
 * Link `sirius-call://` NUNCA age sozinho: qualquer site pode disparar um, então entrar numa chamada ou ligar para
 * alguém só acontece depois de a pessoa confirmar na janela daqui.
 */
export default function DesktopIntegration({ onJoin }: DesktopIntegrationProps) {
  const bridge = getTauriBridge();
  const friends = useFriends();
  const direct = useDirectCall();
  const { openChat } = useChat();
  const { toast, show } = useToast();
  const [link, setLink] = useState<DeepLink | null>(null);
  const [busy, setBusy] = useState(false);

  // As funções mudam a cada renderização dos provedores; os ouvintes (que são registrados uma vez) leem a versão atual daqui.
  const latest = useRef({ friends, openChat, show });
  latest.current = { friends, openChat, show };

  // Status da bandeja <-> servidor. A bandeja só avisa; quem troca o status é a conta logada.
  // A bandeja só conhece Online e Invisível: Ausente e Não perturbar contam como Online.
  const presence = friends.overview?.presence === "invisible" ? "invisible" : "online";
  useEffect(() => {
    void bridge?.setTrayPresence(presence);
  }, [bridge, presence]);

  const fetchLink = useCallback(async () => {
    const next = parseDeepLink(await bridge?.takeDeepLink());
    if (next) setLink(next);
  }, [bridge]);

  useEffect(() => {
    if (!bridge) return;
    let cancelled = false;
    const offs: Array<() => void> = [];
    const keep = (promise: Promise<() => void>) => {
      void promise.then((off) => (cancelled ? off() : offs.push(off))).catch(() => undefined);
    };

    keep(
      bridge.on<string>("sirius-tray-presence", (value) => {
        const { friends: f, show: toastNow } = latest.current;
        if (value !== "online" && value !== "invisible") return;
        if (!f.enabled) {
          toastNow("O status só existe para contas (convidado não tem amigos).", "info");
          return;
        }
        f.setPresence(value).catch(() => toastNow("Não foi possível trocar o status.", "error"));
      })
    );
    keep(bridge.on("sirius-new-call", () => window.dispatchEvent(new CustomEvent("sirius:new-call"))));
    keep(bridge.on<string>("sirius-open-channel", (channelId) => typeof channelId === "string" && latest.current.openChat(channelId)));
    keep(bridge.on("sirius-deep-link", () => void fetchLink()));
    void fetchLink(); // link que abriu o app (ou que chegou antes do login)

    return () => {
      cancelled = true;
      for (const off of offs) off();
    };
  }, [bridge, fetchLink]);

  async function confirm() {
    const current = link;
    if (!current || busy) return;
    setBusy(true);
    try {
      if (current.kind === "call") await direct.start(current.id);
      else await onJoin({ kind: "channel", channelId: current.id });
      setLink(null);
    } catch (err) {
      setLink(null);
      show(err instanceof Error && err.message ? err.message : "Não foi possível abrir este link.", "error");
    } finally {
      setBusy(false);
    }
  }

  if (!bridge) return null;

  const friend = link?.kind === "call" ? friends.overview?.friends.find((f) => f.id === link.id) : undefined;
  const callBlocked = link?.kind === "call" && !friend;

  return (
    <>
      <Toast toast={toast} />
      {link && (
        <Modal title="Abrir link do Sirius-call?" onClose={() => setLink(null)}>
          <div className="space-y-4 p-4">
            <p className="text-sm text-gray-300">
              {link.kind === "join" && "Um link pede para você entrar num canal de voz. Seu microfone só abre se você ligar."}
              {link.kind === "stage" && "Um link pede para você entrar num palco."}
              {link.kind === "call" &&
                (friend ? `Um link pede para ligar para ${friend.name}.` : "Um link pede para ligar para alguém que não está na sua lista de amigos. Só dá para ligar para amigos.")}
            </p>
            <p className="text-xs text-gray-400">Só continue se foi você quem abriu este link.</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLink(null)}
                className="rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium text-ink outline-none transition hover:bg-surface-700 focus-visible:ring-2 focus-visible:ring-accent"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy || callBlocked}
                onClick={() => void confirm()}
                className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
              >
                {link.kind === "call" ? "Ligar" : "Entrar"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
