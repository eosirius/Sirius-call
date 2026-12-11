import { useState } from "react";
import { ORION, orionInfo, type AvatarGender, type OrionId } from "../../lib/avatars/orion";
import Avatar from "../Avatar";

interface AvatarPickerProps {
  /** O boneco escolhido agora (null = nenhum deles). */
  selected: OrionId | null;
  onSelect: (id: OrionId) => void;
  disabled?: boolean;
  /** "md": com os nomes (Configurações). "sm": só os círculos (telas de entrada). */
  size?: "md" | "sm";
}

type Tab = AvatarGender;

const TABS: { id: Tab; label: string }[] = [
  { id: "feminino", label: "Feminino" },
  { id: "masculino", label: "Masculino" },
];

/** A aba onde o boneco escolhido aparece (sem escolha: Feminino). */
function tabOf(id: OrionId | null): Tab {
  return id ? orionInfo(id).gender : "feminino";
}

/** Os bonecos para escolher, em duas abas: Feminino e Masculino. */
export default function AvatarPicker({ selected, onSelect, disabled = false, size = "md" }: AvatarPickerProps) {
  const small = size === "sm";
  const [tab, setTab] = useState<Tab>(() => tabOf(selected));
  const visible = ORION.filter((o) => o.gender === tab);

  return (
    <div>
      <div role="tablist" aria-label="Tipo de boneco" className="mb-2 flex gap-1 text-sm">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3 py-1 outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
              tab === t.id ? "bg-surface-600 font-semibold text-white" : "text-gray-400 hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="radiogroup" aria-label={`Bonecos: ${tab}`} className={`flex flex-wrap ${small ? "gap-2" : "gap-3"}`}>
        {visible.map((star) => {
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
    </div>
  );
}
