import { useRef } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { useAuth } from "../../hooks/useAuth";
import { useBannerOverview } from "../../hooks/useBannerOverview";
import { useSettings } from "../../hooks/useSettings";
import { removeAvatar, setPresetAvatar, uploadAvatarPhoto } from "../../lib/api";
import { parseAvatar } from "../../lib/avatars/descriptor";
import { orionInfo } from "../../lib/avatars/orion";
import { prepareAvatarPhoto } from "../../lib/avatars/resize";
import AvatarPicker from "../profile/AvatarPicker";
import BannerPicker from "../profile/BannerPicker";
import ProfileCard from "../profile/ProfileCard";

const buttonClass =
  "rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent outline-none disabled:cursor-wait disabled:opacity-60";

/** Aba "Perfil": escolher um boneco de Órion, enviar uma foto (contas) ou remover o avatar. */
export default function ProfileTab() {
  const { state, setAvatar, setBanner } = useAuth();
  const { reduceBannerMotion, setReduceBannerMotion } = useSettings();
  const { loading, error, run } = useAsyncAction();
  const fileInput = useRef<HTMLInputElement>(null);
  const isAccount = state.status === "authenticated" && state.user.kind === "user";
  const banners = useBannerOverview(isAccount);

  if (state.status !== "authenticated") return null;
  const { user } = state;
  const isGuest = user.kind === "guest";
  const parsed = parseAvatar(user.avatar);

  function chooseStar(id: string) {
    void run(async () => setAvatar(await setPresetAvatar(id)), "Não foi possível trocar o avatar.");
  }

  function handleFile(file: File | undefined) {
    if (!file) return;
    void run(async () => {
      const photo = await prepareAvatarPhoto(file);
      setAvatar(await uploadAvatarPhoto(photo));
    }, "Não foi possível enviar a foto.");
  }

  function handleRemove() {
    void run(async () => setAvatar(await removeAvatar()), "Não foi possível remover o avatar.");
  }

  function chooseBanner(id: string | null) {
    void run(async () => setBanner(await banners.choose(id)), "Não foi possível trocar o banner.");
  }

  const current = parsed?.kind === "preset" ? orionInfo(parsed.id) : null;

  return (
    <div className="space-y-6">
      <section aria-label="Como seu perfil aparece">
        <ProfileCard
          name={user.displayName}
          avatar={user.avatar}
          banner={user.banner}
          subtitle={
            parsed?.kind === "photo" ? "Foto de perfil" : current ? `${current.name}: ${current.blurb}` : "Sem avatar: mostramos a inicial do seu nome."
          }
        />
      </section>

      <section aria-labelledby="orion-title" className="space-y-2">
        <h3 id="orion-title" className="text-xs font-semibold uppercase text-gray-400">
          Bonecos de Órion
        </h3>
        <p className="text-sm text-gray-300">Cada boneco representa uma estrela da constelação. Escolha o seu.</p>
        <AvatarPicker selected={parsed?.kind === "preset" ? parsed.id : null} onSelect={chooseStar} disabled={loading} />
      </section>

      <section aria-labelledby="photo-title" className="space-y-2">
        <h3 id="photo-title" className="text-xs font-semibold uppercase text-gray-400">
          Foto de perfil
        </h3>
        {isGuest ? (
          <p className="text-sm text-gray-300">
            Convidados usam os bonecos de Órion. Crie uma conta para enviar uma foto sua.
          </p>
        ) : (
          <>
            <p className="text-sm text-gray-300">
              Escolha uma imagem do seu computador. Ela é recortada em quadrado e reduzida aqui mesmo, antes de enviar, para
              ficar leve.
            </p>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                handleFile(e.target.files?.[0]);
                e.target.value = ""; // permite escolher o mesmo arquivo de novo
              }}
            />
            <button type="button" disabled={loading} onClick={() => fileInput.current?.click()} className={buttonClass}>
              {loading ? "Enviando..." : parsed?.kind === "photo" ? "Trocar foto" : "Enviar foto"}
            </button>
          </>
        )}
      </section>

      <section aria-labelledby="banner-title" className="space-y-2">
        <h3 id="banner-title" className="text-xs font-semibold uppercase text-gray-400">
          Banner do perfil
        </h3>
        {isGuest ? (
          <p className="text-sm text-gray-300">
            Banners são das contas: eles se desbloqueiam com o tempo (3 dias, 7 dias, 31 dias e de 1 a 7 anos). Crie uma conta para
            escolher o seu.
          </p>
        ) : banners.overview ? (
          <BannerPicker overview={banners.overview} disabled={loading} onChoose={chooseBanner} />
        ) : banners.loadError ? (
          <p role="alert" className="rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
            {banners.loadError}{" "}
            <button type="button" onClick={banners.reload} className="underline">
              Tentar de novo
            </button>
          </p>
        ) : (
          <p className="text-sm text-gray-400">Carregando banners...</p>
        )}

        <label className="flex cursor-pointer items-start gap-3 rounded border border-surface-600 px-2 py-2 hover:bg-surface-600">
          <input
            type="checkbox"
            className="mt-1"
            checked={reduceBannerMotion}
            onChange={(e) => setReduceBannerMotion(e.target.checked)}
          />
          <span>
            Reduzir animações dos banners
            <span className="block text-xs text-gray-400">
              Para o movimento dos banners de 1 a 7 anos (o seu e o dos outros) e deixa tudo estático. Fica salvo neste navegador. Se o
              seu sistema já pede menos movimento, eles ficam parados de qualquer jeito.
            </span>
          </span>
        </label>
      </section>

      <section className="space-y-2">
        <button type="button" disabled={loading || !parsed} onClick={handleRemove} className={`${buttonClass} text-red-300`}>
          Remover avatar
        </button>
        {error && (
          <p role="alert" className="rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}
