import { ORION, type OrionId } from "../../lib/avatars/orion";
import Avatar from "../Avatar";

interface AvatarPickerProps {
  /** O boneco escolhido agora (null = nenhum deles). */
  selected: OrionId | null;
  onSelect: (id: OrionId) => void;
  disabled?: boolean;
  /** "md": com os nomes das estrelas (Configurações). "sm": só os círculos (telas de entrada). */
  size?: "md" | "sm";
}

/** Os bonecos (sete estrelas de Órion e a Estrela escura) para escolher. */
export default function AvatarPicker({ selected, onSelect, disabled = false, size = "md" }: AvatarPickerProps) {
  const small = size === "sm";

  return (
    <div role="radiogroup" aria-label="Bonecos" className={`flex flex-wrap ${small ? "gap-2" : "gap-3"}`}>
      {ORION.map((star) => {
        const active = star.id === selected;
        return (
          <button
            key={star.id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`${star.name}: ${star.blurb}`}
            title={`${star.name}: ${star.blurb}`}
            disabled={disabled}
            onClick={() => onSelect(star.id)}
            className={`flex flex-col items-center gap-1 rounded-xl p-1 outline-none transition focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-wait disabled:opacity-60 ${
              active ? "bg-surface-600" : "hover:bg-surface-600/60"
            }`}
          >
            <span
              className="rounded-full p-0.5 transition"
              style={{ boxShadow: active ? `0 0 0 2px ${star.color}, 0 0 14px ${star.color}80` : "none" }}
            >
              <Avatar avatar={`p:${star.id}`} name={star.name} className={small ? "h-10 w-10" : "h-14 w-14"} />
            </span>
            {!small && <span className="text-xs text-gray-300">{star.name}</span>}
          </button>
        );
      })}
    </div>
  );
}
