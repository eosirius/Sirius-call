import { useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { useAuth } from "../../hooks/useAuth";
import { useCollection } from "../../hooks/useCollection";
import type { Achievement, BannerState, Collection, FrameState, Reward } from "../../lib/api";
import { badgeInfo, parseBadge } from "../../lib/badges/catalog";
import { bannerInfo, bannerMilestone, daysLeftText, milestoneProgress, parseBanner } from "../../lib/banners/catalog";
import {
  buildMilestones,
  deadlineText,
  formatDuration,
  groupAchievements,
  progressFraction,
  progressText,
  STATUS_LABEL,
} from "../../lib/collection";
import { frameInfo, parseFrame } from "../../lib/frames/catalog";
import Avatar from "../Avatar";
import Badge from "../Badge";
import Banner from "../Banner";
import { CheckIcon, ExpandIcon, LockIcon } from "../icons";
import PreviewDialog, { type PreviewTarget } from "./PreviewDialog";

function ageText(days: number): string {
  if (days < 1) return "Sua conta é de hoje.";
  if (days === 1) return "Sua conta tem 1 dia.";
  if (days < 365) return `Sua conta tem ${days} dias.`;
  const years = Math.floor(days / 365);
  const rest = days - years * 365;
  return `Sua conta tem ${years} ${years === 1 ? "ano" : "anos"}${rest > 0 ? ` e ${rest} ${rest === 1 ? "dia" : "dias"}` : ""}.`;
}

/** O selo discreto de "bloqueado": o item continua nítido por trás, só ganha esta etiqueta. */
function LockChip({ text }: { text: string }) {
  return (
    <span className="pointer-events-none absolute bottom-1 left-1 inline-flex max-w-[80%] items-center gap-1 rounded-full bg-surface-900/80 px-1.5 py-0.5 text-[10px] font-medium text-gray-200">
      <LockIcon className="h-2.5 w-2.5 shrink-0" />
      <span className="truncate">{text}</span>
    </span>
  );
}

/** Botão de ampliar a prévia; é irmão (e não filho) do botão de usar, porque botão dentro de botão não vale em HTML. */
function ViewButton({ label, onClick, className = "" }: { label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title="Ver prévia"
      className={`absolute flex h-5 w-5 items-center justify-center rounded-full bg-surface-900/80 text-gray-200 outline-none transition hover:bg-surface-900 hover:text-white focus-visible:ring-2 focus-visible:ring-accent ${className}`}
    >
      <ExpandIcon className="h-3 w-3" />
    </button>
  );
}

function BannerThumb({
  item,
  selected,
  disabled,
  lockText,
  onChoose,
  onPreview,
}: {
  item: BannerState;
  selected: boolean;
  disabled: boolean;
  lockText: string;
  onChoose: (id: string | null) => void;
  onPreview: () => void;
}) {
  const id = parseBanner(item.id);
  if (!id) return null;
  const info = bannerInfo(id);
  const locked = !item.unlocked;
  return (
    <div className={`relative h-14 w-full overflow-hidden rounded-lg bg-surface-900 ${selected ? "ring-2 ring-accent" : ""} ${locked ? "bn-paused" : ""}`}>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={selected}
        aria-label={`Banner ${info.name}${locked ? ` (bloqueado, ${lockText}). Abrir prévia` : selected ? " (em uso)" : ""}`}
        onClick={() => (locked ? onPreview() : onChoose(selected ? null : item.id))}
        className="block h-full w-full outline-none transition hover:brightness-110 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      >
        <Banner banner={id} className="h-full w-full" />
      </button>
      {locked && <LockChip text={lockText} />}
      {selected && (
        <span className="pointer-events-none absolute left-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-surface-900">
          <CheckIcon className="h-3 w-3" />
        </span>
      )}
      <ViewButton label={`Ver prévia do banner ${info.name}`} onClick={onPreview} className="bottom-1 right-1" />
    </div>
  );
}

function FrameThumb({
  item,
  selected,
  disabled,
  avatar,
  name,
  lockText,
  onChoose,
  onPreview,
}: {
  item: FrameState;
  selected: boolean;
  disabled: boolean;
  avatar: string | null | undefined;
  name: string;
  lockText: string;
  onChoose: (id: string | null) => void;
  onPreview: () => void;
}) {
  const id = parseFrame(item.id);
  if (!id) return null;
  const info = frameInfo(id);
  const locked = !item.unlocked;
  return (
    <div className={`relative h-16 w-16 shrink-0 rounded-lg bg-surface-900 ${selected ? "ring-2 ring-accent" : ""}`}>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={selected}
        aria-label={`Moldura ${info.name}${locked ? ` (bloqueada, ${lockText}). Abrir prévia` : selected ? " (em uso)" : ""}`}
        onClick={() => (locked ? onPreview() : onChoose(selected ? null : item.id))}
        className="flex h-full w-full items-center justify-center rounded-lg outline-none transition hover:bg-surface-600/40 focus-visible:ring-2 focus-visible:ring-accent"
      >
        {/* Parada na lista (mesmo as animadas); a prévia ampliada é que se mexe. */}
        <Avatar avatar={avatar} name={name} frame={id} animateFrame={false} className="h-9 w-9 text-sm" />
      </button>
      {locked && (
        <span className="pointer-events-none absolute bottom-0.5 left-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-surface-900/85 text-gray-200">
          <LockIcon className="h-2.5 w-2.5" />
        </span>
      )}
      <ViewButton label={`Ver prévia da moldura ${info.name}`} onClick={onPreview} className="bottom-0.5 right-0.5" />
    </div>
  );
}

function rewardLabel(r: Reward): { kind: string; name: string } {
  if (r.type === "banner") {
    const id = parseBanner(r.id);
    return { kind: "Banner", name: id ? bannerInfo(id).name : r.id };
  }
  if (r.type === "frame") {
    const id = parseFrame(r.id);
    return { kind: "Moldura", name: id ? frameInfo(id).name : r.id };
  }
  const id = parseBadge(r.id);
  return { kind: "Selo", name: id ? badgeInfo(id).title : r.id };
}

function RewardChip({ reward, unlocked, avatar, name, onPreview }: { reward: Reward; unlocked: boolean; avatar: string | null | undefined; name: string; onPreview: () => void }) {
  const label = rewardLabel(reward);
  return (
    <button
      type="button"
      onClick={onPreview}
      aria-label={`${label.kind}: ${label.name}. Ver prévia`}
      className="flex items-center gap-2 rounded-lg bg-surface-900 py-1 pl-1 pr-2.5 text-left outline-none transition hover:bg-surface-600/50 focus-visible:ring-2 focus-visible:ring-accent"
    >
      <span className={`bn-paused relative flex h-7 shrink-0 items-center justify-center overflow-hidden ${reward.type === "banner" ? "w-14 rounded" : "w-7"}`}>
        {reward.type === "banner" && <Banner banner={reward.id} className="h-full w-full" />}
        {reward.type === "frame" && <Avatar avatar={avatar} name={name} frame={reward.id} className="h-5 w-5 text-[9px]" />}
        {reward.type === "badge" && <Badge badge={reward.id} compact className="!px-1" />}
      </span>
      <span className="min-w-0 text-xs leading-tight">
        <span className="block text-gray-400">{label.kind}</span>
        <span className="block truncate font-medium">{label.name}</span>
      </span>
      {!unlocked && <LockIcon className="h-3 w-3 shrink-0 text-gray-400" />}
    </button>
  );
}

function AchievementCard({
  a,
  now,
  avatar,
  name,
  onPreview,
}: {
  a: Achievement;
  now: number;
  avatar: string | null | undefined;
  name: string;
  onPreview: (t: PreviewTarget) => void;
}) {
  const deadline = deadlineText(a, now);
  const fraction = progressFraction(a);
  const dim = a.status === "expired" && !a.unlocked;
  return (
    <li className={`rounded-lg bg-surface-800 p-3 ${dim ? "opacity-70" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-sm font-semibold">{a.name}</p>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            a.status === "done"
              ? "bg-speaking/15 text-speaking"
              : a.status === "active"
                ? "bg-accent/15 text-accent"
                : "bg-surface-600 text-gray-300"
          }`}
        >
          {STATUS_LABEL[a.status]}
        </span>
      </div>
      <p className="mt-0.5 text-xs text-gray-300">{a.description}</p>

      {a.metric !== "event" && (
        <div className="mt-2">
          <div
            role="progressbar"
            aria-label={`Progresso: ${a.name}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(fraction * 100)}
            aria-valuetext={progressText(a)}
            className="h-1.5 overflow-hidden rounded-full bg-surface-600"
          >
            <div className={`h-full rounded-full ${a.unlocked ? "bg-speaking" : "bg-accent"}`} style={{ width: `${Math.round(fraction * 100)}%` }} />
          </div>
          <p className="mt-1 text-xs text-gray-400">{a.unlocked ? `Meta batida: ${progressText({ ...a, progress: a.target })}` : progressText(a)}</p>
        </div>
      )}
      {a.metric === "event" && <p className="mt-2 text-xs text-gray-400">{progressText(a)}</p>}
      {deadline && <p className={`mt-1 text-xs ${a.status === "active" && a.until !== null ? "text-amber-300" : "text-gray-400"}`}>{deadline}</p>}

      <div className="mt-2 flex flex-wrap gap-2">
        {a.rewards.map((r) => (
          <RewardChip
            key={`${r.type}:${r.id}`}
            reward={r}
            unlocked={a.unlocked}
            avatar={avatar}
            name={name}
            onPreview={() => onPreview({ type: r.type, id: r.id })}
          />
        ))}
      </div>
    </li>
  );
}

function StatsCard({ collection }: { collection: Collection }) {
  const s = collection.stats;
  const items = [
    { label: "Em chamada", value: formatDuration(s.callSeconds) },
    { label: "Transmitindo", value: formatDuration(s.streamSeconds) },
    { label: "Assistindo", value: formatDuration(s.watchSeconds) },
    { label: "Mensagens", value: s.messages.toLocaleString("pt-BR") },
    { label: "Dias de uso", value: String(s.activeDays) },
  ];
  return (
    <section aria-label="Sua atividade" className="rounded-lg bg-surface-800 p-3">
      <h4 className="text-xs font-semibold uppercase text-gray-400">Sua atividade</h4>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-5">
        {items.map((i) => (
          <div key={i.label}>
            <dt className="text-xs text-gray-400">{i.label}</dt>
            <dd className="text-sm font-semibold">{i.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-gray-400">
        O servidor conta por você: chamada só vale com mais alguém na sala, e transmitir e assistir, só com a transmissão no ar. Os números começam do dia em que as conquistas entraram no ar.
      </p>
    </section>
  );
}

/**
 * Aba "Coleção": tudo o que a conta já conquistou com o tempo (banners e molduras) e o que falta para os próximos marcos.
 * Os prêmios abrem sozinhos, sem pedir nada; aqui dá para ver e escolher o que usar.
 */
export default function CollectionTab() {
  const { state, setBanner, setFrame, setBadge } = useAuth();
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const { loading, error, run } = useAsyncAction();
  const isAccount = state.status === "authenticated" && state.user.kind === "user";
  const data = useCollection(isAccount);

  if (state.status !== "authenticated") return null;
  const { user } = state;

  if (!isAccount) {
    return (
      <p className="text-sm text-gray-300">
        A Coleção é das contas: banners e molduras se desbloqueiam com o tempo de conta (3 e 7 dias e depois um por mês, até 1 ano) e
        com conquistas de uso e de temporada, que também dão selos. Crie uma conta para começar a sua.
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
  function chooseBadge(id: string | null) {
    void run(async () => setBadge(await data.chooseBadge(id)), "Não foi possível trocar o selo.");
  }
  /** O botão "Usar no perfil" / "Tirar do perfil" da prévia. */
  function useFromPreview(target: PreviewTarget, equipped: boolean) {
    const next = equipped ? null : target.id;
    if (target.type === "banner") chooseBanner(next);
    else if (target.type === "frame") chooseFrame(next);
    else chooseBadge(next);
  }

  /** O texto da etiqueta de bloqueio de um item: dias de conta que faltam ou "conquista". */
  const lockTextOf = (item: BannerState | FrameState): string => {
    if (item.daysLeft > 0) return daysLeftText(item.daysLeft);
    return "conquista";
  };
  const groups = groupAchievements(collection.achievements);
  const unlockedAchievements = collection.achievements.filter((a) => a.unlocked).length;
  const equippedBadge = collection.badges.badge;
  const timeFramesOpen = collection.frames.items.filter((i) => i.kind === "time" && i.unlocked).length;
  const timeFramesTotal = collection.frames.items.filter((i) => i.kind === "time").length;

  return (
    <div className="space-y-5">
      <section aria-label="Resumo da coleção" className="rounded-lg bg-surface-800 p-3">
        <p className="text-sm text-gray-300">{ageText(collection.ageDays)}</p>
        <p className="mt-1 text-sm">
          Banners de prêmio: <strong className="font-semibold">{bannersOpen}</strong> de {rewards.length} · Molduras:{" "}
          <strong className="font-semibold">{timeFramesOpen}</strong> de {timeFramesTotal} · Conquistas: <strong className="font-semibold">{unlockedAchievements}</strong> de {collection.achievements.length}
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

      <StatsCard collection={collection} />

      <section aria-labelledby="ach-title" className="space-y-2">
        <h4 id="ach-title" className="text-xs font-semibold uppercase text-gray-400">
          Conquistas
        </h4>
        <p className="text-xs text-gray-400">
          Metas de uso (chamada, transmissões, mensagens, dias) e eventos de temporada. Cada uma entrega um banner, uma moldura ou
          um selo. Toque numa recompensa para ver a prévia, mesmo antes de conquistar. Quem conquista, guarda para sempre.
        </p>
        {groups.season.length > 0 && (
          <>
            <h5 className="pt-1 text-xs font-semibold text-amber-300">Temporada e eventos (têm prazo)</h5>
            <ul className="space-y-2">
              {groups.season.map((a) => (
                <AchievementCard key={a.id} a={a} now={collection.now} avatar={user.avatar} name={user.displayName} onPreview={setPreview} />
              ))}
            </ul>
          </>
        )}
        <h5 className="pt-1 text-xs font-semibold text-gray-300">Metas de uso (sem prazo)</h5>
        <ul className="space-y-2">
          {groups.usage.map((a) => (
            <AchievementCard key={a.id} a={a} now={collection.now} avatar={user.avatar} name={user.displayName} onPreview={setPreview} />
          ))}
        </ul>
      </section>

      <section aria-labelledby="badge-title" className="space-y-2">
        <h4 id="badge-title" className="text-xs font-semibold uppercase text-gray-400">
          Selos
        </h4>
        <p className="text-xs text-gray-400">
          Um selo aparece ao lado do seu nome no cartão de perfil, na lista de membros e no chat. Escolha um dos conquistados; toque de novo para tirar.
        </p>
        <ul className="flex flex-wrap gap-2">
          {collection.badges.items.map((item) => {
            const id = parseBadge(item.id);
            if (!id) return null;
            const selected = equippedBadge === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={loading}
                  aria-pressed={selected}
                  aria-label={`Selo ${badgeInfo(id).title}${item.unlocked ? (selected ? " (em uso)" : "") : " (bloqueado). Abrir prévia"}`}
                  onClick={() => (item.unlocked ? chooseBadge(selected ? null : item.id) : setPreview({ type: "badge", id: item.id }))}
                  className={`flex items-center gap-1.5 rounded-lg bg-surface-800 px-2 py-1.5 outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
                    selected ? "ring-2 ring-accent" : "hover:ring-2 hover:ring-surface-600"
                  }`}
                >
                  <Badge badge={item.id} />
                  {!item.unlocked && <LockIcon className="h-3 w-3 text-gray-400" />}
                  {selected && <CheckIcon className="h-3.5 w-3.5 text-accent" />}
                </button>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          disabled={loading || equippedBadge === null}
          onClick={() => chooseBadge(null)}
          className="rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium text-red-300 transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent outline-none disabled:cursor-not-allowed disabled:opacity-50"
        >
          Tirar selo
        </button>
      </section>

      <h4 className="pt-1 text-xs font-semibold uppercase text-gray-400">Por tempo de conta</h4>
      <p className="text-xs text-gray-400">
        Abrem sozinhos com o tempo. Toque num item aberto para usar (toque de novo para tirar). Os que ainda estão trancados aparecem
        nítidos, com uma etiqueta; o botão de ampliar mostra a prévia em movimento. A moldura de 7 dias é estática; de 1 mês a 1 ano elas
        ganham movimento, cada vez mais raras.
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
                    <BannerThumb
                      item={m.banner}
                      selected={equippedBanner === m.banner.id}
                      disabled={loading}
                      lockText={lockTextOf(m.banner)}
                      onChoose={chooseBanner}
                      onPreview={() => setPreview({ type: "banner", id: m.banner!.id })}
                    />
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
                    lockText={lockTextOf(m.frame)}
                    onChoose={chooseFrame}
                    onPreview={() => setPreview({ type: "frame", id: m.frame!.id })}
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

      {preview && (
        <PreviewDialog
          target={preview}
          collection={collection}
          me={{ name: user.displayName, avatar: user.avatar, banner: equippedBanner, frame: equippedFrame, badge: equippedBadge }}
          busy={loading}
          onUse={useFromPreview}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}
