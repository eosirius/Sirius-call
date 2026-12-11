import { useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { useAuth } from "../../hooks/useAuth";
import { changeUsername, type AccountOverview } from "../../lib/api";
import Field, { FormError } from "../auth/Field";
import { Notice, PrimaryButton } from "./controls";

const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{4,24}$/;

interface UsernameSectionProps {
  overview: AccountOverview;
  /** Recarrega a conta depois da troca (o nome e o prazo mudam). */
  onChanged: () => void;
}

function formatWhen(ms: number): string {
  return new Date(ms).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Trocar o nome de usuário: 4 a 24 caracteres, só uma vez a cada 3 dias, com a senha para confirmar. */
export default function UsernameSection({ overview, onChanged }: UsernameSectionProps) {
  const { setDisplayName } = useAuth();
  const { loading, error, run } = useAsyncAction();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [info, setInfo] = useState<string | null>(null);

  const waitUntil = overview.nameChangeAvailableAt;
  const blocked = waitUntil !== null && waitUntil > Date.now();
  const trimmed = name.trim();
  const problem =
    trimmed.length === 0
      ? null
      : !USERNAME_PATTERN.test(trimmed)
        ? "De 4 a 24 caracteres: só letras, números, ponto, hífen ou sublinhado."
        : trimmed === overview.username
          ? "Esse já é o seu nome de usuário."
          : null;
  const ready = !blocked && trimmed.length > 0 && problem === null && password.length > 0;

  function submit() {
    void run(async () => {
      const result = await changeUsername(trimmed, password);
      setDisplayName(result.username);
      setName("");
      setPassword("");
      setInfo(`Nome trocado para ${result.username}. Você poderá trocar de novo em ${formatWhen(result.nameChangeAvailableAt)}.`);
      onChanged();
    }, "Não foi possível trocar o nome.");
  }

  return (
    <section aria-labelledby="username-title" className="space-y-3">
      <div>
        <h3 id="username-title" className="text-xs font-semibold uppercase text-gray-400">
          Nome de usuário
        </h3>
        <p className="mt-1 text-sm text-gray-300">
          O nome que você usa para entrar e que os amigos veem. Mínimo de 4 caracteres, e só dá para trocar <strong>uma vez a cada 3 dias</strong>.
        </p>
      </div>

      {info && !error && <Notice>{info}</Notice>}
      {blocked && (
        <p className="rounded-lg bg-surface-800 px-3 py-2 text-sm text-gray-300">
          Você trocou de nome há pouco. Dá para trocar de novo em <strong>{formatWhen(waitUntil)}</strong>.
        </p>
      )}

      <form
        className="space-y-3 rounded-xl bg-surface-800 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !loading) submit();
        }}
      >
        <Field
          id="username-new"
          label="Novo nome de usuário"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
          maxLength={24}
          disabled={blocked}
          placeholder={overview.username}
        />
        <Field
          id="username-password"
          label="Sua senha"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          maxLength={128}
          disabled={blocked}
        />
        {problem && <p className="text-sm text-gray-400">{problem}</p>}
        <FormError message={error} />
        <PrimaryButton type="submit" disabled={loading || !ready}>
          {loading ? "Aguarde..." : "Trocar nome"}
        </PrimaryButton>
      </form>
    </section>
  );
}
