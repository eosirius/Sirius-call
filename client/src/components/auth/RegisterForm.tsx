import { useState, type FormEvent } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { useAuth } from "../../hooks/useAuth";
import type { OrionId } from "../../lib/avatars/orion";
import CodeField from "./CodeField";
import Field, { FormError, SubmitButton } from "./Field";
import OrionChoice from "./OrionChoice";

interface RegisterFormProps {
  requiresCode: boolean;
  code: string;
  onCodeChange: (code: string) => void;
  /** Convite válido vindo do link: dispensa o código de acesso. */
  inviteCode?: string;
}

const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{3,24}$/;

/** Criar uma conta nova. O servidor confere tudo de novo; aqui só damos retorno rápido. */
export default function RegisterForm({ requiresCode, code, onCodeChange, inviteCode }: RegisterFormProps) {
  const { register } = useAuth();
  const { loading, error, run } = useAsyncAction();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [star, setStar] = useState<OrionId | null>(null);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = username.trim();
    if (!USERNAME_PATTERN.test(name)) {
      setLocalError("Usuário: de 3 a 24 caracteres, só letras, números, ponto, hífen ou sublinhado.");
      return;
    }
    if (password.length < 8) {
      setLocalError("A senha precisa ter pelo menos 8 caracteres.");
      return;
    }
    if (password !== confirm) {
      setLocalError("As senhas não são iguais.");
      return;
    }
    setLocalError(null);
    void run(() => register(name, password, code, inviteCode, star ?? undefined), "Não foi possível criar a conta.");
  }

  const ready =
    username.trim().length > 0 && password.length > 0 && confirm.length > 0 && (!requiresCode || code.trim().length > 0);

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Field
        id="register-username"
        label="Usuário"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        autoComplete="username"
        autoFocus
        maxLength={24}
        placeholder="Seu nome na plataforma"
      />
      <Field
        id="register-password"
        label="Senha"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="new-password"
        maxLength={128}
        placeholder="Pelo menos 8 caracteres"
      />
      <Field
        id="register-confirm"
        label="Repita a senha"
        type="password"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        autoComplete="new-password"
        maxLength={128}
      />
      <OrionChoice value={star} onChange={setStar} />
      <CodeField required={requiresCode} value={code} onChange={onCodeChange} />
      <FormError message={localError ?? error} />
      <SubmitButton disabled={!ready} loading={loading}>
        Criar conta
      </SubmitButton>
    </form>
  );
}
