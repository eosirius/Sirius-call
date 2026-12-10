import { useAsyncAction } from "../../hooks/useAsyncAction";
import { useAuth } from "../../hooks/useAuth";
import { useCollection } from "../../hooks/useCollection";
import type { BannerState, FrameState } from "../../lib/api";
import { bannerInfo, bannerMilestone, daysLeftText, milestoneProgress, parseBanner } from "../../lib/banners/catalog";
import { buildMilestones } from "../../lib/collection";
import { frameInfo, parseFrame } from "../../lib/frames/catalog";
import Avatar from "../Avatar";
import Banner from "../Banner";
import { CheckIcon, LockIcon } from "../icons";

function ageText(days: number): string {
  if (days < 1) return "Sua conta é de hoje.";
  if (days === 1) return "Sua conta tem 1 dia.";
  if (days < 365) return `Sua conta tem ${days} dias.`;
  const years = Math.floor(days / 365);
  const rest = days - years * 365;
  return `Sua conta tem ${years} ${years === 1 ? "ano" : "anos"}${rest > 0 ? ` e ${rest} ${rest === 1 ? "dia" : "dias"}` : ""}.`;
}

function BannerThumb({ item, selected, disabled, onChoose }: { item: BannerState; selected: boolean; disabled: boolean; onChoose: (id: string | null) => void }) {
  const id = parseBanner(item.id);
  if (!id) return null;
  const info = bannerInfo(id);
  const locked = !item.unlocked;
  return (
    <button
      type="button"
      disabled={disabled || locked}
      aria-pressed={selected}
      aria-label={`Banner ${info.name}${locked ? ` (${daysLeftText(item.daysLeft)})` : selected ? " (em uso)" : ""}`}
      onClick={() => onChoose(selected ? null : item.id)}
      className={`relative block h-14 w-full overflow-hidden rounded-lg bg-surface-900 outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
        selected ? "ring-2 ring-accent" : locked ? "cursor-not-allowed" : "hover:ring-2 hover:ring-surface-600"
      } ${locked ? "bn-paused" : ""}`}
    >
      <Banner banner={id} className={`h-full w-full ${locked ? "opacity-35 grayscale" : ""}`} />
      {locked && (
        <span className="absolute inset-0 flex items-center justify-center text-gray-200">
          <LockIcon className="h-4 w-4 drop-shadow" />
        </span>
      )}
      {selected && (
        <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-surface-900">
          <CheckIcon className="h-3 w-3" />
        </span>
      )}
    </button>
  );
}

function FrameThumb({
  item,
  selected,
  disabled,
  avatar,
  name,
  onChoose,
}: {
  item: FrameState;
  selected: boolean;
  disabled: boolean;
  avatar: string | null | undefined;
  name: string;
  onChoose: (id: string | null) => void;
}) {
  const id = parseFrame(item.id);
  if (!id) return null;
  const info = frameInfo(id);
  const locked = !item.unlocked;
  return (
    <button
      type="button"
      disabled={disabled || locked}
      aria-pressed={selected}
      aria-label={`Moldura ${info.name}${locked ? ` (${daysLeftText(item.daysLeft)})` : selected ? " (em uso)" : ""}`}
      onClick={() => onChoose(selected ? null : item.id)}
      className={`relative flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-surface-900 outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
        selected ? "ring-2 ring-accent" : locked ? "cursor-not-allowed" : "hover:ring-2 hover:ring-surface-600"
      }`}
    >
      <span className={locked ? "opacity-35 grayscale" : ""}>
        <Avatar avatar={avatar} name={name} frame={id} animateFrame={!locked} className="h-9 w-9 text-sm" />
      </span>
      {locked && (
        <span className="absolute inset-0 flex items-center justify-center text-gray-200">
          <LockIcon className="h-4 w-4 drop-shadow" />
        </span>
      )}
    </button>
  );
}

/**
 * Aba "Coleção": tudo o que a conta já conquistou com o tempo (banners e molduras) e o que falta para os próximos marcos.
 * Os prêmios abrem sozinhos, sem pedir nada; aqui dá para ver e escolher o que usar.
 */
export default function CollectionTab() {
  const { state, setBanner, setFrame } = useAuth();
  const { loading, error, run } = useAsyncAction();
  const isAccount = state.status === "authenticated" && state.user.kind === "user";
  const data = useCollection(isAccount);

  if (state.status !== "authenticated") return null;
  const { user } = state;

  if (!isAccount) {
    return (
      <p className="text-sm text-gray-300">
        A Coleção é das contas: banners e molduras se desbloqueiam com o tempo (3 e 7 dias e depois um por mês, até 1 ano). Crie uma
        conta para começar a sua.
      </p>
    );
  }

  if (!data.collection) {
    return data.loadError ? (
      <p role="alert" className="rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
        {data.loadError}{" "}
        <button type="button" onClick={data.reload} className="underline">
          Tentar de novo
        </button>
      </p>
    ) : (
      <p className="text-sm text-gray-400">Carregando a coleção...</p>
    );
  }

  const collection = data.collection;
  const milestones = buildMilestones(collection);
  const rewards = collection.banners.items.filter((i) => i.kind === "reward");
  const bannersOpen = rewards.filter((i) => i.unlocked).length;
  const framesOpen = collection.frames.items.filter((i) => i.unlocked).length;

  // O próximo marco: o primeiro que ainda tem algo trancado.
  const nextIndex = milestones.findIndex((m) => (m.banner && !m.banner.unlocked) || (m.frame && !m.frame.unlocked));
  const next = nextIndex >= 0 ? milestones[nextIndex] : null;
  const previousDays = nextIndex > 0 ? milestones[nextIndex - 1].days : 0;
  const progress = next ? milestoneProgress(collection.ageDays, previousDays, next.days) : 1;
  const daysLeft = next ? Math.max(0, next.days - collection.ageDays) : 0;

  const equippedBanner = collection.banners.banner;
  const equippedFrame = collection.frames.frame;

  function chooseBanner(id: string | null) {
    void run(async () => setBanner(await data.chooseBanner(id)), "Não foi possível trocar o banner.");
  }
  function chooseFrame(id: string | null) {
    void run(async () => setFrame(await data.chooseFrame(id)), "Não foi possível trocar a moldura.");
  }

  return (
    <div className="space-y-5">
      <section aria-label="Resumo da coleção" className="rounded-lg bg-surface-800 p-3">
        <p className="text-sm text-gray-300">{ageText(collection.ageDays)}</p>
        <p className="mt-1 text-sm">
          Banners de prêmio: <strong className="font-semibold">{bannersOpen}</strong> de {rewards.length} · Molduras:{" "}
          <strong className="font-semibold">{framesOpen}</strong> de {collection.frames.items.length}
        </p>
        {next ? (
          <div className="mt-2">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="min-w-0 truncate">
                Próximo marco: <strong className="font-semibold">{next.label}</strong>
              </span>
              <span className="shrink-0 text-xs text-accent">{daysLeftText(daysLeft)}</span>
            </div>
            <div
              role="progressbar"
              aria-label="Progresso até o próximo marco"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
              className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-600"
            >
              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          </div>
        ) : (
          <p className="mt-2 text-sm text-accent">Você abriu tudo. Obrigado por viajar com a gente!</p>
        )}
      </section>

      <p className="text-xs text-gray-400">
        Tudo abre sozinho com o tempo de conta. Toque num banner ou numa moldura aberta para usar; toque de novo para tirar. A
        moldura de 7 dias é estática; de 1 mês a 1 ano elas ganham movimento, cada vez mais raras.
      </p>

      <ol className="space-y-2" aria-label="Marcos de tempo">
        {milestones.map((m) => {
          const open = (!m.banner || m.banner.unlocked) && (!m.frame || m.frame.unlocked);
          const bannerName = m.banner && parseBanner(m.banner.id) ? bannerInfo(parseBanner(m.banner.id)!) : null;
          const frameName = m.frame && parseFrame(m.frame.id) ? frameInfo(parseFrame(m.frame.id)!) : null;
          return (
            <li key={m.days} className={`rounded-lg bg-surface-800 p-2 ${open ? "" : "opacity-95"}`}>
              <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  {open ? <CheckIcon className="h-4 w-4 text-accent" /> : <LockIcon className="h-3.5 w-3.5 text-gray-400" />}
                  {m.label}
                </span>
                <span className="text-xs text-gray-400">
                  {open ? "Aberto" : daysLeftText(Math.max(0, m.days - collection.ageDays))}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  {m.banner ? (
                    <BannerThumb item={m.banner} selected={equippedBanner === m.banner.id} disabled={loading} onChoose={chooseBanner} />
                  ) : (
                    <span className="block h-14 rounded-lg border border-dashed border-surface-600" aria-hidden="true" />
                  )}
                </div>
                {m.frame ? (
                  <FrameThumb
                    item={m.frame}
                    selected={equippedFrame === m.frame.id}
                    disabled={loading}
                    avatar={user.avatar}
                    name={user.displayName}
                    onChoose={chooseFrame}
                  />
                ) : (
                  <span className="block h-16 w-16 shrink-0 rounded-lg border border-dashed border-surface-600" aria-hidden="true" />
                )}
              </div>
              <p className="mt-1 truncate px-1 text-xs text-gray-400">
                {bannerName ? `Banner: ${bannerName.name} (${bannerMilestone(bannerName)}${bannerName.animated ? ", com movimento" : ""})` : "Sem banner neste marco"}
                {" · "}
                {frameName ? `Moldura: ${frameName.name}${frameName.animated ? "" : " (parada)"}` : "Sem moldura neste marco"}
              </p>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={loading || equippedFrame === null}
          onClick={() => chooseFrame(null)}
          className="rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium text-red-300 transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent outline-none disabled:cursor-not-allowed disabled:opacity-50"
        >
          Tirar moldura
        </button>
        <button
          type="button"
          disabled={loading || equippedBanner === null}
          onClick={() => chooseBanner(null)}
          className="rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium text-red-300 transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent outline-none disabled:cursor-not-allowed disabled:opacity-50"
        >
          Tirar banner
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
