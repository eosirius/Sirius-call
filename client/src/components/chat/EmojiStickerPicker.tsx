import { useMemo, useState } from "react";
import { useRareStickers } from "../../hooks/useRareStickers";
import type { RareStickerState } from "../../lib/api";
import { EMOJI_CATEGORIES, loadRecentEmojis, rememberEmoji, searchEmojis } from "../../lib/emoji/data";
import {
  FREE_PACKS,
  FREE_STICKERS,
  freeStickerId,
  HIGHLIGHT_NAMES,
  RARE_STICKERS,
  parseStickerId,
  rareInfo,
  stickerTitle,
  type FreePack,
} from "../../lib/stickers/catalog";
import { loadRecentStickers, rememberSticker } from "../../lib/stickers/recent";
import { LockIcon, SearchIcon, TrophyIcon } from "../icons";
import StickerArt from "../stickers/StickerArt";

type Tab = "emojis" | "stickers";
type Pack = "tudo" | "recentes" | "raras" | FreePack;

/** Figurinha livre atual (nem rara, nem id antigo): só essas ficam nos recentes. */
const isCurrentFree = (id: string): boolean => {
  const parsed = parseStickerId(id);
  return parsed?.kind === "free" && !parsed.legacy;
};

const TAB_KEY = "discord-lite:picker-tab";

function loadTab(): Tab {
  try {
    return window.localStorage.getItem(TAB_KEY) === "stickers" ? "stickers" : "emojis";
  } catch {
    return "emojis";
  }
}

interface EmojiStickerPickerProps {
  /** Pôs o emoji no texto (o seletor continua aberto, para escolher vários). */
  onEmoji: (emoji: string) => void;
  /** Manda a figurinha na hora (quem chama fecha o seletor). */
  onSticker: (id: string) => void;
  /** Enviando algo: as figurinhas esperam. */
  busy?: boolean;
}

export function EmojiPanel({ onEmoji }: { onEmoji: (emoji: string) => void }) {
  const [recent, setRecent] = useState<string[]>(loadRecentEmojis);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>(recent.length > 0 ? "recentes" : EMOJI_CATEGORIES[0].id);

  const results = useMemo(() => (query.trim() ? searchEmojis(query) : null), [query]);
  const shown = results ?? (category === "recentes" ? recent : (EMOJI_CATEGORIES.find((c) => c.id === category)?.items ?? []));

  function pick(emoji: string) {
    setRecent(rememberEmoji(emoji));
    onEmoji(emoji);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <label className="relative mx-2 mt-2 block">
        <span className="sr-only">Buscar emoji</span>
        <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar emoji (ex.: coração, fogo)"
          className="w-full rounded-lg bg-surface-800 py-1.5 pl-8 pr-2 text-sm text-gray-100 outline-none placeholder:text-gray-500 focus-visible:ring-2 focus-visible:ring-accent"
        />
      </label>
      {!results && (
        <div role="tablist" aria-label="Categorias de emoji" className="mx-2 mt-2 flex shrink-0 gap-0.5 overflow-x-auto pb-1">
          {recent.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={category === "recentes"}
              title="Usados há pouco"
              onClick={() => setCategory("recentes")}
              className={`shrink-0 rounded-lg px-2 py-1 text-base outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${category === "recentes" ? "bg-surface-600" : "hover:bg-surface-600/60"}`}
            >
              🕒
            </button>
          )}
          {EMOJI_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={category === c.id}
              title={c.name}
              onClick={() => setCategory(c.id)}
              className={`shrink-0 rounded-lg px-2 py-1 text-base outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${category === c.id ? "bg-surface-600" : "hover:bg-surface-600/60"}`}
            >
              {c.icon}
            </button>
          ))}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {shown.length === 0 ? (
          <p className="py-6 text-center text-sm text-gray-400">Nenhum emoji encontrado.</p>
        ) : (
          <ul className="grid grid-cols-8 gap-0.5">
            {shown.map((emoji) => (
              <li key={emoji}>
                <button
                  type="button"
                  onClick={() => pick(emoji)}
                  aria-label={emoji}
                  className="flex h-9 w-full items-center justify-center rounded-lg text-2xl leading-none outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {emoji}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function RareDetail({ id, state, busy, onSend }: { id: string; state: RareStickerState | undefined; busy: boolean; onSend: () => void }) {
  const info = rareInfo(id);
  if (!info) return null;
  const unlocked = state?.unlocked === true;
  return (
    <div className="shrink-0 border-t border-surface-600/60 bg-surface-800/60 p-2.5">
      <div className="flex items-center gap-2.5">
        <StickerArt id={id} locked={!unlocked} className="h-16 w-16 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-semibold">
            {info.name} <span className="ml-1 rounded-full bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">{info.tier === 3 ? "lendária" : "rara"}</span>
          </p>
          <p className="mt-0.5 text-xs text-gray-300">{info.scene}</p>
          <p className="mt-0.5 text-[11px] text-gray-400">{info.context}</p>
        </div>
      </div>
      {state && !unlocked && (
        <ul className="mt-1.5 space-y-1">
          {state.requires.map((r) => (
            <li key={r.id} className="text-xs">
              <span className={r.unlocked ? "text-emerald-300" : "text-gray-200"}>
                {r.unlocked ? "✓ " : ""}
                {r.name}: {r.description}
              </span>
              {!r.unlocked && (
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-600" aria-hidden="true">
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round((r.progress / r.target) * 100)}%` }} />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        disabled={!unlocked || busy}
        onClick={onSend}
        className="mt-2 w-full rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink disabled:cursor-not-allowed disabled:bg-surface-600 disabled:text-gray-400"
      >
        {unlocked ? "Enviar figurinha" : "Bloqueada: ganhe a conquista para usar"}
      </button>
    </div>
  );
}

function StickerPanel({ onSticker, busy }: { onSticker: (id: string) => void; busy: boolean }) {
  const [recent, setRecent] = useState<string[]>(() => loadRecentStickers(isCurrentFree));
  const [pack, setPack] = useState<Pack>(() => (recent.length > 0 ? "recentes" : "tudo"));
  const [hover, setHover] = useState<string | null>(null);
  const [selectedRare, setSelectedRare] = useState<string | null>(null);
  const { rare, error, reload } = useRareStickers(pack === "raras");
  const rareById = useMemo(() => new Map((rare ?? []).map((r) => [`r:${r.id}`, r])), [rare]);
  const unlockedCount = (rare ?? []).filter((r) => r.unlocked).length;

  const freeIds = useMemo(() => {
    if (pack === "raras") return [];
    if (pack === "recentes") return recent;
    if (pack === "tudo") {
      const first = new Set(HIGHLIGHT_NAMES);
      return [...HIGHLIGHT_NAMES, ...FREE_STICKERS.map((f) => f.name).filter((n) => !first.has(n))].map(freeStickerId);
    }
    return FREE_STICKERS.filter((f) => f.pack === pack).map((f) => freeStickerId(f.name));
  }, [pack, recent]);

  const chip = (selected: boolean) =>
    `flex h-10 shrink-0 items-center justify-center rounded-full outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${selected ? "bg-surface-600 ring-2 ring-accent" : "hover:bg-surface-600/60"}`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div role="tablist" aria-label="Pacotes de figurinhas" className="mx-2 mt-2 flex shrink-0 gap-0.5 overflow-x-auto pb-1">
        {recent.length > 0 && (
          <button type="button" role="tab" aria-selected={pack === "recentes"} title="Figurinhas que você usou por último" onClick={() => setPack("recentes")} className={`${chip(pack === "recentes")} px-2.5 text-xs font-semibold`}>
            🕘 Recentes
          </button>
        )}
        {FREE_PACKS.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={pack === p.id} onClick={() => setPack(p.id)} className={`${chip(pack === p.id)} px-2.5 text-xs font-semibold`}>
            {p.id === "tudo" ? "★ " : ""}
            {p.label}
          </button>
        ))}
        <button type="button" role="tab" aria-selected={pack === "raras"} title="Figurinhas raras (conquistas)" onClick={() => setPack("raras")} className={`${chip(pack === "raras")} gap-1 px-2.5 text-xs font-semibold text-amber-300`}>
          <TrophyIcon className="h-4 w-4" />
          Raras{rare ? ` ${unlockedCount}/${rare.length}` : ""}
        </button>
      </div>

      {pack === "raras" ? (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            {error ? (
              <div className="space-y-2 py-6 text-center text-sm">
                <p className="text-red-400">{error}</p>
                <button type="button" onClick={reload} className="rounded-lg bg-surface-600 px-3 py-1 text-gray-100 hover:bg-surface-600/70">
                  Tentar de novo
                </button>
              </div>
            ) : (
              <ul className="grid grid-cols-3 gap-1.5">
                {RARE_STICKERS.map((info) => {
                  const state = rareById.get(info.id);
                  const locked = !state?.unlocked;
                  return (
                    <li key={info.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedRare(info.id)}
                        aria-pressed={selectedRare === info.id}
                        aria-label={`${stickerTitle(info.id)}${locked ? " (bloqueada)" : ""}`}
                        className={`block w-full rounded-xl p-0.5 outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${selectedRare === info.id ? "bg-surface-600" : "hover:bg-surface-600/60"}`}
                      >
                        <StickerArt id={info.id} locked={locked} className="h-auto w-full" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {selectedRare ? (
            <RareDetail id={selectedRare} state={rareById.get(selectedRare)} busy={busy} onSend={() => onSticker(selectedRare)} />
          ) : (
            <p className="shrink-0 border-t border-surface-600/60 px-3 py-2 text-xs text-gray-400">
              <LockIcon className="mr-1 inline h-3.5 w-3.5" />
              Toque numa figurinha rara para ver como conquistar.
            </p>
          )}
        </>
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            <ul className="grid grid-cols-4 gap-1.5">
              {freeIds.map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setRecent(rememberSticker(id, isCurrentFree));
                      onSticker(id);
                    }}
                    onMouseEnter={() => setHover(id)}
                    onMouseLeave={() => setHover(null)}
                    onFocus={() => setHover(id)}
                    onBlur={() => setHover(null)}
                    aria-label={stickerTitle(id)}
                    title={stickerTitle(id)}
                    className="block w-full rounded-xl p-0.5 outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-wait disabled:opacity-60"
                  >
                    <StickerArt id={id} className="h-auto w-full" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <p className="shrink-0 truncate border-t border-surface-600/60 px-3 py-2 text-xs text-gray-400">
            {hover ? stickerTitle(hover) : `${freeIds.length} figurinhas: toque numa para enviar.`}
          </p>
        </>
      )}
    </div>
  );
}

/** O seletor de emojis e figurinhas: duas abas, como no Discord. Emoji entra no texto; figurinha vai direto para o chat. */
export default function EmojiStickerPicker({ onEmoji, onSticker, busy = false }: EmojiStickerPickerProps) {
  const [tab, setTab] = useState<Tab>(loadTab);

  function choose(next: Tab) {
    setTab(next);
    try {
      window.localStorage.setItem(TAB_KEY, next);
    } catch {
      // Só uma comodidade.
    }
  }

  const tabClass = (selected: boolean) =>
    `flex-1 rounded-lg px-3 py-1.5 text-sm font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${selected ? "bg-surface-600 text-ink" : "text-gray-400 hover:text-ink"}`;

  return (
    <div role="dialog" aria-label="Emojis e figurinhas" className="flex h-[min(27rem,75vh)] w-[min(24rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl bg-surface-700 panel">
      <div role="tablist" aria-label="Emojis ou figurinhas" className="flex shrink-0 gap-1 border-b border-surface-600/60 p-1.5">
        <button type="button" role="tab" aria-selected={tab === "emojis"} onClick={() => choose("emojis")} className={tabClass(tab === "emojis")}>
          Emojis
        </button>
        <button type="button" role="tab" aria-selected={tab === "stickers"} onClick={() => choose("stickers")} className={tabClass(tab === "stickers")}>
          Figurinhas
        </button>
      </div>
      {tab === "emojis" ? <EmojiPanel onEmoji={onEmoji} /> : <StickerPanel onSticker={onSticker} busy={busy} />}
    </div>
  );
}
