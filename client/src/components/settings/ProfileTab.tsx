import { useMemo, useRef, useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { useAuth } from "../../hooks/useAuth";
import { useCollection } from "../../hooks/useCollection";
import { useSettings } from "../../hooks/useSettings";
import { removeAvatar, setPresetAvatar, uploadAvatarPhoto } from "../../lib/api";
import { parseAvatar } from "../../lib/avatars/descriptor";
import { presetInfo } from "../../lib/avatars/presets";
import { prepareAvatarPhoto, prepareBannerPhoto } from "../../lib/avatars/resize";
import { unlockHint } from "../../lib/collection";
import AvatarPicker, { type HeroRewards } from "../profile/AvatarPicker";
import BannerPicker from "../profile/BannerPicker";
import BioSection from "../profile/BioSection";
import BirthdaySection from "../profile/BirthdaySection";
import ProfileCard from "../profile/ProfileCard";
import PreviewDialog from "./PreviewDialog";

const buttonClass =
  "rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent outline-none disabled:cursor-wait disabled:opacity-60";

/** Aba "Perfil": escolher um boneco de Órion, enviar uma foto (contas) ou remover o avatar. */
export default function ProfileTab() {
  const { state, setAvatar, setBanner } = useAuth();
  const { reduceBannerMotion, setReduceBannerMotion } = useSettings();
  const { loading, error, run } = useAsyncAction();
  const fileInput = useRef<HTMLInputElement>(null);
  const isAccount = state.status === "authenticated" && state.user.kind === "user";
  const collection = useCollection(isAccount);
  const [previewBanner, setPreviewBanner] = useState<string | null>(null);
  const collectionData = collection.collection;

  // Avatares de conquista: quais já abriram e o nome da conquista que abre cada um (tudo vem do servidor).
  const heroRewards = useMemo<HeroRewards>(() => {
    const rules = collectionData?.avatars ?? [];
    const names = new Map((collectionData?.achievements ?? []).map((a) => [a.id, a.name]));
    return {
      unlocked: new Set(rules.filter((r) => r.unlocked).map((r) => r.id)),
      loading: isAccount && collectionData === null,
      hint: (id) => {
        if (!isAccount) return "crie uma conta para desbloquear";
        const rule = rules.find((r) => r.id === id);
        if (!rule) return "conquistas";
        if (rule.requires.length === 1) return names.get(rule.requires[0]) ?? rule.requires[0];
        const done = rule.requires.filter((a) => collectionData?.achievements.find((x) => x.id === a)?.unlocked).length;
        return `todas as conquistas de uso (${done} de ${rule.requires.length})`;
      },
    };
  }, [collectionData, isAccount]);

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
    void run(async () => setBanner(await collection.chooseBanner(id)), "Não foi possível trocar o banner.");
  }

  function uploadBanner(file: File) {
    void run(async () => {
      const photo = await prepareBannerPhoto(file);
      setBanner(await collection.uploadBanner(photo));
    }, "Não foi possível enviar a foto do banner.");
  }

  function removeBannerPhoto() {
    void run(async () => setBanner(await collection.deleteBannerPhoto()), "Não foi possível apagar a foto do banner.");
  }

  const current = parsed?.kind === "preset" ? presetInfo(parsed.id) : null;

  return (
    <div className="space-y-6">
      <section aria-label="Como seu perfil aparece">
        <ProfileCard
          name={user.displayName}
          avatar={user.avatar}
          banner={user.banner}
          frame={user.frame}
          badge={user.badge}
          animateFrame
          subtitle={
            parsed?.kind === "photo" ? "Foto de perfil" : current ? `${current.name}: ${current.blurb}` : "Sem avatar: mostramos a inicial do seu nome."
          }
        />
      </section>

      {isAccount && <BioSection />}
      {isAccount && <BirthdaySection />}

      <section aria-labelledby="orion-title" className="space-y-2">
        <h3 id="orion-title" className="text-xs font-semibold uppercase text-gray-400">
          Bonecos
        </h3>
        <p className="text-sm text-gray-300">Cada boneco é uma estrela de Órion (ou a Estrela escura). Escolha o seu no Feminino ou no Masculino; na aba Conquistas ficam os avatares de recompensa.</p>
        <AvatarPicker selected={parsed?.kind === "preset" ? parsed.id : null} onSelect={chooseStar} disabled={loading} rewards={heroRewards} />
      </section>

      <section aria-labelledby="photo-title" className="space-y-2">
        <h3 id="photo-title" className="text-xs font-semibold uppercase text-gray-400">
          Foto de perfil
        </h3>
        {isGuest ? (
          <p className="text-sm text-gray-300">
            Convidados usam os bonecos. Crie uma conta para enviar uma foto sua.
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
            Banners e molduras são das contas: eles se desbloqueiam com o tempo (3 dias, 7 dias e depois um por mês, até 1 ano). Crie
            uma conta para escolher o seu.
          </p>
        ) : collection.collection ? (
          <BannerPicker
            overview={collection.collection.banners}
            disabled={loading}
            onChoose={chooseBanner}
            onUpload={uploadBanner}
            onRemovePhoto={removeBannerPhoto}
            onPreview={setPreviewBanner}
            hintFor={(id) => unlockHint(collection.collection!, { type: "banner", id }, collection.collection!.now)}
          />
        ) : collection.loadError ? (
          <p role="alert" className="rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
            {collection.loadError}{" "}
            <button type="button" onClick={collection.reload} className="underline">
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
              Para o movimento dos banners e das molduras animadas, de 1 mês a 1 ano (os seus e os dos outros) e deixa tudo estático. Fica salvo neste navegador. Se o
              seu sistema já pede menos movimento, eles ficam parados, a não ser que você ligue "Animar mesmo com o sistema pedindo menos movimento" em Temas.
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

      {previewBanner && collection.collection && (
        <PreviewDialog
          target={{ type: "banner", id: previewBanner }}
          collection={collection.collection}
          me={{ name: user.displayName, avatar: user.avatar, banner: user.banner, frame: user.frame, badge: user.badge }}
          busy={loading}
          onUse={(target, equipped) => chooseBanner(equipped ? null : target.id)}
          onClose={() => setPreviewBanner(null)}
        />
      )}
    </div>
  );
}
