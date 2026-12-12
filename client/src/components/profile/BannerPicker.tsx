import { useRef } from "react";
import type { BannerOverview, BannerState } from "../../lib/api";
import { bannerInfo, bannerMilestone, daysLeftText, milestoneProgress, parseBanner } from "../../lib/banners/catalog";
import Banner from "../Banner";
import { CheckIcon, ExpandIcon, LockIcon } from "../icons";

interface BannerPickerProps {
  overview: BannerOverview;
  disabled: boolean;
  onChoose: (id: string | null) => void;
  /** Foto própria do banner: o app recorta e reduz, depois envia. */
  onUpload: (file: File) => void;
  onRemovePhoto: () => void;
  /** Abre a prévia ampliada de um banner (bloqueado ou não). */
  onPreview: (id: string) => void;
  /** Texto de "como desbloquear" de um banner de conquista (o requisito da conquista). */
  hintFor: (id: string) => string;
}

function ageText(days: number): string {
  if (days < 1) return "Sua conta é de hoje.";
  if (days === 1) return "Sua conta tem 1 dia.";
  if (days < 365) return `Sua conta tem ${days} dias.`;
  const years = Math.floor(days / 365);
  const rest = days - years * 365;
  return `Sua conta tem ${years} ${years === 1 ? "ano" : "anos"}${rest > 0 ? ` e ${rest} ${rest === 1 ? "dia" : "dias"}` : ""}.`;
}

function BannerOption({
  item,
  selected,
  disabled,
  hint,
  onChoose,
  onPreview,
}: {
  item: BannerState;
  selected: boolean;
  disabled: boolean;
  hint: string;
  onChoose: (id: string) => void;
  onPreview: (id: string) => void;
}) {
  const id = parseBanner(item.id);
  if (!id) return null;
  const info = bannerInfo(id);
  const locked = !item.unlocked;
  const lockText = item.daysLeft > 0 ? daysLeftText(item.daysLeft) : "conquista";

  return (
    <li className={`relative overflow-hidden rounded-lg bg-surface-800 ${selected ? "ring-2 ring-accent" : ""}`}>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={selected}
        aria-label={`Banner ${info.name}${locked ? ` (bloqueado, ${lockText}). Abrir prévia` : selected ? " (em uso)" : ""}`}
        onClick={() => (locked ? onPreview(item.id) : onChoose(item.id))}
        className="group block w-full text-left outline-none transition focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      >
        {/* Trancado também aparece nítido (e parado, para não pesar): a prévia em movimento fica no botão de ampliar. */}
        <span className={`relative block ${locked ? "bn-paused" : ""}`}>
          <Banner banner={id} className="h-16 w-full" lazy />
          {locked && (
            <span className="absolute bottom-1 left-1 inline-flex max-w-[80%] items-center gap-1 rounded-full bg-surface-900/80 px-1.5 py-0.5 text-[10px] font-medium text-gray-200">
              <LockIcon className="h-2.5 w-2.5 shrink-0" />
              <span className="truncate">{lockText}</span>
            </span>
          )}
          {selected && (
            <span className="absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-surface-900">
              <CheckIcon className="h-3.5 w-3.5" />
            </span>
          )}
        </span>
        <span className="block px-2 py-1.5">
          <span className="block truncate text-sm font-medium">{info.name}</span>
          <span className="block truncate text-xs text-gray-400">
            {locked
              ? hint || `${bannerMilestone(info)} · ${daysLeftText(item.daysLeft)}`
              : selected
                ? "Em uso"
                : info.kind === "preset"
                  ? "Livre"
                  : info.kind === "achievement"
                    ? "Conquista · com movimento"
                    : info.month > 0
                      ? `${bannerMilestone(info)} · com movimento`
                      : bannerMilestone(info)}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={() => onPreview(item.id)}
        aria-label={`Ver prévia do banner ${info.name}`}
        title="Ver prévia"
        className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-surface-900/80 text-gray-200 outline-none transition hover:bg-surface-900 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
      >
        <ExpandIcon className="h-3.5 w-3.5" />
      </button>
    </li>
  );
}

/** Escolha do banner do perfil: cenas livres, prêmios por tempo de conta e o próximo marco a desbloquear. */
export default function BannerPicker({ overview, disabled, onChoose, onUpload, onRemovePhoto, onPreview, hintFor }: BannerPickerProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const photoId = overview.photoKey ? `u:${overview.photoKey}` : null;
  const presets = overview.items.filter((i) => i.kind === "preset");
  const rewards = overview.items.filter((i) => i.kind === "reward");
  const achievements = overview.items.filter((i) => i.kind === "achievement");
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

      <section aria-labelledby="banner-photo-title" className="space-y-2">
        <h4 id="banner-photo-title" className="text-xs font-semibold uppercase text-gray-400">
          Sua foto
        </h4>
        <p className="text-xs text-gray-400">
          Use uma imagem sua como banner. Ela é recortada em faixa e reduzida aqui mesmo, antes de enviar.
        </p>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUpload(file);
            e.target.value = ""; // permite escolher o mesmo arquivo de novo
          }}
        />
        {photoId && (
          <button
            type="button"
            disabled={disabled}
            aria-pressed={overview.banner === photoId}
            onClick={() => onChoose(photoId)}
            className={`block w-full overflow-hidden rounded-lg bg-surface-800 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
              overview.banner === photoId ? "ring-2 ring-accent" : "hover:ring-2 hover:ring-surface-600"
            }`}
          >
            <span className="relative block">
              <Banner banner={photoId} className="h-16 w-full" />
              {overview.banner === photoId && (
                <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-surface-900">
                  <CheckIcon className="h-3.5 w-3.5" />
                </span>
              )}
            </span>
            <span className="block px-2 py-1.5 text-sm font-medium">Sua foto{overview.banner === photoId ? " · em uso" : ""}</span>
          </button>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => fileInput.current?.click()}
            className="rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent outline-none disabled:cursor-wait disabled:opacity-60"
          >
            {disabled ? "Enviando..." : photoId ? "Trocar foto" : "Enviar foto"}
          </button>
          {photoId && (
            <button
              type="button"
              disabled={disabled}
              onClick={onRemovePhoto}
              className="rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium text-red-300 transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent outline-none disabled:cursor-wait disabled:opacity-60"
            >
              Apagar foto
            </button>
          )}
        </div>
      </section>

      <section aria-labelledby="banner-free-title" className="space-y-2">
        <h4 id="banner-free-title" className="text-xs font-semibold uppercase text-gray-400">
          Cenas do céu (livres)
        </h4>
        <ul className="ui-still grid grid-cols-2 gap-2">
          {presets.map((item) => (
            <BannerOption key={item.id} item={item} selected={overview.banner === item.id} disabled={disabled} hint="" onChoose={onChoose} onPreview={onPreview} />
          ))}
        </ul>
      </section>

      <section aria-labelledby="banner-reward-title" className="space-y-2">
        <h4 id="banner-reward-title" className="text-xs font-semibold uppercase text-gray-400">
          Prêmios por tempo de conta
        </h4>
        <p className="text-xs text-gray-400">
          Com 3 e 7 dias os banners são calmos. A cada mês, de 1 mês até 1 ano, vem um novo, com movimento cada vez mais intenso. A Coleção mostra tudo o que falta.
        </p>
        <ul className="ui-still grid grid-cols-2 gap-2">
          {rewards.map((item) => (
            <BannerOption key={item.id} item={item} selected={overview.banner === item.id} disabled={disabled} hint="" onChoose={onChoose} onPreview={onPreview} />
          ))}
        </ul>
      </section>

      {achievements.length > 0 && (
        <section aria-labelledby="banner-ach-title" className="space-y-2">
          <h4 id="banner-ach-title" className="text-xs font-semibold uppercase text-gray-400">
            Conquistas
          </h4>
          <p className="text-xs text-gray-400">
            Banners que vêm de metas de uso e de eventos de temporada. O botão de ampliar mostra a prévia, mesmo antes de conquistar; a aba Coleção tem os requisitos e o progresso.
          </p>
          <ul className="ui-still grid grid-cols-2 gap-2">
            {achievements.map((item) => (
              <BannerOption
                key={item.id}
                item={item}
                selected={overview.banner === item.id}
                disabled={disabled}
                hint={hintFor(item.id)}
                onChoose={onChoose}
                onPreview={onPreview}
              />
            ))}
          </ul>
        </section>
      )}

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
