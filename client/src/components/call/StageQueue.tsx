import { useParticipants } from "@livekit/components-react";
import type { Participant } from "livekit-client";
import { useStage } from "../../hooks/useStage";
import { useNow } from "../../hooks/useNow";
import { useMetadataRevision } from "../../hooks/useMetadataRevision";
import { avatarFromMetadata } from "../../lib/avatars/descriptor";
import { frameFromMetadata } from "../../lib/frames/catalog";
import { waitingLabel } from "../../lib/stage";
import Avatar from "../Avatar";
import { StageQueueIcon } from "../icons";
import { InviteButton } from "./StageControls";

/** "há 3 min": folha pequena para só ela redesenhar a cada segundo. */
function Waiting({ at }: { at: number }) {
  return <span className="text-xs text-gray-400">{waitingLabel(at, useNow())}</span>;
}

/**
 * A fila de "levantar mão", do mais antigo para o mais novo. Moderadores e speakers veem a fila; só os moderadores têm o botão de
 * convidar. A lista é uma região `aria-live="polite"`: o leitor de tela avisa quando alguém entra ou sai da fila.
 */
export default function StageQueue() {
  const stage = useStage();
  const participants = useParticipants();
  useMetadataRevision();
  const byId = new Map<string, Participant>(participants.map((p): [string, Participant] => [p.identity.split(".")[0], p]));

  return (
    <section aria-label="Fila para falar" className="min-h-0">
      <h3 className="flex items-center gap-1.5 px-1 pb-1 text-xs font-semibold text-gray-300">
        <StageQueueIcon className="h-4 w-4" />
        Fila para falar ({stage.queue.length})
      </h3>
      <ul aria-live="polite" aria-relevant="additions removals" className="space-y-1">
        {stage.queue.length === 0 && <li className="px-1 py-1 text-sm text-gray-400">Ninguém levantou a mão.</li>}
        {stage.queue.map((item, index) => {
          const person = byId.get(item.id);
          return (
            <li key={item.id} className="flex items-center gap-2 rounded-lg bg-surface-700/60 px-2 py-1.5">
              <span aria-hidden="true" className="w-4 shrink-0 text-center text-xs font-bold tabular-nums text-gray-300">
                {index + 1}
              </span>
              <Avatar avatar={person ? avatarFromMetadata(person.metadata) : null} frame={person ? frameFromMetadata(person.metadata) : null} name={item.name} className="h-7 w-7 text-[11px]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">
                  {item.name}
                  <span className="sr-only">, {index + 1}º da fila</span>
                </span>
                <Waiting at={item.at} />
              </span>
              {stage.isModerator && <InviteButton subjectId={item.id} name={item.name} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
