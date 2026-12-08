import { useState, type FormEvent } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { normalizeInviteInput } from "../../lib/invites/code";

interface JoinInviteFormProps {
  /** Entra no grupo com o código já limpo. Se lançar erro, a mensagem aparece abaixo do campo. */
  onJoin: (code: string) => Promise<void>;
}

/** Campo para colar um código ou o link inteiro de um convite. */
export default function JoinInviteForm({ onJoin }: JoinInviteFormProps) {
  const [value, setValue] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const { loading, error, run } = useAsyncAction();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (loading) return;
    const code = normalizeInviteInput(value);
    if (!code) {
      setLocalError("Código inválido. Cole o link do convite ou o código de 8 letras e números.");
      return;
    }
    setLocalError(null);
    void run(() => onJoin(code), "Não foi possível entrar com este convite.");
  }

  const message = localError ?? error;

  return (
    <form onSubmit={handleSubmit} className="space-y-1">
      <div className="flex gap-2">
        <input
          type="text"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setLocalError(null);
          }}
          maxLength={300}
          autoComplete="off"
          spellCheck={false}
          aria-label="Código ou link do convite"
          placeholder="K7QM-3XPD ou link"
          className="min-w-0 flex-1 rounded bg-surface-900 px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
        <button
          type="submit"
          disabled={loading || value.trim() === ""}
          className="rounded bg-accent px-3 py-2 text-sm font-semibold text-surface-900 transition hover:bg-accent-hover disabled:opacity-50"
        >
          {loading ? "Entrando..." : "Entrar"}
        </button>
      </div>
      {message && (
        <p role="alert" className="text-sm text-red-400">
          {message}
        </p>
      )}
    </form>
  );
}
