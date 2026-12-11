import { randomBytes } from "node:crypto";
import net from "node:net";
import tls from "node:tls";
import type { MailMessage } from "./mailer.js";

/** Configuração mínima de SMTP (sem biblioteca: só o que um e-mail de código precisa). */
export interface SmtpConfig {
  host: string;
  port: number;
  /** true = TLS já na conexão (porta 465). false = começa em texto e sobe para TLS com STARTTLS, se o servidor oferecer. */
  secure: boolean;
  user?: string;
  pass?: string;
  /** Só para testes com certificado de mentira. Em produção fica sempre verdadeiro. */
  rejectUnauthorized?: boolean;
  /** Só para testes: aceita enviar usuário e senha sem criptografia. */
  allowInsecureAuth?: boolean;
  timeoutMs?: number;
}

interface Reply {
  code: number;
  lines: string[];
}

/** Lê as respostas do servidor SMTP (uma resposta pode ter várias linhas: "250-..." e termina em "250 ..."). */
class Conn {
  private buffer = "";
  private lines: string[] = [];
  private waiting: { resolve: (r: Reply) => void; reject: (e: Error) => void } | null = null;
  private failure: Error | null = null;

  constructor(readonly socket: net.Socket) {
    // Sem setEncoding: no STARTTLS o mesmo socket passa a carregar bytes cifrados, que não podem virar texto antes da hora.
    socket.on("data", (chunk: Buffer) => {
      this.buffer += chunk.toString("utf8");
      let index: number;
      while ((index = this.buffer.indexOf("\n")) >= 0) {
        this.lines.push(this.buffer.slice(0, index).replace(/\r$/, ""));
        this.buffer = this.buffer.slice(index + 1);
      }
      this.settle();
    });
    socket.on("error", (err) => this.fail(err));
    socket.on("timeout", () => this.fail(new Error("o servidor de e-mail demorou demais para responder")));
    socket.on("close", () => this.fail(new Error("o servidor de e-mail encerrou a conexão")));
  }

  private fail(err: Error): void {
    this.failure ??= err;
    if (this.waiting) {
      const { reject } = this.waiting;
      this.waiting = null;
      reject(this.failure);
    }
    this.socket.destroy();
  }

  private settle(): void {
    if (!this.waiting) return;
    const last = this.lines.findIndex((l) => /^\d{3} ?$|^\d{3} /.test(l));
    if (last < 0) return;
    const taken = this.lines.splice(0, last + 1);
    const { resolve } = this.waiting;
    this.waiting = null;
    resolve({ code: Number(taken[taken.length - 1].slice(0, 3)), lines: taken.map((l) => l.slice(4)) });
  }

  read(): Promise<Reply> {
    if (this.failure && this.lines.length === 0) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => {
      this.waiting = { resolve, reject };
      this.settle();
    });
  }

  async command(line: string, ok: number[]): Promise<Reply> {
    this.socket.write(`${line}\r\n`);
    return this.expect(ok);
  }

  async expect(ok: number[]): Promise<Reply> {
    const reply = await this.read();
    if (!ok.includes(reply.code)) throw new Error(`o servidor de e-mail respondeu ${reply.code} ${reply.lines.join(" ").slice(0, 160)}`);
    return reply;
  }
}

function noBreaks(text: string): string {
  return text.replace(/[\r\n]+/g, " ").trim();
}

/** "Sirius-call <no-reply@exemplo.com>" -> "no-reply@exemplo.com". */
export function bareAddress(from: string): string {
  const match = /<([^<>\s]+)>/.exec(from);
  return noBreaks(match ? match[1] : from);
}

function encodeHeader(text: string): string {
  return /^[\x20-\x7e]*$/.test(text) ? noBreaks(text) : `=?UTF-8?B?${Buffer.from(noBreaks(text), "utf8").toString("base64")}?=`;
}

function wrap64(text: string): string {
  return (Buffer.from(text, "utf8").toString("base64").match(/.{1,76}/g) ?? []).join("\r\n");
}

/** Monta a mensagem (cabeçalhos + texto + HTML, em base64 UTF-8). Exportada para os testes. */
export function buildMessage(from: string, msg: MailMessage, now = new Date()): string {
  const boundary = `sirius-${randomBytes(8).toString("hex")}`;
  const domain = bareAddress(from).split("@")[1] ?? "localhost";
  const head = [
    `From: ${noBreaks(from)}`,
    `To: ${noBreaks(msg.to)}`,
    `Subject: ${encodeHeader(msg.subject)}`,
    `Date: ${now.toUTCString()}`,
    `Message-ID: <${randomBytes(12).toString("hex")}@${domain}>`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];
  const parts = [`--${boundary}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", wrap64(msg.text)];
  if (msg.html) {
    parts.push(`--${boundary}`, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", wrap64(msg.html));
  }
  parts.push(`--${boundary}--`, "");
  return `${head.join("\r\n")}\r\n\r\n${parts.join("\r\n")}`;
}

/** Envia um e-mail por SMTP. Rejeita (com uma mensagem sem segredos) se qualquer passo falhar. */
export async function sendSmtp(config: SmtpConfig, from: string, msg: MailMessage): Promise<void> {
  const timeout = config.timeoutMs ?? 15_000;
  const verify = config.rejectUnauthorized ?? true;
  const raw = config.secure
    ? tls.connect({ host: config.host, port: config.port, servername: config.host, rejectUnauthorized: verify })
    : net.connect({ host: config.host, port: config.port });
  raw.setTimeout(timeout);
  let conn = new Conn(raw);
  let encrypted = config.secure;
  const hello = `EHLO ${noBreaks(bareAddress(from).split("@")[1] ?? "localhost")}`;

  try {
    await conn.expect([220]);
    let caps = (await conn.command(hello, [250])).lines.map((l) => l.toUpperCase());

    if (!encrypted && caps.some((c) => c.startsWith("STARTTLS"))) {
      await conn.command("STARTTLS", [220]);
      raw.removeAllListeners("data");
      const upgraded = tls.connect({ socket: raw, servername: config.host, rejectUnauthorized: verify });
      upgraded.setTimeout(timeout);
      conn = new Conn(upgraded);
      encrypted = true;
      caps = (await conn.command(hello, [250])).lines.map((l) => l.toUpperCase());
    }

    if (config.user && config.pass) {
      if (!encrypted && !config.allowInsecureAuth) {
        throw new Error("o servidor de e-mail não oferece conexão criptografada (STARTTLS); não envio usuário e senha em texto aberto");
      }
      const plain = Buffer.from(`\0${config.user}\0${config.pass}`, "utf8").toString("base64");
      if (caps.some((c) => c.startsWith("AUTH") && c.includes("PLAIN"))) {
        await conn.command(`AUTH PLAIN ${plain}`, [235]);
      } else {
        await conn.command("AUTH LOGIN", [334]);
        await conn.command(Buffer.from(config.user, "utf8").toString("base64"), [334]);
        await conn.command(Buffer.from(config.pass, "utf8").toString("base64"), [235]);
      }
    }

    await conn.command(`MAIL FROM:<${bareAddress(from)}>`, [250]);
    await conn.command(`RCPT TO:<${noBreaks(msg.to)}>`, [250, 251]);
    await conn.command("DATA", [354]);
    // Linhas que começam com "." ganham outro "." (dot-stuffing); o fim é <CRLF>.<CRLF>.
    const body = buildMessage(from, msg).replace(/^\./gm, "..");
    conn.socket.write(`${body}\r\n.\r\n`);
    await conn.expect([250]);
    conn.socket.write("QUIT\r\n");
  } finally {
    conn.socket.destroy();
    raw.destroy();
  }
}
