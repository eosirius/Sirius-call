import { useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { changePassword, changePasswordWithCode, requestPasswordCode, type AccountOverview, type ContactChannel } from "../../lib/api";
import { checkNewPassword } from "../../lib/auth/passwordRules";
import Field, { FormError } from "../auth/Field";
import { codeInputProps, LinkButton, Notice, PrimaryButton, SecondaryButton } from "./controls";

interface PasswordSectionProps {
  overview: AccountOverview;
}

/** Trocar a senha: com a senha atual, ou (quem tem e-mail/celular confirmado) com um código enviado para lá. Sempre com a senha nova duas vezes. */
export default function PasswordSection({ overview }: PasswordSectionProps) {
  const { loading, error, run } = useAsyncAction();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [code, setCode] = useState("");
  // Preenchido quando o código já foi enviado: mostra o campo do código no lugar da senha atual.
  const [codeFrom, setCodeFrom] = useState<ContactChannel | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const problem = next.length > 0 || again.length > 0 ? checkNewPassword({ password: next, confirm: again, username: overview.username, current: codeFrom ? undefined : current }) : null;
  const ready = next.length > 0 && again.length > 0 && problem === null;
  const canEmail = overview.canResetByEmail;
  const canSms = overview.canResetBySms;

  function clear() {
    setCurrent("");
    setNext("");
    setAgain("");
    setCode("");
    setCodeFrom(null);
  }

  function submit() {
    void run(async () => {
      if (codeFrom) await changePasswordWithCode(code, next, again);
      else await changePassword(current, next, again);
      clear();
      setInfo("Senha alterada. Os outros aparelhos em que você estava logado foram desconectados.");
    }, "Não foi possível trocar a senha.");
  }

  function sendCode(channel: ContactChannel) {
    void run(async () => {
      const sent = await requestPasswordCode(channel);
      setCodeFrom(channel);
      setCode("");
      setInfo(`Enviamos um código de 6 dígitos para o seu ${channel === "email" ? "e-mail" : "celular"}. Ele vale ${sent.ttlMinutes} minutos.`);
    }, "Não foi possível enviar o código.");
  }

  return (
    <section aria-labelledby="password-title" className="space-y-3">
      <div>
        <h3 id="password-title" className="text-xs font-semibold uppercase text-gray-400">
          Senha
        </h3>
        <p className="mt-1 text-sm text-gray-300">Digite a nova senha duas vezes (de 8 a 128 caracteres, com pelo menos 1 número).</p>
      </div>

      {info && !error && <Notice>{info}</Notice>}

      <form
        className="space-y-3 rounded-xl bg-surface-800 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) submit();
        }}
      >
        {codeFrom ? (
          <Field id="password-code" label="Código recebido" {...codeInputProps(code, setCode)} autoFocus />
        ) : (
          <Field id="password-current" label="Senha atual" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" maxLength={128} />
        )}
        <Field id="password-new" label="Nova senha" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" maxLength={128} />
        <Field id="password-again" label="Confirmar nova senha" type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" maxLength={128} />

        {problem && <p className="text-sm text-gray-400">{problem}</p>}
        <FormError message={error} />

        <div className="flex flex-wrap items-center gap-3">
          <PrimaryButton type="submit" disabled={loading || !ready || (codeFrom ? code.length !== 6 : current.length === 0)}>
            {loading ? "Aguarde..." : "Trocar senha"}
          </PrimaryButton>
          {codeFrom && (
            <LinkButton
              onClick={() => {
                setCodeFrom(null);
                setCode("");
              }}
            >
              Usar a senha atual
            </LinkButton>
          )}
        </div>
      </form>

      {!codeFrom && (canEmail || canSms) && (
        <div className="rounded-xl bg-surface-800 p-3">
          <p className="text-sm text-gray-300">Não lembra a senha atual? Receba um código para trocar sem ela:</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {canEmail && (
              <SecondaryButton disabled={loading} onClick={() => sendCode("email")}>
                Enviar código por e-mail
              </SecondaryButton>
            )}
            {canSms && (
              <SecondaryButton disabled={loading} onClick={() => sendCode("phone")}>
                Enviar código por SMS
              </SecondaryButton>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
