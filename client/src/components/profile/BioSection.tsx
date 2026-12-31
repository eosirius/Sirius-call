import { useEffect, useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { getMyBio, saveMyBio } from "../../lib/api";
import { FormError } from "../auth/Field";
import { Notice, PrimaryButton } from "../account/controls";

/** "Sobre mim": um texto curto que aparece no seu cartão para quem está nas mesmas constelações. Só contas. */
export default function BioSection() {
  const { loading, error, run } = useAsyncAction();
  const [saved, setSaved] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [max, setMax] = useState(190);
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let alive = true;
    getMyBio()
      .then((r) => {
        if (!alive) return;
        setSaved(r.bio);
        setText(r.bio ?? "");
        setMax(r.max);
        setReady(true);
      })
      .catch(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const dirty = text.trim() !== (saved ?? "");

  function submit() {
    setDone(false);
    void run(async () => {
      const r = await saveMyBio(text);
      setSaved(r.bio);
      setText(r.bio ?? "");
      setDone(true);
    }, "Não foi possível salvar o texto.");
  }

  return (
    <section aria-labelledby="bio-title" className="space-y-2">
      <h3 id="bio-title" className="text-xs font-semibold uppercase text-gray-400">
        Sobre mim
      </h3>
      <p className="text-sm text-gray-300">Uma frase sobre você. Aparece no cartão que se abre ao passar o mouse na lista de membros.</p>
      {done && !error && <Notice>Salvo.</Notice>}
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty && !loading) submit();
        }}
      >
        <label className="block">
          <span className="sr-only">Sobre mim</span>
          <textarea
            value={text}
            rows={3}
            maxLength={max}
            disabled={!ready || loading}
            onChange={(e) => {
              setText(e.target.value);
              setDone(false);
            }}
            placeholder="Ex.: jogo à noite, adoro Roblox e pizza."
            className="w-full resize-none rounded-lg bg-surface-800 px-3 py-2 text-sm text-gray-100 outline-none placeholder:text-gray-500 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
          />
        </label>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs tabular-nums text-gray-400">
            {[...text].length}/{max}
          </span>
          <PrimaryButton type="submit" disabled={!dirty || loading || !ready}>
            {loading ? "Aguarde..." : "Salvar"}
          </PrimaryButton>
        </div>
        <FormError message={error} />
      </form>
    </section>
  );
}
