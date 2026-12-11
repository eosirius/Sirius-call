import { sendSmtp, type SmtpConfig } from "./smtp.js";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** Quem envia e-mails. `log` = nenhum provedor configurado: a mensagem (com o código) só aparece no log do servidor. */
export interface Mailer {
  readonly kind: "resend" | "smtp" | "log";
  send(message: MailMessage): Promise<void>;
}

export interface MailConfig {
  /** Chave da API do Resend (https://resend.com). Funciona por HTTPS, então passa pelo plano grátis do Render. */
  resendApiKey?: string;
  /** Remetente, ex.: "Sirius-call <no-reply@seudominio.com>". Obrigatório com Resend ou SMTP. */
  from?: string;
  smtp?: SmtpConfig;
}

export interface MailerDeps {
  fetch?: typeof fetch;
  log?: Pick<Console, "log" | "warn">;
}

/** Escolhe o provedor: Resend, depois SMTP, depois o log. Nunca imprime chaves nem senhas. */
export function createMailer(config: MailConfig, deps: MailerDeps = {}): Mailer {
  const log = deps.log ?? console;
  const doFetch = deps.fetch ?? fetch;
  const from = config.from?.trim();

  if ((config.resendApiKey || config.smtp) && !from) {
    log.warn("E-mail: defina MAIL_FROM (o remetente) junto com RESEND_API_KEY ou SMTP_HOST. Enquanto isso, os códigos só aparecem neste log.");
  } else if (config.resendApiKey && from) {
    const key = config.resendApiKey;
    return {
      kind: "resend",
      async send(message) {
        let res: Response;
        try {
          res = await doFetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
            body: JSON.stringify({ from, to: [message.to], subject: message.subject, text: message.text, html: message.html }),
            signal: AbortSignal.timeout(15_000),
          });
        } catch {
          throw new Error("não consegui falar com o Resend");
        }
        if (!res.ok) {
          const detail = await res.text().catch(() => "");
          throw new Error(`o Resend recusou o envio (${res.status}) ${detail.slice(0, 200)}`.trim());
        }
      },
    };
  } else if (config.smtp && from) {
    const smtp = config.smtp;
    return { kind: "smtp", send: (message) => sendSmtp(smtp, from, message) };
  }

  return {
    kind: "log",
    async send(message) {
      log.log(
        [
          "[e-mail NÃO configurado: mensagem mostrada só aqui, no log do servidor]",
          `  Para: ${message.to}`,
          `  Assunto: ${message.subject}`,
          ...message.text.split("\n").map((line) => `  | ${line}`),
        ].join("\n")
      );
    },
  };
}
