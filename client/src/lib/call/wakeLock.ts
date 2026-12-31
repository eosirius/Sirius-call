// Tela acesa durante a chamada (no celular a tela apaga sozinha e a pessoa some da conversa). Usa a Wake Lock API quando o
// navegador tem; sem ela (Firefox antigo, iPhone antigo) não faz nada. O navegador solta a trava quando a aba fica escondida,
// então ela é pedida de novo quando a aba volta.

interface Sentinel {
  release: () => Promise<void>;
  addEventListener?: (type: "release", listener: () => void) => void;
}
interface WakeLockNavigator {
  wakeLock?: { request: (type: "screen") => Promise<Sentinel> };
}
interface VisibilityDocument {
  visibilityState: string;
  addEventListener: (type: "visibilitychange", listener: () => void) => void;
  removeEventListener: (type: "visibilitychange", listener: () => void) => void;
}

export interface WakeLockKeeper {
  /** Para de segurar a tela e de pedir de novo. */
  stop: () => Promise<void>;
}

export function wakeLockSupported(nav: WakeLockNavigator = navigator as WakeLockNavigator): boolean {
  return typeof nav.wakeLock?.request === "function";
}

/** Começa a segurar a tela acesa; devolve null se o navegador não sabe fazer isso. Erros (bateria fraca, sem permissão) são ignorados. */
export function keepScreenAwake(nav: WakeLockNavigator = navigator as WakeLockNavigator, doc: VisibilityDocument = document): WakeLockKeeper | null {
  const api = nav.wakeLock;
  if (!api || typeof api.request !== "function") return null;
  let sentinel: Sentinel | null = null;
  let stopped = false;
  let asking = false;

  async function acquire() {
    if (stopped || asking || sentinel || doc.visibilityState !== "visible") return;
    asking = true;
    try {
      const got = await api!.request("screen");
      if (stopped) {
        // Parou enquanto o navegador respondia: solta na hora.
        await got.release().catch(() => undefined);
        return;
      }
      sentinel = got;
      got.addEventListener?.("release", () => {
        if (sentinel === got) sentinel = null;
      });
    } catch {
      // Sem permissão ou bateria fraca: segue sem a trava.
    } finally {
      asking = false;
    }
  }

  const onVisibility = () => void acquire();
  doc.addEventListener("visibilitychange", onVisibility);
  void acquire();

  return {
    async stop() {
      stopped = true;
      doc.removeEventListener("visibilitychange", onVisibility);
      const held = sentinel;
      sentinel = null;
      if (held) await held.release().catch(() => undefined);
    },
  };
}
