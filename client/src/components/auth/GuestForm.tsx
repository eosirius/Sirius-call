import { useState, type FormEvent } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { useAuth } from "../../hooks/useAuth";
import type { OrionId } from "../../lib/avatars/orion";
import CodeField from "./CodeField";
import Field, { FormError, SubmitButton } from "./Field";
import OrionChoice from "./OrionChoice";

interface GuestFormProps {
  requiresCode: boolean;
  code: string;
  onCodeChange: (code: string) => void;
  /** Convite válido vindo do link: dispensa o código de acesso. */
  inviteCode?: string;
}

/** Entrar sem conta, só com um nome temporário. Convidados têm acesso limitado. */
export default function GuestForm({ requiresCode, code, onCodeChange, inviteCode }: GuestFormProps) {
  const { enterAsGuest } = useAuth();
  const { loading, error, run } = useAsyncAction();
  const [name, setName] = useState("");
  const [star, setStar] = useState<OrionId | null>(null);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void run(() => enterAsGuest(name.trim(), code, inviteCode, star ?? undefined), "Não foi possível entrar como convidado.");
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm text-gray-400">
        Como convidado você participa das chamadas, mas não cria grupos nem convites. O acesso dura algumas horas e
        o nome vale só para esta visita.
      </p>
      <Field
        id="guest-name"
        label="Seu nome"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="nickname"
        autoFocus
        maxLength={24}
        placeholder="Como os amigos te chamam?"
      />
      <OrionChoice value={star} onChange={setStar} />
      <CodeField required={requiresCode} value={code} onChange={onCodeChange} />
      <FormError message={error} />
      <SubmitButton disabled={name.trim().length === 0 || (requiresCode && code.trim().length === 0)} loading={loading}>
        Entrar como convidado
      </SubmitButton>
    </form>
  );
}
