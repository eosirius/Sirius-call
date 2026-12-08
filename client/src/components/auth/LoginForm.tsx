import { useState, type FormEvent } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { useAuth } from "../../hooks/useAuth";
import Field, { FormError, SubmitButton } from "./Field";

/** Entrar em uma conta que já existe. Não precisa do código de cadastro. */
export default function LoginForm() {
  const { login } = useAuth();
  const { loading, error, run } = useAsyncAction();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void run(() => login(username.trim(), password), "Não foi possível entrar.");
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Field
        id="login-username"
        label="Usuário"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        autoComplete="username"
        autoFocus
        maxLength={24}
      />
      <Field
        id="login-password"
        label="Senha"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="current-password"
        maxLength={128}
      />
      <FormError message={error} />
      <SubmitButton disabled={username.trim().length === 0 || password.length === 0} loading={loading}>
        Entrar
      </SubmitButton>
    </form>
  );
}
