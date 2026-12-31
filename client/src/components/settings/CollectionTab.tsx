import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAchievements } from "../../hooks/useAchievements";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { useAuth } from "../../hooks/useAuth";
import { useCollection } from "../../hooks/useCollection";
import { useRareStickers } from "../../hooks/useRareStickers";
import { useSettings } from "../../hooks/useSettings";
import { setPresetAvatar, type Achievement, type BannerState, type Collection, type FrameState, type RareStickerState, type Reward, type SoundState } from "../../lib/api";
import { badgeInfo, parseBadge } from "../../lib/badges/catalog";
import { bannerInfo, bannerMilestone, daysLeftText, milestoneProgress, parseBanner } from "../../lib/banners/catalog";
import {
  buildMilestones,
  labelOf,
  deadlineText,
  formatDuration,
  groupAchievements,
  progressFraction,
  progressText,
  STATUS_LABEL,
} from "../../lib/collection";
import { frameInfo, parseFrame } from "../../lib/frames/catalog";
import { HEROES } from "../../lib/avatars/heroes";
import { EARNED_SOUND_LIST } from "../../lib/soundboard/catalog";
import { playBoardSound } from "../../lib/soundboard/engine";
import { soundProgress } from "../../lib/soundboard/hints";
import { getBoardSettings } from "../../lib/soundboard/settings";
import { RARE_STICKERS } from "../../lib/stickers/catalog";
import { BASIC_THEMES, THEMES, type ThemeId } from "../../lib/theme/themes";
import Avatar from "../Avatar";
import Badge from "../Badge";
import Banner from "../Banner";
import { CheckIcon, ExpandIcon, LockIcon } from "../icons";
import StickerArt from "../stickers/StickerArt";
import PreviewDialog, { type PreviewTarget } from "./PreviewDialog";
import ThemePreview from "./ThemePreview";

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
      className={`absolute flex h-5 w-5 items-center justify-center rounded-full bg-surface-900/80 text-gray-200 outline-none transition hover:bg-surface-900 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent ${className}`}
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
        <Banner banner={id} className="h-full w-full" lazy />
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
        {reward.type === "banner" && <Banner banner={reward.id} className="h-full w-full" lazy />}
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
  isNew = false,
}: {
  a: Achievement;
  now: number;
  avatar: string | null | undefined;
  name: string;
  onPreview: (t: PreviewTarget) => void;
  /** Ganha e ainda não vista: mostra o selo "Novo". */
  isNew?: boolean;
}) {
  const deadline = deadlineText(a, now);
  const fraction = progressFraction(a);
  const dim = a.status === "expired" && !a.unlocked;
  return (
    <li className={`rounded-lg bg-surface-800 p-3 ${dim ? "opacity-70" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-sm font-semibold">
          {a.name}
          {isNew && <span className="ml-2 rounded-full bg-accent px-1.5 py-px align-middle text-[10px] font-bold leading-none text-surface-900">Novo</span>}
        </p>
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
        {/* Os sons do soundboard têm a própria categoria (Sons); aqui só os itens com prévia. */}
        {a.rewards
          .filter((r): r is Reward & { type: "banner" | "frame" | "badge" } => r.type !== "sound")
          .map((r) => (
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

function dayCount(n: number): string {
  return `${n} ${n === 1 ? "dia" : "dias"}`;
}

function StatsCard({ collection }: { collection: Collection }) {
  const s = collection.stats;
  const items = [
    { label: "Em chamada", value: formatDuration(s.callSeconds) },
    { label: "Transmitindo", value: formatDuration(s.streamSeconds) },
    { label: "Assistindo", value: formatDuration(s.watchSeconds) },
    { label: "Mensagens", value: s.messages.toLocaleString("pt-BR") },
    { label: "Dias de uso", value: String(s.activeDays) },
    { label: "Dias seguidos", value: dayCount(s.streak ?? 0) },
    { label: "Melhor sequência", value: dayCount(Math.max(s.bestStreak ?? 0, s.streak ?? 0)) },
  ];
  return (
    <section aria-label="Sua atividade" className="rounded-lg bg-surface-800 p-3">
      <h4 className="text-xs font-semibold uppercase text-gray-400">Sua atividade</h4>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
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

type Category = "resumo" | "conquistas" | "temas" | "banners" | "molduras" | "avatares" | "selos" | "figurinhas" | "sons";

/** Uma categoria da Coleção: o cabeçalho (título, descrição e quantos já abriram) e o conteúdo, num bloco só dela. */
function CategoryBlock({ id, title, hint, count, children }: { id: Category; title: string; hint: string; count?: string; children: ReactNode }) {
  return (
    <section id={`col-${id}`} aria-labelledby={`col-${id}-title`} className="space-y-3">
      <header className="rounded-xl bg-surface-800 px-4 py-3">
        <div className="flex items-baseline justify-between gap-3">
          <h4 id={`col-${id}-title`} className="text-base font-semibold">
            {title}
          </h4>
          {count && <span className="shrink-0 rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-accent">{count}</span>}
        </div>
        <p className="mt-1 text-xs text-gray-400">{hint}</p>
      </header>
      {children}
    </section>
  );
}

const dangerButton =
  "rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium text-red-300 outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50";
const useButton =
  "rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink disabled:cursor-not-allowed disabled:opacity-50";
const inUseTag = "rounded bg-accent/15 px-1.5 py-0.5 text-[11px] font-semibold text-accent";

/** Temas: os três principais e as cores básicas, com a prévia e o botão de usar. Todos já estão abertos. */
function ThemesCategory() {
  const { theme, setTheme } = useSettings();
  const card = (id: ThemeId, name: string, description: string) => {
    const active = theme === id;
    return (
      <li key={id} className={`rounded-xl bg-surface-800 p-2 ${active ? "ring-2 ring-accent" : ""}`}>
        <ThemePreview theme={id} compact />
        <div className="flex items-center gap-2 px-1.5 pb-1 pt-2">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-sm font-semibold">
              {name}
              {active && <span className={inUseTag}>Em uso</span>}
            </p>
            <p className="truncate text-xs text-gray-400">{description}</p>
          </div>
          {!active && (
            <button type="button" onClick={() => setTheme(id)} aria-label={`Usar o tema ${name}`} className={useButton}>
              Usar
            </button>
          )}
        </div>
      </li>
    );
  };
  return (
    <CategoryBlock
      id="temas"
      title="Temas"
      hint="As cores do app inteiro. Todos os temas já estão abertos para você; a escolha fica salva neste navegador (ou app)."
      count={`${THEMES.length + BASIC_THEMES.length} abertos`}
    >
      <h5 className="text-xs font-semibold uppercase text-gray-400">Temas principais</h5>
      <ul className="ui-still grid gap-3 sm:grid-cols-2">{THEMES.map((t) => card(t.id, t.name, t.description))}</ul>
      <h5 className="pt-1 text-xs font-semibold uppercase text-gray-400">Cores básicas</h5>
      <ul className="ui-still grid gap-3 sm:grid-cols-2">{BASIC_THEMES.map((t) => card(t.id, t.name, t.description))}</ul>
    </CategoryBlock>
  );
}

/** Quanto falta para uma conquista (o texto que explica um item trancado). */
function achievementName(collection: Collection, id: string): string {
  return collection.achievements.find((a) => a.id === id)?.name ?? id;
}

function AvatarsCategory({ collection, equipped, busy, onChoose }: { collection: Collection; equipped: string | null | undefined; busy: boolean; onChoose: (id: string) => void }) {
  const rules = new Map(collection.avatars.map((r) => [r.id, r]));
  const open = collection.avatars.filter((r) => r.unlocked).length;
  return (
    <CategoryBlock
      id="avatares"
      title="Avatares"
      hint="Seis avatares de personagem que só abrem com conquistas. Toque em Usar para trocar o seu avatar na hora. Os bonecos de Órion e a sua foto continuam em Perfil."
      count={`${open} de ${collection.avatars.length}`}
    >
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {HEROES.map((hero) => {
          const rule = rules.get(hero.id);
          const unlocked = rule?.unlocked === true;
          const using = equipped === `p:${hero.id}`;
          let how = "Conquista";
          if (rule) {
            how =
              rule.requires.length === 1
                ? `Conquista: ${achievementName(collection, rule.requires[0])}`
                : `Todas as conquistas de uso (${rule.requires.filter((r) => collection.achievements.find((a) => a.id === r)?.unlocked).length} de ${rule.requires.length})`;
          }
          return (
            <li key={hero.id} className={`flex flex-col items-center rounded-xl bg-surface-800 p-3 text-center ${using ? "ring-2 ring-accent" : ""}`}>
              <span className="relative">
                <img
                  src={hero.image}
                  alt=""
                  draggable={false}
                  className={`h-20 w-20 rounded-full object-cover ${unlocked ? "" : "opacity-40 grayscale"}`}
                />
                {!unlocked && (
                  <span className="absolute inset-0 flex items-center justify-center text-ink">
                    <LockIcon className="h-6 w-6" />
                  </span>
                )}
              </span>
              <p className="mt-2 text-sm font-semibold leading-tight">{hero.name}</p>
              <p className="mt-0.5 line-clamp-2 text-xs text-gray-400">{unlocked ? hero.blurb : how}</p>
              <div className="mt-2 min-h-[1.75rem]">
                {using ? (
                  <span className={inUseTag}>Em uso</span>
                ) : unlocked ? (
                  <button type="button" disabled={busy} onClick={() => onChoose(hero.id)} aria-label={`Usar o avatar ${hero.name}`} className={useButton}>
                    Usar
                  </button>
                ) : (
                  <span className="text-[11px] text-gray-400">Bloqueado</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </CategoryBlock>
  );
}

function SoundsCategory({ sounds }: { sounds: SoundState[] }) {
  const byId = new Map(sounds.map((sound) => [sound.id, sound]));
  const open = sounds.filter((sound) => sound.unlocked).length;
  return (
    <CategoryBlock
      id="sons"
      title="Sons"
      hint="Sons do soundboard da chamada que se abrem com conquistas fáceis (mandar mensagens, ficar um tempo em chamada, voltar em outros dias...). Cada som aberto aparece na bandeja de reações da chamada; ouvir os sons dos outros é livre."
      count={`${open} de ${EARNED_SOUND_LIST.length}`}
    >
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {EARNED_SOUND_LIST.map((info) => {
          const state = byId.get(info.id);
          const unlocked = state?.unlocked === true;
          const a = state?.achievement;
          const fraction = a && a.target > 0 ? Math.min(1, a.progress / a.target) : 0;
          return (
            <li key={info.id} className="flex items-start gap-3 rounded-xl bg-surface-800 p-3">
              <span className={`text-2xl leading-none ${unlocked ? "" : "opacity-35 grayscale"}`} aria-hidden="true">
                {info.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{info.label}</p>
                {unlocked ? (
                  <p className="text-xs text-speaking">Conquistado: {a?.name}</p>
                ) : (
                  <>
                    <p className="text-xs text-gray-400">{a ? `${a.name}: ${a.description}` : "Abre com uma conquista."}</p>
                    {a && (
                      <>
                        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-600" aria-hidden="true">
                          <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round(fraction * 100)}%` }} />
                        </span>
                        <p className="mt-0.5 text-[11px] text-gray-400">{soundProgress(a.metric, a.progress, a.target)}</p>
                      </>
                    )}
                  </>
                )}
              </div>
              {unlocked && (
                <button
                  type="button"
                  onClick={() => playBoardSound(info.id, getBoardSettings().volume)}
                  aria-label={`Ouvir ${info.label}`}
                  className="shrink-0 rounded-lg bg-surface-700 px-2.5 py-1 text-xs font-semibold text-ink outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Ouvir
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </CategoryBlock>
  );
}

const TIER_LABEL = { 1: "Rara", 2: "Rara dourada", 3: "Lendária" } as const;

function StickersCategory({ rare, error, reload }: { rare: RareStickerState[] | null; error: string | null; reload: () => void }) {
  const byId = new Map((rare ?? []).map((r) => [`r:${r.id}`, r]));
  const open = (rare ?? []).filter((r) => r.unlocked).length;
  return (
    <CategoryBlock
      id="figurinhas"
      title="Figurinhas"
      hint="Figurinhas raras do chat, uma para cada conquista. Quem ganha a conquista pode mandar a figurinha em qualquer conversa; as lendárias brilham mais. As figurinhas livres ficam no seletor do chat."
      count={rare ? `${open} de ${rare.length}` : undefined}
    >
      {error ? (
        <p role="alert" className="rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {error}{" "}
          <button type="button" onClick={reload} className="underline">
            Tentar de novo
          </button>
        </p>
      ) : !rare ? (
        <p className="text-sm text-gray-400">Carregando as figurinhas...</p>
      ) : (
        <ul className="ui-still grid grid-cols-2 gap-3 sm:grid-cols-3">
          {RARE_STICKERS.map((info) => {
            const state = byId.get(info.id);
            const unlocked = state?.unlocked === true;
            const missing = state?.requires.find((r) => !r.unlocked);
            return (
              <li key={info.id} className="flex flex-col items-center rounded-xl bg-surface-800 p-3 text-center">
                <StickerArt id={info.id} locked={!unlocked} className="h-28 w-28" />
                <p className="mt-1 text-sm font-semibold leading-tight">{info.name}</p>
                <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-300">{TIER_LABEL[info.tier]}</p>
                {unlocked ? (
                  <p className="mt-1 text-xs text-speaking">Conquistada</p>
                ) : (
                  <div className="mt-1 w-full">
                    <p className="line-clamp-2 text-xs text-gray-400">{missing ? `${missing.name}: ${missing.description}` : info.context}</p>
                    {missing && (
                      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-600" aria-hidden="true">
                        <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round((missing.progress / missing.target) * 100)}%` }} />
                      </span>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </CategoryBlock>
  );
}

/**
 * Aba "Coleção": tudo o que a conta conquistou, separado por categoria (Resumo, Conquistas, Temas, Banners, Molduras,
 * Avatares, Selos e Figurinhas). Uma categoria por vez, escolhida na faixa do alto, cada uma com o seu cabeçalho e a
 * contagem de itens abertos. Os prêmios abrem sozinhos, sem pedir nada; aqui dá para ver e escolher o que usar.
 */
export default function CollectionTab() {
  const { state, setBanner, setFrame, setBadge, setAvatar } = useAuth();
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const [category, setCategory] = useState<Category>("resumo");
  const { loading, error, run } = useAsyncAction();
  const isAccount = state.status === "authenticated" && state.user.kind === "user";
  const data = useCollection(isAccount);
  const stickers = useRareStickers(isAccount);

  // Selo "Novo": as conquistas ganhas e ainda não vistas ficam marcadas enquanto esta aba estiver aberta; abrir a categoria
  // Conquistas as marca como vistas no servidor (o selo da engrenagem e da aba some).
  const { unseen, markSeen } = useAchievements();
  const freshRef = useRef<Set<string>>(new Set());
  for (const id of unseen) freshRef.current.add(id);
  for (const id of data.collection?.unseenAchievements ?? []) freshRef.current.add(id);
  useEffect(() => {
    if (category === "conquistas" && unseen.length > 0) markSeen();
  }, [category, unseen.length, markSeen]);
  // Ganhou uma conquista com esta aba aberta: recarrega para ela aparecer como conquistada.
  const previousUnseen = useRef(unseen.length);
  const { reload: reloadCollection } = data;
  useEffect(() => {
    if (unseen.length > previousUnseen.current) reloadCollection();
    previousUnseen.current = unseen.length;
  }, [unseen.length, reloadCollection]);

  if (state.status !== "authenticated") return null;
  const { user } = state;

  if (!isAccount) {
    return (
      <p className="text-sm text-gray-300">
        A Coleção é das contas: banners, molduras, avatares, selos e figurinhas se desbloqueiam com o tempo de conta (3 e 7 dias e
        depois um por mês, até 1 ano) e com conquistas de uso e de temporada. Crie uma conta para começar a sua.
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
  const timeBanners = collection.banners.items.filter((i) => i.kind === "reward");
  const achievementBanners = collection.banners.items.filter((i) => i.kind === "achievement");
  const timeFrames = collection.frames.items.filter((i) => i.kind === "time");
  const achievementFrames = collection.frames.items.filter((i) => i.kind === "achievement");
  const bannersOpen = [...timeBanners, ...achievementBanners].filter((i) => i.unlocked).length;
  const bannersTotal = timeBanners.length + achievementBanners.length;
  const framesOpen = collection.frames.items.filter((i) => i.unlocked).length;

  // O próximo marco: o primeiro que ainda tem algo trancado.
  const nextIndex = milestones.findIndex((m) => (m.banner && !m.banner.unlocked) || (m.frame && !m.frame.unlocked));
  const next = nextIndex >= 0 ? milestones[nextIndex] : null;
  const previousDays = nextIndex > 0 ? milestones[nextIndex - 1].days : 0;
  const progress = next ? milestoneProgress(collection.ageDays, previousDays, next.days) : 1;
  const daysLeft = next ? Math.max(0, next.days - collection.ageDays) : 0;

  const equippedBanner = collection.banners.banner;
  const equippedFrame = collection.frames.frame;
  const equippedBadge = collection.badges.badge;

  function chooseBanner(id: string | null) {
    void run(async () => setBanner(await data.chooseBanner(id)), "Não foi possível trocar o banner.");
  }
  function chooseFrame(id: string | null) {
    void run(async () => setFrame(await data.chooseFrame(id)), "Não foi possível trocar a moldura.");
  }
  function chooseBadge(id: string | null) {
    void run(async () => setBadge(await data.chooseBadge(id)), "Não foi possível trocar o selo.");
  }
  function chooseAvatar(id: string) {
    void run(async () => setAvatar(await setPresetAvatar(id)), "Não foi possível trocar o avatar.");
  }
  /** O botão "Usar no perfil" / "Tirar do perfil" da prévia. */
  function useFromPreview(target: PreviewTarget, equipped: boolean) {
    const nextId = equipped ? null : target.id;
    if (target.type === "banner") chooseBanner(nextId);
    else if (target.type === "frame") chooseFrame(nextId);
    else chooseBadge(nextId);
  }

  /** O texto da etiqueta de bloqueio de um item: dias de conta que faltam ou "conquista". */
  const lockTextOf = (item: BannerState | FrameState): string => {
    if (item.daysLeft > 0) return daysLeftText(item.daysLeft);
    return "conquista";
  };
  const groups = groupAchievements(collection.achievements);
  const unlockedAchievements = collection.achievements.filter((a) => a.unlocked).length;
  const avatarsOpen = collection.avatars.filter((r) => r.unlocked).length;
  const badgesOpen = collection.badges.items.filter((i) => i.unlocked).length;
  const stickersOpen = (stickers.rare ?? []).filter((r) => r.unlocked).length;
  const soundsOpen = (collection.sounds ?? []).filter((sound) => sound.unlocked).length;
  const themeCount = THEMES.length + BASIC_THEMES.length;

  const categories: { id: Category; label: string; count: string }[] = [
    { id: "resumo", label: "Resumo", count: "" },
    { id: "conquistas", label: "Conquistas", count: `${unlockedAchievements}/${collection.achievements.length}` },
    { id: "temas", label: "Temas", count: `${themeCount}/${themeCount}` },
    { id: "banners", label: "Banners", count: `${bannersOpen}/${bannersTotal}` },
    { id: "molduras", label: "Molduras", count: `${framesOpen}/${collection.frames.items.length}` },
    { id: "avatares", label: "Avatares", count: `${avatarsOpen}/${collection.avatars.length}` },
    { id: "selos", label: "Selos", count: `${badgesOpen}/${collection.badges.items.length}` },
    { id: "figurinhas", label: "Figurinhas", count: stickers.rare ? `${stickersOpen}/${stickers.rare.length}` : "" },
    { id: "sons", label: "Sons", count: `${soundsOpen}/${EARNED_SOUND_LIST.length}` },
  ];

  const bannerCaption = (item: BannerState): string => {
    const id = parseBanner(item.id);
    if (!id) return "";
    const info = bannerInfo(id);
    return item.kind === "reward" ? `${info.name} · ${bannerMilestone(info)}${info.animated ? " · com movimento" : ""}` : `${info.name} · conquista`;
  };
  const frameCaption = (item: FrameState): string => {
    const id = parseFrame(item.id);
    if (!id) return "";
    const info = frameInfo(id);
    return item.kind === "time" ? `${info.name} · ${labelOf(item.requiredDays)}${info.animated ? "" : " (parada)"}` : `${info.name} · conquista`;
  };

  return (
    <div className="space-y-5">
      <nav aria-label="Categorias da coleção">
        <div role="tablist" aria-label="Categorias da coleção" className="flex flex-wrap gap-1.5">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              id={`col-tab-${c.id}`}
              aria-selected={category === c.id}
              aria-controls={`col-${c.id}`}
              onClick={() => setCategory(c.id)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
                category === c.id ? "bg-accent font-semibold text-surface-900" : "bg-surface-800 text-gray-200 hover:bg-surface-600"
              }`}
            >
              {c.label}
              {c.id === "conquistas" && unseen.length > 0 && category !== "conquistas" && (
                <span className="rounded-full bg-red-500 px-1.5 py-px text-[10px] font-bold leading-none text-white">Novo</span>
              )}
              {c.count && (
                <span className={`rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${category === c.id ? "bg-surface-900/20" : "bg-surface-600 text-gray-300"}`}>{c.count}</span>
              )}
            </button>
          ))}
        </div>
      </nav>

      {category === "resumo" && (
        <CategoryBlock id="resumo" title="Resumo" hint="O que você já abriu em cada categoria. Toque numa delas para ver os itens.">
          <div className="rounded-xl bg-surface-800 p-3">
            <p className="text-sm text-gray-300">{ageText(collection.ageDays)}</p>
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
              <p className="mt-2 text-sm text-accent">Você abriu tudo por tempo de conta. Obrigado por viajar com a gente!</p>
            )}
          </div>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {categories
              .filter((c) => c.id !== "resumo")
              .map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className="w-full rounded-xl bg-surface-800 px-3 py-2.5 text-left outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span className="block text-xs text-gray-400">{c.label}</span>
                    <span className="block text-lg font-semibold tabular-nums">{c.count || "..."}</span>
                  </button>
                </li>
              ))}
          </ul>
          <StatsCard collection={collection} />
        </CategoryBlock>
      )}

      {category === "conquistas" && (
        <CategoryBlock
          id="conquistas"
          title="Conquistas"
          hint="Metas de uso (chamada, transmissões, mensagens, dias) e eventos de temporada. Cada uma entrega banner, moldura, selo, avatar ou figurinha. Toque numa recompensa para ver a prévia, mesmo antes de conquistar. Quem conquista, guarda para sempre."
          count={`${unlockedAchievements} de ${collection.achievements.length}`}
        >
          {groups.season.length > 0 && (
            <>
              <h5 className="text-xs font-semibold text-amber-300">Temporada e eventos (têm prazo)</h5>
              <ul className="ui-still space-y-2">
                {groups.season.map((a) => (
                  <AchievementCard key={a.id} a={a} now={collection.now} avatar={user.avatar} name={user.displayName} onPreview={setPreview} isNew={freshRef.current.has(a.id)} />
                ))}
              </ul>
            </>
          )}
          <h5 className="pt-1 text-xs font-semibold text-gray-300">Metas de uso (sem prazo)</h5>
          <ul className="ui-still space-y-2">
            {groups.usage.map((a) => (
              <AchievementCard key={a.id} a={a} now={collection.now} avatar={user.avatar} name={user.displayName} onPreview={setPreview} isNew={freshRef.current.has(a.id)} />
            ))}
          </ul>
        </CategoryBlock>
      )}

      {category === "temas" && <ThemesCategory />}

      {category === "banners" && (
        <CategoryBlock
          id="banners"
          title="Banners"
          hint="O fundo do seu cartão de perfil. Abrem sozinhos com o tempo de conta (3 e 7 dias e depois um por mês, até 1 ano; os de mês têm movimento) e com conquistas. Toque num aberto para usar, e de novo para tirar. O botão de ampliar mostra a prévia."
          count={`${bannersOpen} de ${bannersTotal}`}
        >
          <h5 className="text-xs font-semibold uppercase text-gray-400">Por tempo de conta</h5>
          <ul className="ui-still grid gap-3 sm:grid-cols-2">
            {timeBanners.map((item) => (
              <li key={item.id}>
                <BannerThumb
                  item={item}
                  selected={equippedBanner === item.id}
                  disabled={loading}
                  lockText={lockTextOf(item)}
                  onChoose={chooseBanner}
                  onPreview={() => setPreview({ type: "banner", id: item.id })}
                />
                <p className="mt-1 truncate px-1 text-xs text-gray-400">{bannerCaption(item)}</p>
              </li>
            ))}
          </ul>
          {achievementBanners.length > 0 && (
            <>
              <h5 className="pt-1 text-xs font-semibold uppercase text-gray-400">Por conquista</h5>
              <ul className="ui-still grid gap-3 sm:grid-cols-2">
                {achievementBanners.map((item) => (
                  <li key={item.id}>
                    <BannerThumb
                      item={item}
                      selected={equippedBanner === item.id}
                      disabled={loading}
                      lockText={lockTextOf(item)}
                      onChoose={chooseBanner}
                      onPreview={() => setPreview({ type: "banner", id: item.id })}
                    />
                    <p className="mt-1 truncate px-1 text-xs text-gray-400">{bannerCaption(item)}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
          <button type="button" disabled={loading || equippedBanner === null} onClick={() => chooseBanner(null)} className={dangerButton}>
            Tirar banner
          </button>
        </CategoryBlock>
      )}

      {category === "molduras" && (
        <CategoryBlock
          id="molduras"
          title="Molduras"
          hint="O aro em volta do seu avatar. A de 7 dias é estática; de 1 mês a 1 ano elas ganham movimento, cada vez mais raras. Toque numa aberta para usar, e de novo para tirar."
          count={`${framesOpen} de ${collection.frames.items.length}`}
        >
          <h5 className="text-xs font-semibold uppercase text-gray-400">Por tempo de conta</h5>
          <ul className="ui-still grid grid-cols-2 gap-3 sm:grid-cols-3">
            {timeFrames.map((item) => (
              <li key={item.id} className="flex flex-col items-center rounded-xl bg-surface-800 p-2.5 text-center">
                <FrameThumb
                  item={item}
                  selected={equippedFrame === item.id}
                  disabled={loading}
                  avatar={user.avatar}
                  name={user.displayName}
                  lockText={lockTextOf(item)}
                  onChoose={chooseFrame}
                  onPreview={() => setPreview({ type: "frame", id: item.id })}
                />
                <p className="mt-1.5 line-clamp-2 text-xs text-gray-400">{frameCaption(item)}</p>
              </li>
            ))}
          </ul>
          {achievementFrames.length > 0 && (
            <>
              <h5 className="pt-1 text-xs font-semibold uppercase text-gray-400">Por conquista</h5>
              <ul className="ui-still grid grid-cols-2 gap-3 sm:grid-cols-3">
                {achievementFrames.map((item) => (
                  <li key={item.id} className="flex flex-col items-center rounded-xl bg-surface-800 p-2.5 text-center">
                    <FrameThumb
                      item={item}
                      selected={equippedFrame === item.id}
                      disabled={loading}
                      avatar={user.avatar}
                      name={user.displayName}
                      lockText={lockTextOf(item)}
                      onChoose={chooseFrame}
                      onPreview={() => setPreview({ type: "frame", id: item.id })}
                    />
                    <p className="mt-1.5 line-clamp-2 text-xs text-gray-400">{frameCaption(item)}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
          <button type="button" disabled={loading || equippedFrame === null} onClick={() => chooseFrame(null)} className={dangerButton}>
            Tirar moldura
          </button>
        </CategoryBlock>
      )}

      {category === "avatares" && <AvatarsCategory collection={collection} equipped={user.avatar} busy={loading} onChoose={chooseAvatar} />}

      {category === "selos" && (
        <CategoryBlock
          id="selos"
          title="Selos"
          hint="Um selo aparece ao lado do seu nome no cartão de perfil, na lista de membros e no chat. Escolha um dos conquistados; toque de novo para tirar."
          count={`${badgesOpen} de ${collection.badges.items.length}`}
        >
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
          <button type="button" disabled={loading || equippedBadge === null} onClick={() => chooseBadge(null)} className={dangerButton}>
            Tirar selo
          </button>
        </CategoryBlock>
      )}

      {category === "figurinhas" && <StickersCategory rare={stickers.rare} error={stickers.error} reload={stickers.reload} />}

      {category === "sons" && <SoundsCategory sounds={collection.sounds ?? []} />}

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
