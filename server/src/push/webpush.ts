import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto";

// Web Push sem dependências: aviso para o celular/computador mesmo com o app fechado.
// - VAPID (RFC 8292): prova ao serviço de push do navegador que o aviso vem deste servidor (JWT ES256 assinado).
// - Cifra do conteúdo (RFC 8291, "aes128gcm" do RFC 8188): só o aparelho de destino consegue ler o aviso.
// Só o módulo "crypto" do Node.

export const b64u = (data: Uint8Array): string => Buffer.from(data).toString("base64url");
export const fromB64u = (text: string): Buffer => Buffer.from(text, "base64url");

export interface VapidKeys {
  /** Chave pública (65 bytes, base64url): o navegador a usa para aceitar só avisos deste servidor. */
  publicKey: string;
  /** Chave privada (32 bytes, base64url). Segredo: nunca vai para o client nem para o log. */
  privateKey: string;
  /** Contato do dono do servidor ("mailto:voce@exemplo.com" ou https://...): os serviços de push usam para falar com ele. */
  subject: string;
}

/** Gera um par de chaves VAPID novo (uma vez só; veja `npm run vapid:generate`). */
export function generateVapidKeys(): { publicKey: string; privateKey: string } {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const priv = ecdh.getPrivateKey();
  const padded = Buffer.concat([Buffer.alloc(32 - priv.length), priv]);
  return { publicKey: b64u(ecdh.getPublicKey()), privateKey: b64u(padded) };
}

/** As chaves estão no formato certo (65 e 32 bytes) e combinam entre si? */
export function vapidProblem(keys: Pick<VapidKeys, "publicKey" | "privateKey">): string | null {
  try {
    const pub = fromB64u(keys.publicKey);
    const priv = fromB64u(keys.privateKey);
    if (pub.length !== 65 || pub[0] !== 4) return "VAPID_PUBLIC_KEY deve ter 65 bytes (base64url).";
    if (priv.length !== 32) return "VAPID_PRIVATE_KEY deve ter 32 bytes (base64url).";
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(priv);
    if (!ecdh.getPublicKey().equals(pub)) return "VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY não são do mesmo par.";
    return null;
  } catch {
    return "As chaves VAPID não são base64url válido.";
  }
}

/** O JWT (ES256) que acompanha o pedido ao serviço de push. `audience` = origem do endereço do serviço. */
export function vapidJwt(audience: string, keys: VapidKeys, nowSeconds: number = Math.floor(Date.now() / 1000)): string {
  const enc = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const signingInput = `${enc({ typ: "JWT", alg: "ES256" })}.${enc({ aud: audience, exp: nowSeconds + 12 * 3600, sub: keys.subject })}`;
  const pub = fromB64u(keys.publicKey);
  const key = createPrivateKey({
    key: { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)), d: keys.privateKey },
    format: "jwk",
  });
  const signature = sign("sha256", Buffer.from(signingInput), { key, dsaEncoding: "ieee-p1363" });
  return `${signingInput}.${b64u(signature)}`;
}

/** Só aceitamos enviar para os serviços de push dos navegadores conhecidos (impede usar o servidor para chamar qualquer endereço). */
export function isAllowedEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return (
    host === "fcm.googleapis.com" ||
    host === "push.services.mozilla.com" ||
    host.endsWith(".push.services.mozilla.com") ||
    host === "web.push.apple.com" ||
    host.endsWith(".push.apple.com") ||
    host.endsWith(".notify.windows.com")
  );
}

/**
 * Cifra o conteúdo do aviso para um aparelho (RFC 8291). `p256dh` e `auth` são os da inscrição (base64url).
 * Devolve o corpo do pedido ("aes128gcm"). `fixed` só existe para testes (sal e chave efêmera conhecidos).
 */
export function encryptPayload(
  plain: Buffer,
  p256dh: string,
  auth: string,
  fixed?: { salt?: Buffer; ephemeral?: ReturnType<typeof createECDH> }
): Buffer {
  const uaPublic = fromB64u(p256dh);
  const authSecret = fromB64u(auth);
  if (uaPublic.length !== 65 || authSecret.length !== 16) throw new Error("inscrição inválida");

  const ephemeral = fixed?.ephemeral ?? createECDH("prime256v1");
  if (!fixed?.ephemeral) ephemeral.generateKeys();
  const asPublic = ephemeral.getPublicKey();
  const shared = ephemeral.computeSecret(uaPublic);

  // IKM = HKDF(sal = segredo de autenticação, ikm = segredo compartilhado, info = "WebPush: info" + chaves públicas)
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", shared, authSecret, keyInfo, 32));

  const salt = fixed?.salt ?? randomBytes(16);
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));

  // Um único registro: o conteúdo + 0x02 (marca do último registro, sem preenchimento).
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([plain, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);

  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, body]);
}

export type PushOutcome = "ok" | "gone" | "error";

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushOptions {
  keys: VapidKeys;
  /** Quanto o serviço pode guardar o aviso se o aparelho estiver desligado (segundos). */
  ttl?: number;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Envia um aviso. "gone": a inscrição não existe mais (404/410): quem chamou deve apagá-la. */
export async function sendPush(target: PushTarget, payload: unknown, options: PushOptions): Promise<PushOutcome> {
  if (!isAllowedEndpoint(target.endpoint)) return "gone";
  const { keys, ttl = 3600, fetchImpl = fetch, timeoutMs = 10_000 } = options;
  let body: Buffer;
  try {
    body = encryptPayload(Buffer.from(JSON.stringify(payload)), target.p256dh, target.auth);
  } catch {
    return "gone"; // chaves da inscrição inválidas: não adianta tentar de novo
  }
  const jwt = vapidJwt(new URL(target.endpoint).origin, keys);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(target.endpoint, {
      method: "POST",
      headers: {
        Authorization: `vapid t=${jwt}, k=${keys.publicKey}`,
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        "Content-Length": String(body.length),
        TTL: String(ttl),
        Urgency: "normal",
      },
      body,
      signal: controller.signal,
    });
    if (res.status >= 200 && res.status < 300) return "ok";
    if (res.status === 404 || res.status === 410) return "gone";
    return "error";
  } catch {
    return "error";
  } finally {
    clearTimeout(timer);
  }
}
