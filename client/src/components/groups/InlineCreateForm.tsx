import { useState, type FormEvent } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";

interface InlineCreateFormProps {
  label: string;
  placeholder: string;
  buttonLabel: string;
  /** Põe o cursor no campo ao aparecer (para formulários que abrem sob demanda). */
  autoFocus?: boolean;
  /** Cria o item. Se lançar erro, a mensagem aparece abaixo do campo. */
  onCreate: (name: string) => Promise<void>;
}

/** Campo pequeno com botão para criar algo com um nome (grupo ou canal). */
export default function InlineCreateForm({ label, placeholder, buttonLabel, autoFocus = false, onCreate }: InlineCreateFormProps) {
  const [name, setName] = useState("");
  const { loading, error, run } = useAsyncAction();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || loading) return;
    void run(async () => {
      await onCreate(trimmed);
      setName("");
    }, "Não foi possível criar.");
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-1">
      <div className="flex gap-2">
        <input
          type="text"
          aria-label={label}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={32}
          autoFocus={autoFocus}
          placeholder={placeholder}
          className="min-w-0 flex-1 rounded bg-surface-900 px-2 py-1 text-sm text-white placeholder-gray-500 outline-none focus:ring-2 focus:ring-accent"
        />
        <button
          type="submit"
          disabled={loading || name.trim().length === 0}
          className="shrink-0 rounded bg-accent px-3 py-1 text-sm font-semibold text-surface-900 transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {buttonLabel}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}
    </form>
  );
}
