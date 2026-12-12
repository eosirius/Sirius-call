import { useState } from "react";
import { accountIdOfIdentity, useVoicePref } from "../../lib/voice/prefs";
import { SpeakerIcon } from "../icons";
import VoiceMenu from "./VoiceMenu";

interface VoiceButtonProps {
  identity: string;
  name: string;
  /** "tile": aparece ao passar o mouse (sempre visível no toque); "row": fixo e pequeno na lista. */
  variant: "tile" | "row";
}

/** O botãozinho (alto-falante) que abre os controles de voz de uma pessoa. Não aparece para você mesmo. */
export default function VoiceButton({ identity, name, variant }: VoiceButtonProps) {
  const [open, setOpen] = useState(false);
  const pref = useVoicePref(accountIdOfIdentity(identity));
  const changed = pref.muted || pref.volume !== 1;
  const label = pref.muted ? `Voz de ${name} (mutada para você)` : changed ? `Voz de ${name} (${Math.round(pref.volume * 100)}%)` : `Volume e mudo de ${name}`;

  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className={
          variant === "tile"
            ? `absolute left-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-surface-900/70 outline-none transition-opacity duration-150 hover:bg-surface-900 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent [@media(hover:none)]:opacity-100 ${
                changed ? "opacity-100" : "opacity-0 group-hover/tile:opacity-100"
              } ${pref.muted ? "text-red-400" : changed ? "text-accent" : "text-ink"}`
            : `relative flex h-6 w-6 shrink-0 items-center justify-center rounded transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent ${
                pref.muted ? "text-red-400" : changed ? "text-accent" : "text-gray-400 hover:text-ink"
              }`
        }
      >
        <SpeakerIcon className="h-4 w-4" />
        {pref.muted && <span aria-hidden="true" className="pointer-events-none absolute h-0.5 w-5 rotate-45 rounded bg-red-400" />}
      </button>
      {open && <VoiceMenu identity={identity} name={name} onClose={() => setOpen(false)} />}
    </>
  );
}
