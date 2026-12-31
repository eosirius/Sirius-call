import { useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { exportAccountData } from "../../lib/api";
import Field, { FormError } from "../auth/Field";
import { Notice, PrimaryButton } from "./controls";

/** Entrega o JSON como um arquivo para baixar (sem passar por nenhum outro servidor). */
function saveJson(data: Record<string, unknown>): void {
  const day = new Date().toISOString().slice(0, 10);
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `sirius-call-meus-dados-${day}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Baixar meus dados: uma cópia da conta em JSON. Pede a senha de novo (quem pegar a sessão sozinho não leva seus dados). */
export default function ExportSection() {
  const { loading, error, run } = useAsyncAction();
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);

  function submit() {
    setDone(false);
    void run(async () => {
      saveJson(await exportAccountData(password));
      setPassword("");
      setDone(true);
    }, "Não foi possível baixar os dados.");
  }

  return (
    <section aria-labelledby="export-title" className="space-y-3">
      <div>
        <h3 id="export-title" className="text-xs font-semibold uppercase text-gray-400">
          Baixar meus dados
        </h3>
        <p className="mt-1 text-sm text-gray-300">
          Um arquivo com o que o Sirius-call guarda da sua conta: perfil, amigos, constelações, conquistas, sessões e preferências. Ele <strong>não</strong> traz sua senha, chaves de segurança nem as mensagens que você escreveu (elas ficam nos canais).
        </p>
      </div>
      {done && !error && <Notice>Pronto: o arquivo foi baixado. Guarde-o em um lugar seguro, ele tem seus contatos.</Notice>}
      <form
        className="space-y-3 rounded-xl bg-surface-800 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (password.length > 0 && !loading) submit();
        }}
      >
        <Field id="export-password" label="Sua senha" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={128} />
        <FormError message={error} />
        <PrimaryButton type="submit" disabled={loading || password.length === 0}>
          {loading ? "Aguarde..." : "Baixar meus dados"}
        </PrimaryButton>
      </form>
    </section>
  );
}
