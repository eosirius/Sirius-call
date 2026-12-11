import { isOrionId, type OrionId } from "../../lib/avatars/orion";
import AvatarPicker from "../profile/AvatarPicker";

interface OrionChoiceProps {
  value: OrionId | null;
  onChange: (value: OrionId | null) => void;
}

/** Escolha opcional do boneco de Órion já na entrada. Clicar de novo no escolhido tira a escolha. */
export default function OrionChoice({ value, onChange }: OrionChoiceProps) {
  return (
    <div>
      <p className="mb-1 text-xs font-semibold uppercase text-gray-300">Seu boneco (opcional)</p>
      <AvatarPicker size="sm" selected={value} onSelect={(id) => {
          if (isOrionId(id)) onChange(id === value ? null : id);
        }} />
      <p className="mt-1 text-xs text-gray-400">Você pode trocar depois em Configurações, na aba Perfil.</p>
    </div>
  );
}
