import { useParticipants } from "@livekit/components-react";
import { useStage } from "../../hooks/useStage";
import { useMetadataRevision } from "../../hooks/useMetadataRevision";
import { avatarFromMetadata } from "../../lib/avatars/descriptor";
import { frameFromMetadata } from "../../lib/frames/catalog";
import { isPhoneScreenIdentity } from "../../lib/phoneScreen";
import Avatar from "../Avatar";
import { HandRaiseIcon } from "../icons";
import { InviteButton, RemoveButton } from "./StageControls";
import StageQueue from "./StageQueue";

/**
 * Embaixo do palco: a fila de "levantar mão" (para moderadores e speakers), a lista de speakers com "Remover do palco" (só
 * moderadores) e a plateia (quem só ouve), com "Convidar" para os moderadores.
 */
export default function StageAudience() {
  const stage = useStage();
  const people = useParticipants().filter((p) => !isPhoneScreenIdentity(p.identity));
  useMetadataRevision();
  const audience = people.filter((p) => stage.roleOf(p.identity) === "audience");
  const speakers = people.filter((p) => stage.roleOf(p.identity) === "speaker");
  const handAt = (identity: string) => stage.queue.findIndex((q) => q.id === identity.split(".")[0]);
  const showQueue = stage.isModerator || stage.isSpeaker;

  return (
    <div className="max-h-[42%] shrink-0 space-y-3 overflow-y-auto border-t border-surface-600/50 px-3 py-2 sm:px-4">
      {showQueue && <StageQueue />}

      {stage.isModerator && speakers.length > 0 && (
        <section aria-label="Speakers no palco">
          <h3 className="px-1 pb-1 text-xs font-semibold text-gray-300">No palco ({speakers.length})</h3>
          <ul className="space-y-1">
            {speakers.map((p) => {
              const name = p.name || p.identity;
              return (
                <li key={p.identity} className="flex items-center gap-2 rounded-lg bg-surface-700/60 px-2 py-1.5">
                  <Avatar avatar={avatarFromMetadata(p.metadata)} frame={frameFromMetadata(p.metadata)} name={name} className="h-7 w-7 text-[11px]" />
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {name}
                    {p.isLocal && <span className="text-gray-400"> (você)</span>}
                  </span>
                  {!p.isLocal && <RemoveButton subjectId={p.identity.split(".")[0]} name={name} />}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-label="Plateia">
        <h3 className="px-1 pb-1 text-xs font-semibold text-gray-300">Plateia ({audience.length})</h3>
        {audience.length === 0 ? (
          <p className="px-1 py-1 text-sm text-gray-400">Ninguém só ouvindo por enquanto.</p>
        ) : (
          <ul className="grid gap-1 sm:grid-cols-2">
            {audience.map((p) => {
              const name = p.name || p.identity;
              const hand = handAt(p.identity);
              return (
                <li key={p.identity} className="flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1">
                  <Avatar avatar={avatarFromMetadata(p.metadata)} frame={frameFromMetadata(p.metadata)} name={name} className="h-7 w-7 text-[11px]" />
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {name}
                    {p.isLocal && <span className="text-gray-400"> (você)</span>}
                  </span>
                  {hand >= 0 && (
                    <span className="flex shrink-0 items-center gap-0.5 text-xs font-semibold text-accent" title={`Mão levantada (${hand + 1}º da fila)`}>
                      <HandRaiseIcon className="h-4 w-4" />
                      <span aria-hidden="true">{hand + 1}</span>
                      <span className="sr-only">mão levantada, {hand + 1}º da fila</span>
                    </span>
                  )}
                  {stage.isModerator && !p.isLocal && hand < 0 && <InviteButton subjectId={p.identity.split(".")[0]} name={name} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
