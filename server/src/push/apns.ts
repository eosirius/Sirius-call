import { createPrivateKey, sign } from "node:crypto";
import http2 from "node:http2";
import type { PushOutcome } from "./webpush.js";

// Apple Push Notification service (APNs) sem dependências: JWT ES256 (chave .p8) e HTTP/2 (`node:http2`).
// Serve a um APP nativo de iOS (que ainda não existe neste projeto). O PWA instalado na tela de início do iPhone (iOS 16.4+)
// NÃO usa isto: ele usa Web Push comum (endereço web.push.apple.com, chaves VAPID), veja push/webpush.ts.

export interface ApnsConfig {
  keyId: string;
  teamId: string;
  /** Chave privada .p8 (PEM PKCS#8). Segredo: nunca vai para log nem para o client. */
  privateKey: string;
  /** Identificador do app (bundle id), o "topic" do APNs. */
  bundleId: string;
  /** true = api.push.apple.com; false = api.sandbox.push.apple.com. */
  production: boolean;
}

/** Monta e confere a configuração a partir do que vem do ambiente. Lança Error sem nunca citar a chave. */
export function parseApnsConfig(input: { keyId: string; teamId: string; p8Base64: string; bundleId: string; production: string | undefined }): ApnsConfig {
  const privateKey = Buffer.from(input.p8Base64.trim(), "base64").toString("utf8");
  try {
    const key = createPrivateKey(privateKey);
    if (key.asymmetricKeyType !== "ec") throw new Error("não é EC");
  } catch {
    throw new Error("APNS_P8_BASE64 deve ser o arquivo .p8 da Apple em base64.");
  }
  if (!/^[A-Z0-9]{10}$/.test(input.keyId)) throw new Error("APNS_KEY_ID deve ter 10 letras e números.");
  if (!/^[A-Z0-9]{10}$/.test(input.teamId)) throw new Error("APNS_TEAM_ID deve ter 10 letras e números.");
  if (!/^[A-Za-z0-9.-]{3,155}$/.test(input.bundleId)) throw new Error("APNS_BUNDLE_ID não parece um identificador de app (ex.: com.exemplo.siriuscall).");
  return { keyId: input.keyId, teamId: input.teamId, privateKey, bundleId: input.bundleId, production: (input.production ?? "").trim().toLowerCase() === "true" };
}

export interface ApnsPayload {
  title: string;
  body: string;
  channelId?: string;
  threadId?: string;
}

export interface ApnsOptions {
  now?: () => number;
  timeoutMs?: number;
  /** Só para testes: abre a conexão HTTP/2 (por padrão, `http2.connect` no servidor da Apple). */
  connect?: (authority: string) => http2.ClientHttp2Session;
}

/** A Apple recusa token de provedor renovado a menos de 20 min e velho de mais de 60 min: renovamos a cada 45. */
const TOKEN_TTL_MS = 45 * 60 * 1000;

export class ApnsSender {
  private jwt: { value: string; at: number } | null = null;
  private session: http2.ClientHttp2Session | null = null;
  private readonly now: () => number;
  private readonly timeoutMs: number;
  private readonly connectFn: (authority: string) => http2.ClientHttp2Session;

  constructor(private readonly config: ApnsConfig, options: ApnsOptions = {}) {
    this.now = options.now ?? Date.now;
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.connectFn = options.connect ?? ((authority) => http2.connect(authority));
  }

  private get authority(): string {
    return this.config.production ? "https://api.push.apple.com" : "https://api.sandbox.push.apple.com";
  }

  private providerToken(force = false): string {
    const current = this.jwt;
    if (!force && current && this.now() - current.at < TOKEN_TTL_MS) return current.value;
    const iat = Math.floor(this.now() / 1000);
    const enc = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const input = `${enc({ alg: "ES256", kid: this.config.keyId })}.${enc({ iss: this.config.teamId, iat })}`;
    const signature = sign("sha256", Buffer.from(input), { key: createPrivateKey(this.config.privateKey), dsaEncoding: "ieee-p1363" });
    const value = `${input}.${signature.toString("base64url")}`;
    this.jwt = { value, at: this.now() };
    return value;
  }

  private connection(): http2.ClientHttp2Session {
    const existing = this.session;
    if (existing && !existing.closed && !existing.destroyed) return existing;
    const session = this.connectFn(this.authority);
    // Conexão que cai não derruba o servidor: a próxima tentativa abre outra.
    session.on("error", () => {
      if (this.session === session) this.session = null;
    });
    session.on("close", () => {
      if (this.session === session) this.session = null;
    });
    session.unref();
    this.session = session;
    return session;
  }

  private post(deviceToken: string, body: string, jwt: string): Promise<{ status: number; reason: string }> {
    return new Promise((resolve, reject) => {
      const req = this.connection().request({
        ":method": "POST",
        ":path": `/3/device/${encodeURIComponent(deviceToken)}`,
        authorization: `bearer ${jwt}`,
        "apns-topic": this.config.bundleId,
        "apns-push-type": "alert",
        "apns-priority": "10",
        "apns-expiration": String(Math.floor(this.now() / 1000) + 3600),
        "content-type": "application/json",
      });
      let status = 0;
      let text = "";
      req.setEncoding("utf8");
      req.setTimeout(this.timeoutMs, () => {
        req.close(http2.constants.NGHTTP2_CANCEL);
        reject(new Error("tempo esgotado"));
      });
      req.on("response", (headers) => {
        status = Number(headers[":status"] ?? 0);
      });
      req.on("data", (chunk: string) => {
        if (text.length < 2000) text += chunk;
      });
      req.on("end", () => {
        let reason = "";
        try {
          const parsed = JSON.parse(text) as { reason?: unknown };
          if (typeof parsed.reason === "string") reason = parsed.reason;
        } catch {
          // corpo vazio (sucesso) ou inválido
        }
        resolve({ status, reason });
      });
      req.on("error", reject);
      req.end(body);
    });
  }

  /** "gone": o token não vale mais (app desinstalado ou token de outro ambiente): quem chamou deve apagá-lo. */
  async send(deviceToken: string, payload: ApnsPayload): Promise<PushOutcome> {
    if (!/^[0-9a-fA-F]{32,200}$/.test(deviceToken)) return "gone";
    const body = JSON.stringify({
      aps: { alert: { title: payload.title, body: payload.body }, sound: "default", ...(payload.channelId ? { "thread-id": payload.channelId } : {}) },
      ...(payload.channelId ? { channelId: payload.channelId } : {}),
      ...(payload.threadId ? { threadId: payload.threadId } : {}),
    });
    try {
      let result = await this.post(deviceToken, body, this.providerToken());
      if (result.status === 403 && result.reason === "ExpiredProviderToken") result = await this.post(deviceToken, body, this.providerToken(true));
      if (result.status === 200) return "ok";
      if (result.status === 410 || (result.status === 400 && result.reason === "BadDeviceToken") || (result.status === 400 && result.reason === "DeviceTokenNotForTopic")) return "gone";
      return "error";
    } catch {
      return "error";
    }
  }
}
