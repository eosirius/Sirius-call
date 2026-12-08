import { ipcMain, net } from "electron";
import { normalizeServerUrl, readDefaultServerUrl, readServerUrl, saveServerUrl } from "./config";
import { isConnectFrame } from "./trust";

export const CONNECT_CHANNELS = {
  info: "sirius:connect-info",
  connect: "sirius:connect",
} as const;

type ConnectResult = { ok: true } | { ok: false; error: string };

/** O endereço responde como um servidor Sirius-call? (`GET /api/health` → `{ ok: true }`) */
async function checkServer(origin: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await net.fetch(`${origin}/api/health`, { signal: controller.signal });
    if (!res.ok) return "O endereço respondeu, mas não parece um servidor Sirius-call.";
    const body = (await res.json()) as { ok?: unknown };
    return body.ok === true ? null : "O endereço respondeu, mas não parece um servidor Sirius-call.";
  } catch {
    return "Não consegui falar com esse endereço. Confira se está certo e se o servidor está ligado.";
  } finally {
    clearTimeout(timer);
  }
}

/** Tela local "conectar": o app pergunta o servidor, testa e só então guarda. */
export function registerConnect(onConnected: (origin: string) => void): void {
  ipcMain.handle(CONNECT_CHANNELS.info, (event) => {
    if (!isConnectFrame(event.senderFrame)) return null;
    return { current: readServerUrl() ?? readDefaultServerUrl() };
  });

  ipcMain.handle(CONNECT_CHANNELS.connect, async (event, input: unknown): Promise<ConnectResult> => {
    if (!isConnectFrame(event.senderFrame)) return { ok: false, error: "Pedido não autorizado." };
    if (typeof input !== "string" || input.length > 300) return { ok: false, error: "Endereço inválido." };

    const origin = normalizeServerUrl(input);
    if (!origin) {
      return {
        ok: false,
        error: "Endereço inválido. Use algo como https://meu-sirius.onrender.com (http só vale para localhost).",
      };
    }

    const problem = await checkServer(origin);
    if (problem) return { ok: false, error: problem };

    saveServerUrl(origin);
    onConnected(origin);
    return { ok: true };
  });
}
