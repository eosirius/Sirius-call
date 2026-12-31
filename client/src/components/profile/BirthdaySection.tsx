import { useEffect, useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { getMyBirthday, saveMyBirthday } from "../../lib/api";
import { daysInMonth, MONTH_NAMES, validBirthday, type Birthday } from "../../lib/birthday";
import { FormError } from "../auth/Field";
import { Notice, PrimaryButton, SecondaryButton } from "../account/controls";

const SELECT = "rounded-lg bg-surface-800 px-3 py-2 text-sm text-gray-100 outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60";

/** Aniversário: só dia e mês (nunca o ano). Quem está nas suas constelações vê um 🎂 no dia. Só contas. */
export default function BirthdaySection() {
  const { loading, error, run } = useAsyncAction();
  const [saved, setSaved] = useState<Birthday | null>(null);
  const [day, setDay] = useState(0);
  const [month, setMonth] = useState(0);
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let alive = true;
    getMyBirthday()
      .then((r) => {
        if (!alive) return;
        const birthday = validBirthday(r.birthday);
        setSaved(birthday);
        setDay(birthday?.day ?? 0);
        setMonth(birthday?.month ?? 0);
        setReady(true);
      })
      .catch(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const chosen = validBirthday({ day, month });
  const dirty = chosen !== null && (saved === null || saved.day !== chosen.day || saved.month !== chosen.month);

  function changeMonth(next: number) {
    setMonth(next);
    // Trocar de mês não deixa um dia que não existe (31 de abril): volta ao último dia do mês.
    if (next > 0 && day > daysInMonth(next)) setDay(daysInMonth(next));
    setDone(false);
  }

  function submit(value: Birthday | null) {
    setDone(false);
    void run(async () => {
      const r = await saveMyBirthday(value);
      const birthday = validBirthday(r.birthday);
      setSaved(birthday);
      setDay(birthday?.day ?? 0);
      setMonth(birthday?.month ?? 0);
      setDone(true);
    }, "Não foi possível salvar o aniversário.");
  }

  return (
    <section aria-labelledby="birthday-title" className="space-y-2">
      <h3 id="birthday-title" className="text-xs font-semibold uppercase text-gray-400">
        Aniversário
      </h3>
      <p className="text-sm text-gray-300">Só o dia e o mês, nunca o ano. No dia, um 🎂 aparece ao lado do seu nome para quem está nas suas constelações.</p>
      {done && !error && <Notice>{saved ? "Salvo." : "Aniversário removido."}</Notice>}
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty && !loading && chosen) submit(chosen);
        }}
      >
        <label>
          <span className="sr-only">Dia</span>
          <select value={day} disabled={!ready || loading} onChange={(e) => (setDay(Number(e.target.value)), setDone(false))} className={SELECT}>
            <option value={0}>Dia</option>
            {Array.from({ length: month > 0 ? daysInMonth(month) : 31 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Mês</span>
          <select value={month} disabled={!ready || loading} onChange={(e) => changeMonth(Number(e.target.value))} className={SELECT}>
            <option value={0}>Mês</option>
            {MONTH_NAMES.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <PrimaryButton type="submit" disabled={!dirty || loading || !ready}>
          {loading ? "Aguarde..." : "Salvar"}
        </PrimaryButton>
        {saved && (
          <SecondaryButton disabled={loading} onClick={() => submit(null)}>
            Remover
          </SecondaryButton>
        )}
      </form>
      <FormError message={error} />
    </section>
  );
}
