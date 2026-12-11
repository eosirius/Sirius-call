import { useEffect, useRef, useState } from "react";
import { prepareAvatarPhoto } from "../../lib/avatars/resize";
import type { IconChoice } from "../../lib/groups/iconChoice";
import { UNIVERSE, UNIVERSE_CATEGORIES } from "../../lib/groups/universe";
import GroupIcon from "./GroupIcon";

interface IconPickerProps {
  /** Para a prévia: o id e a foto atual da constelação (na criação, `groupId` é só uma semente para a figura padrão). */
  groupId: string;
  currentIcon: string | null;
  value: IconChoice;
  onChange: (choice: IconChoice) => void;
  /** Na edição há a opção de manter a foto que já está. */
  canKeep: boolean;
}

const smallButton =
  "rounded-lg bg-surface-600 px-3 py-1.5 text-sm font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-wait disabled:opacity-60";

/** A foto que a prévia mostra para cada escolha. */
function previewIcon(value: IconChoice, currentIcon: string | null): string | null {
  if (value.kind === "gallery") return `g:${value.id}`;
  if (value.kind === "none") return null;
  if (value.kind === "keep") return currentIcon;
  return null;
}

/**
 * Escolher a foto de uma constelação: uma ilustração da galeria do universo, uma foto do computador (recortada em quadrado e
 * reduzida aqui mesmo, antes de enviar) ou nenhuma. Só guarda a escolha: quem usa o seletor é que salva.
 */
export default function IconPicker({ groupId, currentIcon, value, onChange, canKeep }: IconPickerProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Libera o endereço temporário da prévia quando a foto é trocada ou o seletor fecha.
  const previewUrl = value.kind === "file" ? value.previewUrl : null;
  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const blob = await prepareAvatarPhoto(file);
      onChange({ kind: "file", blob, previewUrl: URL.createObjectURL(blob) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível usar essa imagem.");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        {value.kind === "file" ? (
          <img src={value.previewUrl} alt="Prévia da foto escolhida" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
        ) : (
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-surface-800 text-accent-hover">
            <GroupIcon groupId={groupId} icon={previewIcon(value, currentIcon)} glyphClassName="h-10 w-10" boxClassName="h-16 w-16" />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className={smallButton}>
            {busy ? "Preparando..." : "Enviar uma foto"}
          </button>
          {(value.kind !== "none" && (value.kind !== "keep" || currentIcon !== null)) && (
            <button type="button" disabled={busy} onClick={() => onChange({ kind: "none" })} className={smallButton}>
              Remover foto
            </button>
          )}
          {canKeep && value.kind !== "keep" && (
            <button type="button" disabled={busy} onClick={() => onChange({ kind: "keep" })} className={smallButton}>
              Manter a atual
            </button>
          )}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-label="Escolher uma foto do computador"
          onChange={(e) => void handleFile(e.target.files?.[0])}
        />
      </div>
      <p className="text-xs text-gray-400">A foto é recortada em quadrado a partir do centro e reduzida antes de enviar. Sem foto, a constelação usa a figura de estrelas.</p>

      {error && (
        <p role="alert" className="rounded bg-red-500/10 px-2 py-1 text-xs text-red-400">
          {error}
        </p>
      )}

      <div className="max-h-56 space-y-3 overflow-y-auto pr-1" role="group" aria-label="Galeria do universo">
        {UNIVERSE_CATEGORIES.map((category) => (
          <section key={category} aria-label={category}>
            <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-400">{category}</h4>
            <ul className="grid grid-cols-5 gap-2 sm:grid-cols-6">
              {UNIVERSE.filter((item) => item.category === category).map((item) => {
                const selected = value.kind === "gallery" && value.id === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      aria-label={item.name}
                      title={item.name}
                      onClick={() => onChange({ kind: "gallery", id: item.id })}
                      className={`block w-full rounded-xl outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
                        selected ? "ring-2 ring-accent" : "opacity-80 hover:opacity-100"
                      }`}
                    >
                      <GroupIcon groupId={groupId} icon={`g:${item.id}`} boxClassName="aspect-square w-full" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
