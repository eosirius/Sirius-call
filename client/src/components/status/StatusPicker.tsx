import { useEffect, useState } from "react";
import { useFriends } from "../../hooks/useFriends";
import type { Presence as PresenceMode } from "../../lib/api";
import { CUSTOM_STATUS_EMOJIS, CUSTOM_STATUS_DURATIONS, CUSTOM_STATUS_MAX } from "../../lib/customStatus";
import { DotShape, PRESENCE_LABEL } from "../friends/StatusDot";
import { CheckIcon, ChevronDownIcon } from "../icons";
import Presence from "../Presence";

/** Por quanto tempo o modo vale. `minutes` ausente = até a pessoa mudar. */
const DURATIONS: { minutes?: number; label: string }[] = [
  { minutes: 15, label: "Por 15 minutos" },
  { minutes: 60, label: "Por 1 hora" },
  { minutes: 180, label: "Por 3 horas" },
  { minutes: 480, label: "Por 8 horas" },
  { minutes: 1440, label: "Por 24 horas" },
  { label: "Até eu mudar" },
];

const MODES: { mode: PresenceMode; hint?: string }[] = [
  { mode: "online" },
  { mode: "idle" },
  { mode: "dnd", hint: "Você não receberá som nem aviso de mensagens" },
  { mode: "invisible", hint: "Você vai aparecer Offline" },
];

function untilText(until: number | null): string {
  if (until === null) return "";
  const date = new Date(until);
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return date.toDateString() === new Date().toDateString() ? `até ${time}` : `até ${date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${time}`;
}

interface StatusPickerProps {
  /** Para onde o menu abre: "up" (rodapé da barra lateral e dock) ou "down" (cabeçalho). */
  placement?: "up" | "down";
  align?: "left" | "right";
  /** "compact": só a bolinha e a seta. "label": mostra também o nome do modo. */
  variant?: "compact" | "label";
  className?: string;
}

/**
 * O menu de status (Disponível, Ausente, Não perturbar, Invisível). Ausente, Não perturbar e Invisível abrem uma lista de
 * durações (15 min, 1 h, 3 h, 8 h, 24 h ou até a pessoa mudar); passada a duração, o servidor volta a Disponível sozinho.
 * Só para contas: convidado não tem amigos nem status.
 */
export default function StatusPicker({ placement = "up", align = "left", variant = "compact", className = "" }: StatusPickerProps) {
  const friends = useFriends();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<PresenceMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [statusEmoji, setStatusEmoji] = useState<string | null>(null);
  const [statusMinutes, setStatusMinutes] = useState<number | undefined>(undefined);
  const savedStatus = friends.overview?.customStatus ?? null;
  const current: PresenceMode = friends.overview?.presence ?? "online";
  const until = friends.overview?.presenceUntil ?? null;

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (!friends.enabled) return null;

  function toggle() {
    setError(null);
    setExpanded(null);
    // Ao abrir, o campo começa com o status que já vale.
    if (!open) {
      setStatusText(savedStatus?.text ?? "");
      setStatusEmoji(savedStatus?.emoji ?? null);
      setStatusMinutes(undefined);
    }
    setOpen((o) => !o);
  }

  async function saveStatus(clear: boolean) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (clear) {
        await friends.setCustomStatus("", null);
        setStatusText("");
        setStatusEmoji(null);
      } else {
        await friends.setCustomStatus(statusText, statusEmoji, statusMinutes);
      }
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar o status.");
    } finally {
      setBusy(false);
    }
  }

  async function choose(mode: PresenceMode, minutes?: number) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await friends.setPresence(mode, minutes);
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível trocar o status.");
    } finally {
      setBusy(false);
    }
  }

  const up = placement === "up";
  const menuPosition = [
    up ? "bottom-full mb-2" : "top-full mt-2",
    align === "left" ? "left-0" : "right-0",
    up ? (align === "left" ? "origin-bottom-left" : "origin-bottom-right") : align === "left" ? "origin-top-left" : "origin-top-right",
  ].join(" ");

  return (
    <div className={`relative ${className}`}>
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Status: ${PRESENCE_LABEL[current]}. Mudar status`}
        title={`Status: ${PRESENCE_LABEL[current]}`}
        className={`flex items-center gap-1.5 rounded-full outline-none transition hover:bg-surface-700 focus-visible:ring-2 focus-visible:ring-accent ${
          variant === "label" ? "bg-surface-900/60 px-2.5 py-1.5 text-xs text-ink" : "h-9 px-2 text-gray-300"
        } ${open ? "bg-surface-700" : ""}`}
      >
        <DotShape kind={current} />
        {variant === "label" && <span>{PRESENCE_LABEL[current]}</span>}
        <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      <Presence show={open}>
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} aria-hidden="true" />
          <div role="menu" aria-label="Mudar status" className={`ui-pop-up absolute z-40 max-h-[80vh] w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl bg-surface-700 p-1.5 panel ${menuPosition}`}>
            {MODES.map(({ mode, hint }) => {
              const active = current === mode;
              const hasDurations = mode !== "online";
              const isOpen = expanded === mode;
              return (
                <div key={mode}>
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup={hasDurations ? "menu" : undefined}
                    aria-expanded={hasDurations ? isOpen : undefined}
                    disabled={busy}
                    onClick={() => (hasDurations ? setExpanded(isOpen ? null : mode) : void choose(mode))}
                    className="flex min-h-[2.75rem] w-full items-center gap-3 rounded-xl px-3 py-1.5 text-left text-sm outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-ink disabled:opacity-60"
                  >
                    <DotShape kind={mode} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{PRESENCE_LABEL[mode]}</span>
                      {(hint || (active && until !== null)) && (
                        <span className="block text-xs leading-tight text-gray-400">{active && until !== null ? `Ativo ${untilText(until)}` : hint}</span>
                      )}
                    </span>
                    {active && <CheckIcon className="h-4 w-4 shrink-0 text-accent" />}
                    {hasDurations && <ChevronDownIcon className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${isOpen ? "rotate-180" : "-rotate-90"}`} />}
                  </button>
                  {hasDurations && isOpen && (
                    <div role="group" aria-label={`Duração: ${PRESENCE_LABEL[mode]}`} className="mb-1 ml-9 mr-1 space-y-0.5 border-l border-surface-600 pl-2">
                      {DURATIONS.map((d) => (
                        <button
                          key={d.label}
                          type="button"
                          role="menuitem"
                          disabled={busy}
                          onClick={() => void choose(mode, d.minutes)}
                          className="flex min-h-[2.25rem] w-full items-center rounded-lg px-2.5 text-left text-sm text-gray-200 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-ink disabled:opacity-60"
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            <div role="group" aria-label="Status personalizado" className="mt-1 space-y-2 border-t border-surface-600/60 px-2 pb-1.5 pt-2.5">
              <label htmlFor="custom-status-text" className="block px-1 text-xs font-semibold text-gray-300">
                Status personalizado
              </label>
              <div className="flex items-center gap-1.5">
                <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-900/60 text-lg">
                  {statusEmoji ?? "💬"}
                </span>
                <input
                  id="custom-status-text"
                  type="text"
                  value={statusText}
                  maxLength={CUSTOM_STATUS_MAX}
                  onChange={(e) => setStatusText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void saveStatus(false);
                    }
                  }}
                  placeholder="O que você está fazendo?"
                  autoComplete="off"
                  className="h-9 min-w-0 flex-1 rounded-lg bg-surface-900/60 px-2.5 text-sm text-ink outline-none placeholder:text-gray-500 focus-visible:ring-2 focus-visible:ring-accent"
                />
              </div>
              <div role="radiogroup" aria-label="Emoji do status" className="flex flex-wrap gap-1 px-0.5">
                {CUSTOM_STATUS_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    role="radio"
                    aria-checked={statusEmoji === emoji}
                    onClick={() => setStatusEmoji(statusEmoji === emoji ? null : emoji)}
                    className={`h-8 w-8 rounded-lg text-base outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent ${statusEmoji === emoji ? "bg-surface-600 ring-1 ring-accent" : ""}`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Apagar o status depois de"
                  value={statusMinutes ?? ""}
                  onChange={(e) => setStatusMinutes(e.target.value === "" ? undefined : Number(e.target.value))}
                  className="h-9 min-w-0 flex-1 rounded-lg bg-surface-900/60 px-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {CUSTOM_STATUS_DURATIONS.map((d) => (
                    <option key={d.label} value={d.minutes ?? ""}>
                      {d.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy || (statusText.trim() === "" && statusEmoji === null)}
                  onClick={() => void saveStatus(false)}
                  className="h-9 rounded-lg bg-accent px-3 text-sm font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink disabled:opacity-50"
                >
                  Salvar
                </button>
              </div>
              {savedStatus && (
                <button type="button" disabled={busy} onClick={() => void saveStatus(true)} className="w-full rounded-lg px-2 py-1.5 text-left text-xs text-gray-300 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-ink">
                  Limpar status
                </button>
              )}
            </div>
            {error && (
              <p role="alert" className="px-3 py-2 text-xs text-red-400">
                {error}
              </p>
            )}
          </div>
        </>
      </Presence>
    </div>
  );
}
