import { useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import {
  cancelContactLink,
  confirmContactLink,
  removeContact,
  startContactLink,
  type AccountOverview,
  type ContactChannel,
} from "../../lib/api";
import Field, { FormError } from "../auth/Field";
import { codeInputProps, LinkButton, Notice, PrimaryButton, SecondaryButton, TestModeNote } from "./controls";

const COPY: Record<ContactChannel, { title: string; what: string; field: string; placeholder: string; type: "email" | "tel"; auto: string; hint: string }> = {
  email: {
    title: "E-mail de recuperação",
    what: "e-mail",
    field: "E-mail",
    placeholder: "voce@exemplo.com",
    type: "email",
    auto: "email",
    hint: "Opcional. Serve para receber um código se você esquecer a senha.",
  },
  phone: {
    title: "Celular de recuperação (SMS)",
    what: "celular",
    field: "Celular com DDD",
    placeholder: "(11) 98888-7777",
    type: "tel",
    auto: "tel",
    hint: "Opcional. Serve para receber um código por SMS se você esquecer a senha.",
  },
};

interface ContactSectionProps {
  channel: ContactChannel;
  overview: AccountOverview;
  /** Consulta a conta de novo depois de uma mudança. */
  onChanged: () => Promise<void>;
}

type Mode = "idle" | "form" | "remove";

/** Vincular, confirmar por código, trocar ou remover o e-mail (ou o celular) de recuperação. Nada disso é obrigatório. */
export default function ContactSection({ channel, overview, onChanged }: ContactSectionProps) {
  const copy = COPY[channel];
  const current = channel === "email" ? overview.email : overview.phone;
  const verified = channel === "email" ? overview.emailVerified : overview.phoneVerified;
  const pending = channel === "email" ? overview.pendingEmail : overview.pendingPhone;
  const testMode = (channel === "email" ? overview.delivery.email : overview.delivery.sms) === "log";

  const { loading, error, run } = useAsyncAction();
  const [mode, setMode] = useState<Mode>("idle");
  const [value, setValue] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [info, setInfo] = useState<string | null>(null);

  const id = `contact-${channel}`;
  const showConfirm = pending !== null && mode !== "form";
  const showView = !showConfirm && verified && current !== null && mode === "idle";
  const showRemove = !showConfirm && mode === "remove";
  const showForm = !showConfirm && !showView && !showRemove;

  function sendCode() {
    void run(async () => {
      const sent = await startContactLink(channel, value, password);
      setPassword("");
      setCode("");
      setMode("idle");
      setInfo(`Enviamos um código de 6 dígitos para ${sent.value}. Ele vale ${sent.ttlMinutes} minutos.`);
      await onChanged();
    }, "Não foi possível enviar o código.");
  }

  function confirm() {
    void run(async () => {
      const done = await confirmContactLink(channel, code);
      setCode("");
      setInfo(`${copy.what === "e-mail" ? "E-mail" : "Celular"} confirmado: ${done.value}.`);
      await onChanged();
    }, "Não foi possível confirmar o código.");
  }

  function giveUp() {
    void run(async () => {
      await cancelContactLink(channel);
      setCode("");
      setMode("idle");
      setInfo(null);
      await onChanged();
    }, "Não foi possível cancelar.");
  }

  function remove() {
    void run(async () => {
      await removeContact(channel, password);
      setPassword("");
      setMode("idle");
      setInfo(`${copy.what === "e-mail" ? "E-mail" : "Celular"} removido. Você continua entrando com usuário e senha.`);
      await onChanged();
    }, "Não foi possível remover.");
  }

  function startEditing() {
    setValue(pending ?? "");
    setPassword("");
    setInfo(null);
    setMode("form");
  }

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-3">
      <div>
        <h3 id={`${id}-title`} className="text-xs font-semibold uppercase text-gray-400">
          {copy.title}
        </h3>
        <p className="mt-1 text-sm text-gray-300">{copy.hint}</p>
      </div>

      {testMode && <TestModeNote channel={channel} />}
      {info && !error && <Notice>{info}</Notice>}

      {showView && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface-800 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{current}</p>
            <p className="text-xs text-speaking">Confirmado</p>
          </div>
          <SecondaryButton onClick={startEditing}>Alterar</SecondaryButton>
          <SecondaryButton
            onClick={() => {
              setPassword("");
              setInfo(null);
              setMode("remove");
            }}
          >
            Remover
          </SecondaryButton>
        </div>
      )}

      {showConfirm && (
        <form
          className="space-y-3 rounded-xl bg-surface-800 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            confirm();
          }}
        >
          <p className="text-sm">
            Digite o código que enviamos para <strong className="break-all">{pending}</strong>.
          </p>
          <Field id={`${id}-code`} label="Código de 6 dígitos" {...codeInputProps(code, setCode)} autoFocus />
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="submit" disabled={loading || code.length !== 6}>
              {loading ? "Aguarde..." : "Confirmar"}
            </PrimaryButton>
            <LinkButton onClick={startEditing}>Não chegou? Reenviar ou trocar</LinkButton>
            <LinkButton onClick={giveUp}>Cancelar</LinkButton>
          </div>
        </form>
      )}

      {showRemove && (
        <form
          className="space-y-3 rounded-xl bg-surface-800 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            remove();
          }}
        >
          <p className="text-sm text-gray-300">
            Sem {copy.what} você continua entrando normalmente, mas não consegue recuperar a senha por {channel === "email" ? "e-mail" : "SMS"}. Digite a sua senha para remover {current}.
          </p>
          <Field id={`${id}-remove-password`} label="Sua senha" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={128} />
          <div className="flex gap-3">
            <PrimaryButton type="submit" disabled={loading || password.length === 0}>
              {loading ? "Aguarde..." : "Remover"}
            </PrimaryButton>
            <SecondaryButton onClick={() => setMode("idle")}>Voltar</SecondaryButton>
          </div>
        </form>
      )}

      {showForm && (
        <form
          className="space-y-3 rounded-xl bg-surface-800 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            sendCode();
          }}
        >
          <Field
            id={`${id}-value`}
            label={current ? `Novo ${copy.what}` : copy.field}
            type={copy.type}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={copy.placeholder}
            autoComplete={copy.auto}
            maxLength={254}
          />
          <Field
            id={`${id}-password`}
            label="Sua senha (para confirmar que é você)"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            maxLength={128}
          />
          <div className="flex flex-wrap gap-3">
            <PrimaryButton type="submit" disabled={loading || value.trim().length === 0 || password.length === 0}>
              {loading ? "Aguarde..." : "Enviar código"}
            </PrimaryButton>
            {(current !== null || pending !== null) && <SecondaryButton onClick={() => setMode("idle")}>Voltar</SecondaryButton>}
          </div>
        </form>
      )}

      <FormError message={error} />
    </section>
  );
}
