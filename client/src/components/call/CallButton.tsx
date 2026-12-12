import { useState } from "react";
import { useDirectCall } from "../../hooks/useDirectCall";
import { PhoneIcon } from "../icons";

interface CallButtonProps {
  friendId: string;
  friendName: string;
  /** Amigo offline: o servidor também recusa, mas já evita o clique à toa. */
  offline?: boolean;
  /** Avisa o erro de quem ligou (ex.: "Essa pessoa está offline agora."). */
  onError: (message: string) => void;
  className?: string;
}

/** "Ligar": toca para o amigo e abre uma chamada privada só entre os dois (some quando a ligação acaba). */
export default function CallButton({ friendId, friendName, offline = false, onError, className = "" }: CallButtonProps) {
  const { call, start } = useDirectCall();
  const [starting, setStarting] = useState(false);
  const disabled = offline || starting || call !== null;
  const title = offline ? `${friendName} está offline` : call ? "Você já está numa ligação" : `Ligar para ${friendName}`;

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={`Ligar para ${friendName}`}
      title={title}
      onClick={() => {
        setStarting(true);
        start(friendId)
          .catch((err: unknown) => onError(err instanceof Error ? err.message : "Não foi possível ligar."))
          .finally(() => setStarting(false));
      }}
      className={`${className} disabled:cursor-not-allowed disabled:opacity-40`}
    >
      <PhoneIcon className="h-4 w-4" />
    </button>
  );
}
