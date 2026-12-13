/** Chave de ligar/desligar (role="switch"). Só a bolinha se move (transform), sem peso na tela. */
export default function Toggle({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-10 shrink-0 rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50 ${checked ? "bg-accent" : "bg-surface-600"}`}
    >
      <span
        aria-hidden="true"
        className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full shadow transition-transform ${checked ? "translate-x-4 bg-surface-900" : "translate-x-0 bg-gray-300"}`}
      />
    </button>
  );
}
