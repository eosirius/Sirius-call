import { EmojiPanel } from "./EmojiStickerPicker";

/** O seletor de emoji para reagir a uma mensagem: só a aba de emojis, num painel pequeno. Quem chama fecha ao escolher. */
export default function ReactionPicker({ onPick }: { onPick: (emoji: string) => void }) {
  return (
    <div role="dialog" aria-label="Escolher emoji para reagir" className="flex h-[18rem] w-[min(20rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl bg-surface-700 panel">
      <EmojiPanel onEmoji={onPick} />
    </div>
  );
}
