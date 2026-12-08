/**
 * Iniciais de um grupo para o ícone redondo: "Sala dos Amigos" vira "SD", "Amigos" vira "AM".
 * Usa Array.from para não partir emojis ao meio.
 */
export function groupInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";

  const letters = (word: string) => Array.from(word);
  const text =
    words.length === 1 ? letters(words[0]).slice(0, 2).join("") : letters(words[0])[0] + letters(words[1])[0];

  return text.toUpperCase();
}
