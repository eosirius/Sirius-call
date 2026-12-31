import { createPrivateKey, sign } from "node:crypto";
import type { PushOutcome } from "./webpush.js";

// Firebase Cloud Messaging (HTTP v1) sem dependências: só o módulo "crypto" do Node e o `fetch`.
// Serve ao app Android nativo (android/), que recebe um token do FCM. No navegador e no PWA o aviso continua sendo Web Push
// (o próprio Chrome entrega por dentro do FCM, sem credencial nossa), veja push/webpush.ts.
// Fluxo: conta de serviço (JSON do Firebase) -> JWT RS256 -> token OAuth2 (1 h, guardado) -> POST messages:send.

export interface FcmConfig {
  projectId: string;
  clientEmail: string;
  /** Chave privada RSA (PEM) da conta de serviço. Segredo: nunca vai para log nem para o client. */
  privateKey: string;
}

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

/** Lê o JSON da conta de serviço (em base64, como vem de FCM_SERVICE_ACCOUNT_JSON). Lança Error sem nunca citar a chave. */
export function parseFcmServiceAccount(base64: string): FcmConfig {
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(base64.trim(), "base64").toString("utf8"));
  } catch {
    throw new Error("FCM_SERVICE_ACCOUNT_JSON deve ser o arquivo da conta de serviço do Firebase em base64.");
  }
  const o = (json ?? {}) as Record<string, unknown>;
  const projectId = typeof o.project_id === "string" ? o.project_id : "";
  const clientEmail = typeof o.client_email === "string" ? o.client_email : "";
  const privateKey = typeof o.private_key === "string" ? o.private_key : "";
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error("FCM_SERVICE_ACCOUNT_JSON precisa ter project_id, client_email e private_key.");
  }
  try {
    createPrivateKey(privateKey);
  } catch {
    throw new Error("A private_key de FCM_SERVICE_ACCOUNT_JSON não é uma chave PEM válida.");
  }
  return { projectId, clientEmail, privateKey };
}

/** O que o app Android recebe. Mensagem só de dados: o app monta o aviso (e o toque abre o canal certo). */
export interface FcmPayload {
  title: string;
  body: string;
  tag?: string;
  channelId?: string;
  threadId?: string;
}

export interface FcmOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
}

export class FcmSender {
  private accessToken: { value: string; expiresAt: number } | null = null;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly timeoutMs: number;

  constructor(private readonly config: FcmConfig, options: FcmOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? Date.now;
    this.timeoutMs = options.timeoutMs ?? 10_000;
  }

  private assertion(): string {
    const iat = Math.floor(this.now() / 1000);
    const enc = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const input = `${enc({ alg: "RS256", typ: "JWT" })}.${enc({ iss: this.config.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 3600 })}`;
    const signature = sign("sha256", Buffer.from(input), createPrivateKey(this.config.privateKey));
    return `${input}.${signature.toString("base64url")}`;
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await this.fetchImpl(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  private async token(force = false): Promise<string | null> {
    const cached = this.accessToken;
    if (!force && cached && cached.expiresAt - 60_000 > this.now()) return cached.value;
    const res = await this.request(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: this.assertion() }).toString(),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown } | null;
    if (!data || typeof data.access_token !== "string") return null;
    const seconds = typeof data.expires_in === "number" ? data.expires_in : 3600;
    this.accessToken = { value: data.access_token, expiresAt: this.now() + seconds * 1000 };
    return data.access_token;
  }

  /**
   * Envia um aviso a um aparelho. "gone": o token não existe mais (app desinstalado): quem chamou deve apagá-lo.
   * "error": falha passageira ou de configuração (a conta de serviço sem permissão, por exemplo); nada é apagado.
   */
  async send(deviceToken: string, payload: FcmPayload): Promise<PushOutcome> {
    const data: Record<string, string> = { title: payload.title, body: payload.body };
    if (payload.tag) data.tag = payload.tag;
    if (payload.channelId) data.channelId = payload.channelId;
    if (payload.threadId) data.threadId = payload.threadId;
    const body = JSON.stringify({ message: { token: deviceToken, data, android: { priority: "HIGH", ttl: "3600s" } } });
    const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(this.config.projectId)}/messages:send`;

    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const accessToken = await this.token(attempt > 0);
        if (!accessToken) return "error";
        const res = await this.request(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body,
        });
        if (res.ok) return "ok";
        if (res.status === 401 && attempt === 0) continue; // token OAuth vencido ou revogado: pede outro e tenta uma vez
        if (res.status === 404) return "gone";
        if (res.status === 400) {
          // 400 também vale para mensagem mal montada; só um token inválido (INVALID_ARGUMENT sobre o token) o apaga.
          const err = (await res.json().catch(() => null)) as { error?: { message?: unknown; details?: { errorCode?: unknown }[] } } | null;
          const code = err?.error?.details?.find((d) => typeof d.errorCode === "string")?.errorCode;
          const message = typeof err?.error?.message === "string" ? err.error.message : "";
          return code === "UNREGISTERED" || code === "INVALID_ARGUMENT" || /registration token/i.test(message) ? "gone" : "error";
        }
        return "error";
      }
      return "error";
    } catch {
      return "error";
    }
  }
}
