import { useState } from "react";
import { HEROES, type HeroId } from "../../lib/avatars/heroes";
import { ORION } from "../../lib/avatars/orion";
import type { PresetId } from "../../lib/avatars/presets";
import Avatar from "../Avatar";
import { LockIcon, TrophyIcon } from "../icons";

/** Os avatares de conquista: quais já abriram e o que falta para abrir cada um. Sem isto, a aba Conquistas não aparece. */
export interface HeroRewards {
  /** Ids já desbloqueados. */
  unlocked: ReadonlySet<string>;
  /** O que dizer de um avatar bloqueado: o nome da conquista que o abre (ou o aviso de que precisa de conta). */
  hint: (id: HeroId) => string;
  /** Ainda carregando as conquistas da conta. */
  loading?: boolean;
}

interface AvatarPickerProps {
  /** O boneco escolhido agora (null = nenhum deles). */
  selected: PresetId | null;
  onSelect: (id: PresetId) => void;
  disabled?: boolean;
  /** "md": com os nomes (Configurações). "sm": só os círculos (telas de entrada). */
  size?: "md" | "sm";
  /** Com isto, aparece a aba "Conquistas" (avatares de recompensa, bloqueados até ganhar a conquista). */
  rewards?: HeroRewards;
}

type Tab = "feminino" | "masculino" | "conquistas";

const TABS: { id: Tab; label: string }[] = [
  { id: "feminino", label: "Feminino" },
  { id: "masculino", label: "Masculino" },
];

/** A aba onde o boneco escolhido aparece (sem escolha: Feminino). */
function tabOf(id: PresetId | null): Tab {
  if (!id) return "feminino";
  if (HEROES.some((h) => h.id === id)) return "conquistas";
  return ORION.find((o) => o.id === id)?.gender === "masculino" ? "masculino" : "feminino";
}

const tabClass = (active: boolean) =>
  `flex items-center gap-1.5 rounded-lg px-3 py-1 outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
    active ? "bg-surface-600 font-semibold text-white" : "text-gray-400 hover:text-white"
  }`;

/** Os bonecos para escolher, em abas: Feminino, Masculino e (em Configurações) Conquistas, as recompensas bloqueadas. */
export default function AvatarPicker({ selected, onSelect, disabled = false, size = "md", rewards }: AvatarPickerProps) {
  const small = size === "sm";
  const [tab, setTab] = useState<Tab>(() => tabOf(selected));
  const showRewards = rewards !== undefined && !small;
  const current: Tab = tab === "conquistas" && !showRewards ? "feminino" : tab;
  const visible = ORION.filter((o) => o.gender === current);
  const openCount = rewards ? HEROES.filter((h) => rewards.unlocked.has(h.id)).length : 0;

  return (
    <div>
      <div role="tablist" aria-label="Tipo de boneco" className="mb-2 flex flex-wrap gap-1 text-sm">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={current === t.id} onClick={() => setTab(t.id)} className={tabClass(current === t.id)}>
            {t.label}
          </button>
        ))}
        {showRewards && (
          <button type="button" role="tab" aria-selected={current === "conquistas"} onClick={() => setTab("conquistas")} className={tabClass(current === "conquistas")}>
            <TrophyIcon className="h-4 w-4" />
            Conquistas
            <span className="text-xs font-normal text-gray-400">
              {openCount}/{HEROES.length}
            </span>
          </button>
        )}
      </div>

      {current !== "conquistas" && (
        <div role="radiogroup" aria-label={`Bonecos: ${current}`} className={`flex flex-wrap ${small ? "gap-2" : "gap-3"}`}>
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
      )}

      {current === "conquistas" && rewards && (
        <div>
          <p className="mb-2 text-xs text-gray-400">
            Recompensas de conquista: ficam bloqueadas até você ganhar a conquista indicada e abrem sozinhas, na hora.
          </p>
          <div role="radiogroup" aria-label="Avatares de conquista" className="grid gap-2 sm:grid-cols-2">
            {HEROES.map((hero) => {
              const open = rewards.unlocked.has(hero.id);
              const active = hero.id === selected;
              const hint = rewards.loading ? "Carregando suas conquistas..." : `🔒 Desbloqueia com a conquista: ${rewards.hint(hero.id)}`;
              return (
                <button
                  key={hero.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-disabled={!open}
                  aria-label={open ? `${hero.name}: ${hero.blurb}` : `${hero.name} (bloqueado). ${hint}`}
                  title={open ? `${hero.name}: ${hero.blurb}` : hint}
                  disabled={disabled}
                  onClick={() => {
                    if (open) onSelect(hero.id);
                  }}
                  className={`flex items-center gap-3 rounded-xl p-2 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-wait disabled:opacity-60 ${
                    active ? "bg-surface-600" : open ? "bg-surface-800 hover:bg-surface-600/60" : "cursor-not-allowed bg-surface-800/60"
                  }`}
                >
                  <span
                    className="relative shrink-0 rounded-full p-0.5"
                    style={{ boxShadow: active ? `0 0 0 2px ${hero.color}, 0 0 14px ${hero.color}80` : "none" }}
                  >
                    <span className={`block rounded-full ${open ? "" : "grayscale brightness-75"}`}>
                      <Avatar avatar={`p:${hero.id}`} name={hero.name} className="h-14 w-14" />
                    </span>
                    {!open && (
                      <span className="absolute inset-0 flex items-center justify-center rounded-full bg-surface-900/20" aria-hidden="true">
                        <LockIcon className="h-5 w-5 text-white" />
                      </span>
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className={`block text-sm font-semibold ${open ? "" : "text-gray-300"}`}>{hero.name}</span>
                    <span className={`block text-xs ${open ? "text-speaking" : "text-gray-400"}`}>{open ? (active ? "Em uso" : "Desbloqueado: toque para usar") : hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
