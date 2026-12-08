import { useRef } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { useAuth } from "../../hooks/useAuth";
import { removeAvatar, setPresetAvatar, uploadAvatarPhoto } from "../../lib/api";
import { parseAvatar } from "../../lib/avatars/descriptor";
import { orionInfo } from "../../lib/avatars/orion";
import { prepareAvatarPhoto } from "../../lib/avatars/resize";
import Avatar from "../Avatar";
import AvatarPicker from "../profile/AvatarPicker";

const buttonClass =
  "rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent outline-none disabled:cursor-wait disabled:opacity-60";

/** Aba "Perfil": escolher um boneco de Órion, enviar uma foto (contas) ou remover o avatar. */
export default function ProfileTab() {
  const { state, setAvatar } = useAuth();
  const { loading, error, run } = useAsyncAction();
  const fileInput = useRef<HTMLInputElement>(null);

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

  const current = parsed?.kind === "preset" ? orionInfo(parsed.id) : null;

  return (
    <div className="space-y-6">
      <section className="flex items-center gap-4">
        <Avatar avatar={user.avatar} name={user.displayName} className="h-20 w-20 text-3xl" />
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">{user.displayName}</p>
          <p className="text-sm text-gray-400">
            {parsed?.kind === "photo" ? "Foto de perfil" : current ? `${current.name}: ${current.blurb}` : "Sem avatar: mostramos a inicial do seu nome."}
          </p>
        </div>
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
