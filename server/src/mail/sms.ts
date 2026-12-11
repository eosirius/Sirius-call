export interface SmsMessage {
  /** Telefone no formato internacional, ex.: "+5511988887777". */
  to: string;
  text: string;
}

/** Quem envia SMS. `log` = nenhum provedor configurado: a mensagem (com o código) só aparece no log do servidor. */
export interface SmsSender {
  readonly kind: "twilio" | "log";
  send(message: SmsMessage): Promise<void>;
}

export interface SmsConfig {
  twilioAccountSid?: string;
  twilioAuthToken?: string;
  /** Número remetente (ex.: "+15005550006") ou, no lugar dele, o id de um Messaging Service. */
  twilioFrom?: string;
  twilioMessagingServiceSid?: string;
}

export interface SmsDeps {
  fetch?: typeof fetch;
  log?: Pick<Console, "log" | "warn">;
}

/** Twilio por HTTPS (sem biblioteca) ou, sem configuração, o log do servidor. Nunca imprime o token. */
export function createSmsSender(config: SmsConfig, deps: SmsDeps = {}): SmsSender {
  const log = deps.log ?? console;
  const doFetch = deps.fetch ?? fetch;
  const { twilioAccountSid: sid, twilioAuthToken: token } = config;
  const sender: Record<string, string> | null = config.twilioMessagingServiceSid ? { MessagingServiceSid: config.twilioMessagingServiceSid } : config.twilioFrom ? { From: config.twilioFrom } : null;

  if (sid && token && sender) {
    return {
      kind: "twilio",
      async send(message) {
        const body = new URLSearchParams({ To: message.to, Body: message.text, ...sender });
        let res: Response;
        try {
          res = await doFetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
            method: "POST",
            headers: {
              Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body,
            signal: AbortSignal.timeout(15_000),
          });
        } catch {
          throw new Error("não consegui falar com a Twilio");
        }
        if (!res.ok) {
          const detail = await res.text().catch(() => "");
          throw new Error(`a Twilio recusou o envio (${res.status}) ${detail.slice(0, 200)}`.trim());
        }
      },
    };
  }
  if (sid || token || config.twilioFrom || config.twilioMessagingServiceSid) {
    log.warn("SMS: defina TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN e TWILIO_FROM (ou TWILIO_MESSAGING_SERVICE_SID). Enquanto isso, os códigos por SMS só aparecem neste log.");
  }

  return {
    kind: "log",
    async send(message) {
      log.log(["[SMS NÃO configurado: mensagem mostrada só aqui, no log do servidor]", `  Para: ${message.to}`, `  Texto: ${message.text}`].join("\n"));
    },
  };
}
