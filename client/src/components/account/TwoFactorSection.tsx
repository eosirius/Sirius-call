import { useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import {
  disableTwoFactor,
  enableTwoFactor,
  regenerateBackupCodes,
  setupTwoFactor,
  type AccountOverview,
  type TwoFactorSetup,
} from "../../lib/api";
import { copyText } from "../../lib/clipboard";
import Field, { FormError } from "../auth/Field";
import { codeInputProps, LinkButton, Notice, PrimaryButton, SecondaryButton } from "./controls";

type Mode =
  | { kind: "idle" }
  /** Pede a senha para começar a ligar. */
  | { kind: "password" }
  /** Mostra o segredo e pede o primeiro código. */
  | { kind: "secret"; setup: TwoFactorSetup }
  /** Mostra os códigos de backup (só esta vez). */
  | { kind: "codes"; codes: string[]; fresh: boolean }
  /** Desligar ou gerar novos códigos: senha + um código. */
  | { kind: "disable" }
  | { kind: "regen" };

/** Verificação em duas etapas: o app autenticador (Google Authenticator, Authy...) gera um código de 6 dígitos que vale junto com a senha. */
export default function TwoFactorSection({ overview, onChanged }: { overview: AccountOverview; onChanged: () => void }) {
  const { loading, error, run } = useAsyncAction();
  const [mode, setMode] = useState<Mode>({ kind: "idle" });
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const on = overview.twoFactor.enabled;

  function reset(next: Mode = { kind: "idle" }) {
    setPassword("");
    setCode("");
    setCopied(false);
    setMode(next);
  }

  return (
    <section aria-labelledby="twofactor-title" className="space-y-3">
      <div>
        <h3 id="twofactor-title" className="text-xs font-semibold uppercase text-gray-400">
          Verificação em duas etapas
        </h3>
        <p className="mt-1 text-sm text-gray-300">
          Além da senha, o login pede um código de 6 dígitos que muda a cada 30 segundos, gerado por um app no seu celular (Google Authenticator, Authy, Microsoft Authenticator, 1Password...). Mesmo que alguém descubra a sua senha, não entra.
        </p>
      </div>

      {mode.kind === "idle" && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface-800 p-3">
          <span className="min-w-0 flex-1 text-sm">
            {on ? (
              <>
                <strong className="text-speaking">Ligada.</strong>{" "}
                <span className="text-gray-300">
                  {overview.twoFactor.backupLeft} {overview.twoFactor.backupLeft === 1 ? "código de backup restante" : "códigos de backup restantes"}.
                </span>
              </>
            ) : (
              <span className="text-gray-300">Desligada.</span>
            )}
          </span>
          {on ? (
            <>
              <SecondaryButton onClick={() => reset({ kind: "regen" })}>Novos códigos de backup</SecondaryButton>
              <SecondaryButton onClick={() => reset({ kind: "disable" })}>Desligar</SecondaryButton>
            </>
          ) : (
            <PrimaryButton onClick={() => reset({ kind: "password" })}>Ligar</PrimaryButton>
          )}
        </div>
      )}

      {mode.kind === "password" && (
        <form
          className="space-y-3 rounded-xl bg-surface-800 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const setup = await setupTwoFactor(password);
              reset({ kind: "secret", setup });
            }, "Não foi possível começar.");
          }}
        >
          <Field id="tf-password" label="Sua senha" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={128} autoFocus />
          <FormError message={error} />
          <div className="flex items-center gap-3">
            <PrimaryButton type="submit" disabled={loading || password.length === 0}>
              {loading ? "Aguarde..." : "Continuar"}
            </PrimaryButton>
            <LinkButton onClick={() => reset()}>Cancelar</LinkButton>
          </div>
        </form>
      )}

      {mode.kind === "secret" && (
        <form
          className="space-y-3 rounded-xl bg-surface-800 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const codes = await enableTwoFactor(code);
              onChanged();
              reset({ kind: "codes", codes, fresh: true });
            }, "Não foi possível ligar.");
          }}
        >
          <ol className="list-decimal space-y-2 pl-5 text-sm text-gray-300">
            <li>No app autenticador, escolha adicionar uma conta e digite esta chave (ou toque no botão para abrir direto no app, no celular):</li>
          </ol>
          <p className="select-all break-all rounded-lg bg-surface-900 px-3 py-2 text-center font-mono text-sm tracking-wider text-ink">{mode.setup.secretGrouped}</p>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <a href={mode.setup.otpauth} className="rounded text-accent underline outline-none hover:text-accent-hover focus-visible:ring-2 focus-visible:ring-accent">
              Abrir no app autenticador
            </a>
            <LinkButton
              onClick={() =>
                void copyText(mode.setup.secret).then((ok) => {
                  setCopied(ok);
                })
              }
            >
              {copied ? "Chave copiada" : "Copiar a chave"}
            </LinkButton>
          </div>
          <p className="text-sm text-gray-300">Depois digite o código de 6 dígitos que o app mostrar:</p>
          <Field id="tf-code" label="Código do app" {...codeInputProps(code, setCode)} autoFocus />
          <FormError message={error} />
          <div className="flex items-center gap-3">
            <PrimaryButton type="submit" disabled={loading || code.length !== 6}>
              {loading ? "Aguarde..." : "Ligar a verificação"}
            </PrimaryButton>
            <LinkButton onClick={() => reset()}>Cancelar</LinkButton>
          </div>
        </form>
      )}

      {mode.kind === "codes" && (
        <div className="space-y-3 rounded-xl bg-surface-800 p-3">
          {mode.fresh && <Notice>Verificação em duas etapas ligada.</Notice>}
          <p className="text-sm text-gray-300">
            Guarde estes códigos de backup num lugar seguro. Cada um vale <strong>uma vez</strong> e serve se você perder o celular. Eles não aparecem de novo.
          </p>
          <ul className="grid grid-cols-2 gap-2 rounded-lg bg-surface-900 p-3 font-mono text-sm tracking-wider">
            {mode.codes.map((c) => (
              <li key={c} className="select-all text-center">
                {c}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <SecondaryButton onClick={() => void copyText(mode.codes.join("\n")).then(setCopied)}>{copied ? "Copiados" : "Copiar os códigos"}</SecondaryButton>
            <PrimaryButton onClick={() => reset()}>Guardei, concluir</PrimaryButton>
          </div>
        </div>
      )}

      {(mode.kind === "disable" || mode.kind === "regen") && (
        <form
          className="space-y-3 rounded-xl bg-surface-800 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            const regen = mode.kind === "regen";
            void run(async () => {
              if (regen) {
                const codes = await regenerateBackupCodes(password, code);
                onChanged();
                reset({ kind: "codes", codes, fresh: false });
              } else {
                await disableTwoFactor(password, code);
                onChanged();
                reset();
              }
            }, regen ? "Não foi possível gerar os códigos." : "Não foi possível desligar.");
          }}
        >
          <p className="text-sm text-gray-300">
            {mode.kind === "disable" ? "Para desligar, confirme a senha e um código do app (ou um código de backup)." : "Os códigos antigos deixam de valer. Confirme a senha e um código do app (ou um código de backup)."}
          </p>
          <Field id="tf-password" label="Sua senha" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={128} autoFocus />
          <Field id="tf-code" label="Código" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" maxLength={14} placeholder="000000" />
          <FormError message={error} />
          <div className="flex items-center gap-3">
            <PrimaryButton type="submit" disabled={loading || password.length === 0 || code.trim().length < 6}>
              {loading ? "Aguarde..." : mode.kind === "disable" ? "Desligar" : "Gerar novos códigos"}
            </PrimaryButton>
            <LinkButton onClick={() => reset()}>Cancelar</LinkButton>
          </div>
        </form>
      )}
    </section>
  );
}
