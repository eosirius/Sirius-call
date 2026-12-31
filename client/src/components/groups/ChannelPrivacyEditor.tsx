import { useId } from "react";
import type { Group } from "../../lib/api";
import { voiceChannels, type TextChannelAccess } from "../../lib/channels";
import { ROLE_COLORS } from "../../lib/roles";

const choice = "flex-1 rounded-lg px-3 py-1.5 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-accent";
const on = "bg-accent text-surface-900";
const off = "text-gray-300 hover:bg-surface-700";

/**
 * Vínculo e privacidade de um canal de TEXTO (o mesmo editor na criação e na edição): casual ou vinculado a um canal de voz/palco,
 * e público ou privado (só a equipe e os cargos marcados). Vinculado herda a privacidade do canal de voz, que é sempre pública.
 */
export default function ChannelPrivacyEditor({ group, value, onChange, disabled = false }: { group: Group; value: TextChannelAccess; onChange: (next: TextChannelAccess) => void; disabled?: boolean }) {
  const id = useId();
  const voices = voiceChannels(group);
  const roles = group.roles ?? [];
  const linked = value.mode === "linked";

  function toggleRole(roleId: string) {
    const has = value.allowedRoles.includes(roleId);
    onChange({ ...value, allowedRoles: has ? value.allowedRoles.filter((r) => r !== roleId) : [...value.allowedRoles, roleId] });
  }

  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1 text-sm font-medium text-gray-200">Tipo</p>
        <div role="radiogroup" aria-label="Tipo do canal de texto" className="flex gap-1 rounded-xl bg-surface-900/60 p-1">
          <button type="button" role="radio" aria-checked={!linked} disabled={disabled} onClick={() => onChange({ ...value, mode: "casual" })} className={`${choice} ${!linked ? on : off}`}>
            Casual (só texto)
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={linked}
            disabled={disabled || voices.length === 0}
            onClick={() => onChange({ ...value, mode: "linked", linkedChannelId: value.linkedChannelId || voices[0]?.id || "", private: false })}
            className={`${choice} ${linked ? on : off} disabled:opacity-50`}
          >
            Vinculado a uma voz
          </button>
        </div>
        {linked && (
          <div className="mt-2">
            <label htmlFor={`${id}-voice`} className="mb-1 block text-xs text-gray-400">
              Canal de voz
            </label>
            <select
              id={`${id}-voice`}
              value={value.linkedChannelId}
              disabled={disabled}
              onChange={(e) => onChange({ ...value, linkedChannelId: e.target.value })}
              className="w-full rounded-lg bg-surface-900 px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {voices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.type === "stage" ? "Palco: " : ""}
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <p className="mt-1 text-xs text-gray-400">{linked ? "Aparece como o chat desse canal de voz e herda a privacidade dele (público)." : "Um canal de texto comum, sem chamada, com a própria privacidade."}</p>
      </div>

      {!linked && (
        <div>
          <p className="mb-1 text-sm font-medium text-gray-200">Privacidade</p>
          <div role="radiogroup" aria-label="Privacidade do canal" className="flex gap-1 rounded-xl bg-surface-900/60 p-1">
            <button type="button" role="radio" aria-checked={!value.private} disabled={disabled} onClick={() => onChange({ ...value, private: false })} className={`${choice} ${!value.private ? on : off}`}>
              Público
            </button>
            <button type="button" role="radio" aria-checked={value.private} disabled={disabled} onClick={() => onChange({ ...value, private: true })} className={`${choice} ${value.private ? on : off}`}>
              Privado
            </button>
          </div>
          <p className="mt-1 text-xs text-gray-400">
            {value.private ? "Só o Comandante, os Oficiais, quem pode gerir canais e os cargos marcados abaixo enxergam, leem e escrevem." : "Todos os membros da constelação enxergam o canal."}
          </p>
          {value.private && (
            <fieldset className="mt-2">
              <legend className="mb-1 text-xs text-gray-400">Cargos que podem entrar</legend>
              {roles.length === 0 ? (
                <p className="rounded-lg bg-surface-900/60 px-3 py-2 text-xs text-gray-400">Não há cargos personalizados ainda. Sem cargos, só a equipe enxerga o canal. Crie cargos em Cargos, no menu da constelação.</p>
              ) : (
                <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg bg-surface-900/60 p-2">
                  {roles.map((role) => {
                    const checked = value.allowedRoles.includes(role.id);
                    const color = ROLE_COLORS.find((c) => c.id === role.color);
                    return (
                      <li key={role.id}>
                        <label className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-surface-700/60">
                          <input type="checkbox" checked={checked} disabled={disabled} onChange={() => toggleRole(role.id)} className="h-4 w-4 accent-accent" />
                          <span className={`min-w-0 flex-1 truncate ${color?.text ?? ""}`}>
                            {role.icon ? `${role.icon} ` : ""}
                            {role.name}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </fieldset>
          )}
        </div>
      )}
    </div>
  );
}
