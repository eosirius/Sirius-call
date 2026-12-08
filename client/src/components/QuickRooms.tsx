import { useState, type FormEvent } from "react";
import { useActiveRooms } from "../hooks/useActiveRooms";
import Field, { SubmitButton } from "./auth/Field";

interface QuickRoomsProps {
  disabled?: boolean;
  onJoin: (room: string) => void;
}

/** Salas rápidas: abertas a qualquer pessoa logada, sem grupo. Boa para uma conversa avulsa. */
export default function QuickRooms({ disabled = false, onJoin }: QuickRoomsProps) {
  const [room, setRoom] = useState("geral");
  const activeRooms = useActiveRooms();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (room.trim()) onJoin(room.trim());
  }

  return (
    <section aria-label="Salas rápidas" className="space-y-3">
      <p className="text-sm text-gray-300">
        Uma sala avulsa, fora dos grupos. Qualquer pessoa com login que souber o nome entra.
      </p>

      <form onSubmit={handleSubmit} className="space-y-3">
        <Field
          id="room"
          label="Nome da sala"
          value={room}
          onChange={(e) => setRoom(e.target.value)}
          maxLength={32}
          placeholder="geral"
        />
        <SubmitButton disabled={disabled || room.trim().length === 0} loading={false}>
          Entrar na sala
        </SubmitButton>
      </form>

      {activeRooms.length > 0 && (
        <ul className="space-y-1">
          {activeRooms.map((r) => (
            <li key={r.name}>
              <button
                type="button"
                onClick={() => setRoom(r.name)}
                className="flex w-full items-center justify-between rounded bg-surface-700 px-3 py-2 text-left text-sm transition hover:bg-surface-600"
              >
                <span className="font-medium"># {r.name}</span>
                <span className="text-gray-400">
                  {r.numParticipants} {r.numParticipants === 1 ? "pessoa" : "pessoas"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
