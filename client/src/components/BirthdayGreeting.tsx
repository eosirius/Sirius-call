import { useEffect, useState } from "react";
import { getMyBirthday } from "../lib/api";
import { dayKey, shouldGreet } from "../lib/birthday";

const KEY = "discord-lite:birthday-greeted";

function lastGreeted(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** No dia do seu aniversário, um parabéns discreto ao abrir o app (uma vez por dia, por aparelho). Só contas. */
export default function BirthdayGreeting({ name, isAccount }: { name: string; isAccount: boolean }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!isAccount) return undefined;
    let alive = true;
    getMyBirthday()
      .then((r) => {
        if (alive && shouldGreet(r.birthday, lastGreeted())) setShow(true);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [isAccount]);

  function dismiss() {
    setShow(false);
    try {
      localStorage.setItem(KEY, dayKey());
    } catch {
      // Sem armazenamento: o parabéns volta na próxima abertura, só isso.
    }
  }

  if (!show) return null;
  return (
    <div role="status" className="ui-drop fixed inset-x-0 top-4 z-[60] mx-auto flex w-fit max-w-[90vw] items-center gap-3 rounded-xl bg-surface-700 px-4 py-2.5 text-sm text-ink shadow-lg panel">
      <span className="text-xl leading-none" aria-hidden="true">
        🎂
      </span>
      <span className="min-w-0">
        Feliz aniversário, <strong className="break-words">{name}</strong>! A tripulação vê o 🎂 ao lado do seu nome hoje.
      </span>
      <button type="button" onClick={dismiss} className="shrink-0 rounded px-2 py-1 text-xs font-semibold text-accent outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent">
        Valeu!
      </button>
    </div>
  );
}
