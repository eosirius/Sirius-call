import { useEffect, useId } from "react";
import { useClosing } from "../../hooks/useClosing";
import { useMotionReduced } from "../../hooks/useMotionReduced";
import { useSettings } from "../../hooks/useSettings";
import type { Collection } from "../../lib/api";
import { badgeInfo, parseBadge } from "../../lib/badges/catalog";
import { bannerInfo, bannerMilestone, parseBanner } from "../../lib/banners/catalog";
import { unlockHint } from "../../lib/collection";
import { frameInfo, parseFrame } from "../../lib/frames/catalog";
import { systemWantsReducedMotion } from "../../lib/motion/force";
import Avatar from "../Avatar";
import Badge from "../Badge";
import Banner from "../Banner";
import ProfileCard from "../profile/ProfileCard";
import { LockIcon } from "../icons";

export interface PreviewTarget {
  type: "banner" | "frame" | "badge";
  id: string;
}

interface PreviewDialogProps {
  target: PreviewTarget;
  collection: Collection;
  /** Como a pessoa aparece hoje: a prévia troca só o item visto e mantém o resto. */
  me: { name: string; avatar: string | null | undefined; banner: string | null | undefined; frame: string | null | undefined; badge: string | null | undefined };
  busy: boolean;
  onUse: (target: PreviewTarget, equipped: boolean) => void;
  onClose: () => void;
}

/** Nome, estado e "como abrir" do item que está sendo visto. */
function describe(target: PreviewTarget, collection: Collection, now: number) {
  const reward = { type: target.type, id: target.id } as const;
  if (target.type === "banner") {
    const id = parseBanner(target.id);
    const item = collection.banners.items.find((i) => i.id === target.id);
    if (!id) return null;
    const info = bannerInfo(id);
    return {
      title: info.name,
      kind: "Banner",
      detail: info.kind === "preset" ? "Livre para todos." : bannerMilestone(info) + (info.animated ? " · com movimento" : ""),
      unlocked: item?.unlocked ?? info.kind === "preset",
      animated: info.animated,
      equipped: collection.banners.banner === target.id,
      hint: unlockHint(collection, reward, now),
    };
  }
  if (target.type === "frame") {
    const id = parseFrame(target.id);
    const item = collection.frames.items.find((i) => i.id === target.id);
    if (!id) return null;
    const info = frameInfo(id);
    return {
      title: info.name,
      kind: "Moldura",
      detail: info.milestone + (info.animated ? " · com movimento" : " · parada"),
      unlocked: item?.unlocked ?? false,
      animated: info.animated,
      equipped: collection.frames.frame === target.id,
      hint: unlockHint(collection, reward, now),
    };
  }
  const id = parseBadge(target.id);
  const item = collection.badges.items.find((i) => i.id === target.id);
  if (!id) return null;
  const info = badgeInfo(id);
  return {
    title: info.title,
    kind: "Selo",
    detail: "Aparece ao lado do seu nome",
    unlocked: item?.unlocked ?? false,
    animated: false,
    equipped: collection.badges.badge === target.id,
    hint: unlockHint(collection, reward, now),
  };
}

/**
 * Prévia ampliada de um banner, moldura ou selo, aplicada ao perfil da própria pessoa, mesmo antes de desbloquear.
 * Os desenhos se mexem aqui (a regra de reduzir animações / modo desempenho vale como em qualquer lugar do app).
 * Por ficar por cima das Configurações, o Esc fecha só esta janela.
 */
export default function PreviewDialog({ target, collection, me, busy, onUse, onClose }: PreviewDialogProps) {
  const titleId = useId();
  const { close, state } = useClosing(onClose);
  const reduced = useMotionReduced();
  const { forceMotion, setForceMotion } = useSettings();
  // Parado só por causa do sistema (animações do Windows desligadas): dá para animar mesmo assim, sem mexer nas escolhas do app.
  const systemOnly = reduced && !forceMotion && systemWantsReducedMotion() && document.documentElement.dataset.bannerMotion !== "off" && document.documentElement.dataset.perf !== "sharing";

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      // Captura na `window`, antes das Configurações (que ouvem no `document`): o Esc fecha só a prévia.
      e.stopPropagation();
      close();
    }
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [close]);

  const info = describe(target, collection, collection.now);
  if (!info) return null;

  const shown = {
    banner: target.type === "banner" ? target.id : me.banner,
    frame: target.type === "frame" ? target.id : me.frame,
    badge: target.type === "badge" ? target.id : me.badge,
  };

  return (
    <div data-state={state} className="ui-backdrop fixed inset-0 z-[60] flex items-center justify-center bg-surface-900/80 p-4" onClick={close}>
      <div
        data-state={state}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="ui-dialog max-h-[90vh] w-full max-w-md overflow-y-auto panel rounded-2xl bg-surface-700"
      >
        <header className="flex items-center justify-between border-b border-surface-600 px-4 py-3">
          <h2 id={titleId} className="min-w-0 truncate font-semibold">
            {info.kind}: {info.title}
          </h2>
          <button type="button" onClick={close} aria-label="Fechar prévia" className="rounded px-2 text-2xl leading-none text-gray-400 transition hover:text-white">
            ×
          </button>
        </header>

        <div className="space-y-4 p-4">
          {/* O item grande, bem visível. */}
          {target.type === "banner" && (
            <div className="overflow-hidden rounded-xl">
              <Banner banner={target.id} className="h-36 w-full" />
            </div>
          )}
          {target.type === "frame" && (
            <div className="flex justify-center rounded-xl bg-surface-800 py-6">
              <Avatar avatar={me.avatar} name={me.name} frame={target.id} animateFrame className="h-28 w-28 text-4xl" />
            </div>
          )}
          {target.type === "badge" && (
            <div className="flex justify-center rounded-xl bg-surface-800 py-6">
              <Badge badge={target.id} className="!text-base !leading-6 !px-3 !py-1 [&_svg]:!h-5 [&_svg]:!w-5" />
            </div>
          )}

          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase text-gray-400">No seu perfil</p>
            <ProfileCard name={me.name} avatar={me.avatar} banner={shown.banner} frame={shown.frame} badge={shown.badge} animateFrame subtitle="Prévia" />
          </div>

          <div className="space-y-1 text-sm">
            <p className="flex items-center gap-1.5 text-gray-300">
              {!info.unlocked && <LockIcon className="h-3.5 w-3.5 shrink-0 text-gray-400" />}
              <span>{info.detail}</span>
            </p>
            <p className={info.unlocked ? "text-accent" : "text-gray-300"}>{info.unlocked ? "Já é seu. Pode usar quando quiser." : info.hint}</p>
            {info.animated && reduced && !systemOnly && (
              <p className="text-xs text-gray-400">
                As animações estão reduzidas (opção de reduzir animações, modo desempenho ou preferência do sistema), então a prévia aparece parada.
              </p>
            )}
            {info.animated && systemOnly && (
              <div className="rounded-lg bg-surface-800 p-2.5 text-xs text-gray-300">
                <p>
                  As animações do seu sistema estão desligadas, então este banner aparece parado. No Windows: Configurações &gt; Acessibilidade &gt; Efeitos visuais &gt; Efeitos de
                  animação. Ou anime só o Sirius-call:
                </p>
                <button
                  type="button"
                  onClick={() => setForceMotion(true)}
                  className="mt-2 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-white"
                >
                  Animar mesmo assim
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={close}
              className="rounded-lg bg-surface-600 px-3 py-2 text-sm font-medium transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent outline-none"
            >
              Fechar
            </button>
            {info.unlocked ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => onUse(target, info.equipped)}
                className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-surface-900 transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-white outline-none disabled:cursor-wait disabled:opacity-60"
              >
                {info.equipped ? "Tirar do perfil" : "Usar no perfil"}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-surface-600 px-3 py-2 text-sm text-gray-400">
                <LockIcon className="h-3.5 w-3.5" /> Ainda bloqueado
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
