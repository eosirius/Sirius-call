export type CodePurpose = "reset" | "contact" | "password";

const COPY: Record<CodePurpose, { subject: string; intro: string; ignore: string }> = {
  reset: {
    subject: "Código para redefinir a sua senha",
    intro: "Use este código para redefinir a senha da sua conta no Sirius-call:",
    ignore: "Se você não pediu a redefinição, ignore este e-mail: a sua senha continua a mesma.",
  },
  contact: {
    subject: "Código para confirmar o seu e-mail",
    intro: "Use este código para confirmar o e-mail de recuperação da sua conta no Sirius-call:",
    ignore: "Se você não pediu para vincular este e-mail, ignore esta mensagem.",
  },
  password: {
    subject: "Código para trocar a sua senha",
    intro: "Use este código para trocar a senha da sua conta no Sirius-call:",
    ignore: "Se não foi você, ignore este e-mail e considere trocar a sua senha.",
  },
};

/** SMS curto, só com caracteres simples (sem acento) para caber em 1 mensagem. */
export function codeSms(purpose: CodePurpose, code: string, ttlMinutes: number): string {
  const what = purpose === "reset" ? "redefinir a senha" : purpose === "password" ? "trocar a senha" : "confirmar o celular";
  return `Sirius-call: seu codigo para ${what} e ${code}. Vale ${ttlMinutes} min. Nao compartilhe com ninguem.`;
}

export interface RenderedMail {
  subject: string;
  text: string;
  html: string;
}

/** Monta o e-mail com o código. O código são só 6 dígitos: nada vindo de usuário entra no HTML. */
export function codeMail(purpose: CodePurpose, code: string, ttlMinutes: number): RenderedMail {
  const copy = COPY[purpose];
  const text = [
    copy.intro,
    "",
    `    ${code}`,
    "",
    `O código vale por ${ttlMinutes} minutos e só pode ser usado algumas vezes. Não compartilhe com ninguém.`,
    copy.ignore,
    "",
    "Sirius-call",
  ].join("\n");
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#111">` +
    `<p style="font-size:15px">${copy.intro}</p>` +
    `<p style="font-size:34px;letter-spacing:8px;font-weight:700;margin:20px 0">${code}</p>` +
    `<p style="font-size:13px;color:#444">O código vale por ${ttlMinutes} minutos e só pode ser usado algumas vezes. Não compartilhe com ninguém.</p>` +
    `<p style="font-size:13px;color:#444">${copy.ignore}</p>` +
    `<p style="font-size:13px;color:#888">Sirius-call</p></div>`;
  return { subject: `${copy.subject}: ${code}`, text, html };
}
