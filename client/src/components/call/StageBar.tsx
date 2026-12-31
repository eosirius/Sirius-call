import { useStage } from "../../hooks/useStage";
import { STAGE_ROLE_LABEL } from "../../lib/stage";
import { MicIcon, StageIcon } from "../icons";
import StageToolbar, { MyStageButton } from "./StageControls";

/** O alto do palco: tópico, descrição, meu papel e os botões (levantar mão, sair do palco, ou as ferramentas do moderador). */
export default function StageBar() {
  const stage = useStage();
  const name = stage.channel?.name ?? "Palco";

  return (
    <header className="shrink-0 border-b border-surface-600/50 px-3 py-2 sm:px-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <StageIcon className="h-6 w-6 shrink-0 text-accent" />
        <div className="min-w-0 flex-1 basis-48">
          <h2 className="truncate text-base font-semibold leading-tight">{stage.topic ?? name}</h2>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-gray-400">
            {stage.topic && <span className="truncate">{name}</span>}
            {stage.closed && <span className="rounded-full bg-red-500/15 px-2 py-0.5 font-semibold text-red-400">Palco fechado</span>}
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-1 rounded-full bg-surface-700 px-2.5 py-1 text-xs font-semibold text-gray-200">
          {stage.isModerator ? <StageIcon className="h-3.5 w-3.5 text-accent" /> : stage.isSpeaker ? <MicIcon className="h-3.5 w-3.5 text-accent" /> : null}
          <span className="sr-only">Seu papel: </span>
          {STAGE_ROLE_LABEL[stage.myRole]}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <MyStageButton />
          <StageToolbar />
        </div>
      </div>
      {stage.description && <p className="mt-1.5 line-clamp-2 whitespace-pre-line text-sm text-gray-300">{stage.description}</p>}
      {stage.isSpeaker && !stage.closed && <p className="mt-1 text-xs text-gray-400">Você está no palco. O microfone começa desligado: ligue no dock quando for falar.</p>}
    </header>
  );
}
