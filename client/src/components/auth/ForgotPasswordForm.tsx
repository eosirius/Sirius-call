import { useState, type FormEvent } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { forgotPassword, resetForgottenPassword, type ContactChannel } from "../../lib/api";
import { checkNewPassword } from "../../lib/auth/passwordRules";
import { codeInputProps, LinkButton, Notice, TestModeNote } from "../account/controls";
import Field, { FormError, SubmitButton } from "./Field";

interface ForgotPasswordFormProps {
  /** Como o servidor entrega e-mail e SMS ("log" = modo de teste). */
  emailDelivery?: "resend" | "smtp" | "log";
  smsDelivery?: "twilio" | "log";
  /** Volta para o login; `done` = a senha foi trocada. */
  onBack: (done: boolean) => void;
}

type Step = "ask" | "code" | "no-contact";

const CHANNELS: { id: ContactChannel; label: string }[] = [
  { id: "email", label: "E-mail" },
  { id: "phone", label: "Celular (SMS)" },
];

/** "Esqueci minha senha": 1) usuário, e-mail ou celular + por onde receber; 2) código e senha nova duas vezes. */
export default function ForgotPasswordForm({ emailDelivery, smsDelivery, onBack }: ForgotPasswordFormProps) {
  const { loading, error, run } = useAsyncAction();
  const [step, setStep] = useState<Step>("ask");
  const [identifier, setIdentifier] = useState("");
  const [channel, setChannel] = useState<ContactChannel>("email");
  const [code, setCode] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [ttl, setTtl] = useState(15);

  const testMode = (channel === "email" ? emailDelivery : smsDelivery) === "log";
  const who = identifier.trim();
  // O nome de usuário só é conhecido se a pessoa digitou o usuário; com e-mail/celular o servidor confere a regra.
  const problem = next.length > 0 || again.length > 0 ? checkNewPassword({ password: next, confirm: again, username: who }) : null;

  function ask(e?: FormEvent) {
    e?.preventDefault();
    void run(async () => {
      const result = await forgotPassword(who, channel);
      setTtl(result.ttlMinutes);
      setCode("");
      setStep(result.status === "no-contact" ? "no-contact" : "code");
    }, "Não foi possível enviar o código.");
  }

  function reset(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      await resetForgottenPassword(who, code, next, again);
      onBack(true);
    }, "Não foi possível trocar a senha.");
  }

  if (step === "no-contact") {
    const other = channel === "email" ? "celular" : "e-mail";
    return (
      <div className="space-y-4">
        <p role="status" className="rounded-lg bg-surface-900/80 px-3 py-3 text-sm text-gray-200">
          Essa conta não tem {channel === "email" ? "um e-mail" : "um celular"} confirmado, então não dá para receber o código por aqui.
          Se você cadastrou o {other}, tente por ele. Se não cadastrou nenhum, peça ajuda para quem criou o servidor.
        </p>
        <div className="flex flex-wrap gap-3">
          <LinkButton onClick={() => setStep("ask")}>Tentar por outro caminho</LinkButton>
          <LinkButton onClick={() => onBack(false)}>Voltar para entrar</LinkButton>
        </div>
      </div>
    );
  }

  if (step === "code") {
    return (
      <form onSubmit={reset} className="space-y-4">
        <Notice>
          Se existe uma conta com esses dados e {channel === "email" ? "e-mail" : "celular"} confirmado, o código de 6 dígitos já foi enviado. Ele vale {ttl} minutos.
        </Notice>
        {testMode && <TestModeNote channel={channel} />}
        <Field id="forgot-code" label="Código recebido" {...codeInputProps(code, setCode)} autoFocus />
        <Field id="forgot-new" label="Nova senha" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" maxLength={128} />
        <Field id="forgot-again" label="Confirmar nova senha" type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" maxLength={128} />
        {problem && <p className="text-sm text-gray-400">{problem}</p>}
        <FormError message={error} />
        <SubmitButton disabled={code.length !== 6 || next.length === 0 || again.length === 0 || problem !== null} loading={loading}>
          Trocar senha
        </SubmitButton>
        <div className="flex flex-wrap gap-3">
          <LinkButton onClick={() => ask()}>Reenviar código</LinkButton>
          <LinkButton onClick={() => setStep("ask")}>Mudar os dados</LinkButton>
          <LinkButton onClick={() => onBack(false)}>Voltar para entrar</LinkButton>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={ask} className="space-y-4">
      <p className="text-sm text-gray-300">Digite o seu usuário, e-mail ou celular e escolha onde quer receber o código.</p>
      <Field
        id="forgot-identifier"
        label="Usuário, e-mail ou celular"
        value={identifier}
        onChange={(e) => setIdentifier(e.target.value)}
        autoComplete="username"
        autoFocus
        maxLength={254}
      />
      <div role="radiogroup" aria-label="Onde receber o código" className="grid grid-cols-2 gap-1 rounded bg-surface-900 p-1">
        {CHANNELS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={channel === id}
            onClick={() => setChannel(id)}
            className={`rounded px-2 py-1.5 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
              channel === id ? "bg-surface-600 text-white" : "text-gray-400 hover:text-white"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <FormError message={error} />
      <SubmitButton disabled={who.length === 0} loading={loading}>
        Enviar código
      </SubmitButton>
      <LinkButton onClick={() => onBack(false)}>Voltar para entrar</LinkButton>
    </form>
  );
}
