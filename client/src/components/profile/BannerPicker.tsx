import type { BannerOverview, BannerState } from "../../lib/api";
import { bannerInfo, daysLeftText, milestoneProgress, parseBanner } from "../../lib/banners/catalog";
import Banner from "../Banner";
import { CheckIcon, LockIcon } from "../icons";

interface BannerPickerProps {
  overview: BannerOverview;
  disabled: boolean;
  onChoose: (id: string | null) => void;
}

function ageText(days: number): string {
  if (days < 1) return "Sua conta é de hoje.";
  if (days === 1) return "Sua conta tem 1 dia.";
  if (days < 365) return `Sua conta tem ${days} dias.`;
  const years = Math.floor(days / 365);
  const rest = days - years * 365;
  return `Sua conta tem ${years} ${years === 1 ? "ano" : "anos"}${rest > 0 ? ` e ${rest} ${rest === 1 ? "dia" : "dias"}` : ""}.`;
}

function BannerOption({ item, selected, disabled, onChoose }: { item: BannerState; selected: boolean; disabled: boolean; onChoose: (id: string) => void }) {
  const id = parseBanner(item.id);
  if (!id) return null;
  const info = bannerInfo(id);
  const locked = !item.unlocked;

  return (
    <li>
      <button
        type="button"
        disabled={disabled || locked}
        aria-pressed={selected}
        onClick={() => onChoose(item.id)}
        className={`group block w-full overflow-hidden rounded-lg bg-surface-800 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
          selected ? "ring-2 ring-accent" : locked ? "" : "hover:ring-2 hover:ring-surface-600"
        } ${locked ? "cursor-not-allowed" : ""}`}
      >
        <span className={`relative block ${locked ? "bn-paused" : ""}`}>
          <Banner banner={id} className={`h-16 w-full ${locked ? "opacity-35 grayscale" : ""}`} />
          {locked && (
            <span className="absolute inset-0 flex items-center justify-center text-gray-200">
              <LockIcon className="h-5 w-5 drop-shadow" />
            </span>
          )}
          {selected && (
            <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-surface-900">
              <CheckIcon className="h-3.5 w-3.5" />
            </span>
          )}
        </span>
        <span className="block px-2 py-1.5">
          <span className="block truncate text-sm font-medium">{info.name}</span>
          <span className="block truncate text-xs text-gray-400">
            {locked
              ? `${info.years > 0 ? `${info.years} ${info.years === 1 ? "ano" : "anos"}` : `${info.requiredDays} dias`} · ${daysLeftText(item.daysLeft)}`
              : selected
                ? "Em uso"
                : info.kind === "preset"
                  ? "Livre"
                  : info.years > 0
                    ? `${info.years} ${info.years === 1 ? "ano" : "anos"} · com movimento`
                    : `${info.requiredDays} dias`}
          </span>
        </span>
      </button>
    </li>
  );
}

/** Escolha do banner do perfil: cenas livres, prêmios por tempo de conta e o próximo marco a desbloquear. */
export default function BannerPicker({ overview, disabled, onChoose }: BannerPickerProps) {
  const presets = overview.items.filter((i) => i.kind === "preset");
  const rewards = overview.items.filter((i) => i.kind === "reward");
  const unlockedCount = rewards.filter((r) => r.unlocked).length;

  const next = overview.next;
  const previousDays = next ? Math.max(0, ...rewards.filter((r) => r.unlocked).map((r) => r.requiredDays)) : 0;
  const nextInfo = next ? bannerInfo(parseBanner(next.id) ?? "d3") : null;
  const progress = next ? milestoneProgress(overview.ageDays, previousDays, next.requiredDays) : 1;

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-surface-800 p-3">
        <p className="text-sm text-gray-300">
          {ageText(overview.ageDays)} Prêmios abertos: {unlockedCount} de {rewards.length}.
        </p>
        {next && nextInfo ? (
          <div className="mt-2">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="min-w-0 truncate">
                Próximo marco: <strong className="font-semibold">{nextInfo.name}</strong>
              </span>
              <span className="shrink-0 text-xs text-accent">{daysLeftText(next.daysLeft)}</span>
            </div>
            <div
              role="progressbar"
              aria-label="Progresso até o próximo banner"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
              className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-600"
            >
              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          </div>
        ) : (
          <p className="mt-2 text-sm text-accent">Você abriu todos os banners. Obrigado por viajar com a gente!</p>
        )}
      </div>

      <section aria-labelledby="banner-free-title" className="space-y-2">
        <h4 id="banner-free-title" className="text-xs font-semibold uppercase text-gray-400">
          Cenas do céu (livres)
        </h4>
        <ul className="grid grid-cols-2 gap-2">
          {presets.map((item) => (
            <BannerOption key={item.id} item={item} selected={overview.banner === item.id} disabled={disabled} onChoose={onChoose} />
          ))}
        </ul>
      </section>

      <section aria-labelledby="banner-reward-title" className="space-y-2">
        <h4 id="banner-reward-title" className="text-xs font-semibold uppercase text-gray-400">
          Prêmios por tempo de conta
        </h4>
        <p className="text-xs text-gray-400">
          De 3 dias a 31 dias, os banners são calmos. De 1 a 7 anos eles ganham movimento, cada vez mais intenso.
        </p>
        <ul className="grid grid-cols-2 gap-2">
          {rewards.map((item) => (
            <BannerOption key={item.id} item={item} selected={overview.banner === item.id} disabled={disabled} onChoose={onChoose} />
          ))}
        </ul>
      </section>

      <button
        type="button"
        disabled={disabled || overview.banner === null}
        onClick={() => onChoose(null)}
        className="rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium text-red-300 transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent outline-none disabled:cursor-not-allowed disabled:opacity-50"
      >
        Remover banner
      </button>
    </div>
  );
}
