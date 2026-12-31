/** Deslizar a mensagem para a esquerda, no celular, responde a ela. Só a regra do gesto; quem escuta o toque é a `Row` do ChatPanel. Puro, sem React. */

/** Quanto precisa arrastar (px) para valer como "responder". */
export const SWIPE_REPLY_PX = 72;
/** Até onde a mensagem acompanha o dedo (px). */
export const SWIPE_MAX_PX = 96;
/** Folga antes de a mensagem começar a andar (px): um toque tremido não mexe nela. */
export const SWIPE_DEAD_PX = 12;
/** O quanto o dedo pode subir ou descer em relação ao quanto foi para o lado (0,6 = até 60%): acima disso é rolagem, não gesto. */
export const SWIPE_SLOPE = 0.6;

/** O movimento é para a esquerda e mais deitado que em pé? */
export function isHorizontalIntent(dx: number, dy: number): boolean {
  return dx < 0 && Math.abs(dy) <= Math.abs(dx) * SWIPE_SLOPE;
}

/** Quantos px a mensagem desloca enquanto o dedo está na tela (0 ou negativo). */
export function swipeOffset(dx: number, dy: number): number {
  if (!isHorizontalIntent(dx, dy) || -dx < SWIPE_DEAD_PX) return 0;
  return Math.max(-SWIPE_MAX_PX, dx);
}

/** Ao soltar o dedo: foi longe o bastante, para o lado certo e sem virar rolagem? */
export function shouldReply(dx: number, dy: number): boolean {
  return dx <= -SWIPE_REPLY_PX && isHorizontalIntent(dx, dy);
}

/** Só um dedo, sem estar editando e sem começar em campo de texto ou controle de vídeo/áudio (que têm o próprio arrastar). */
export function canStartSwipe(touches: number, editing: boolean, target: { closest?: (selector: string) => unknown } | null): boolean {
  if (touches !== 1 || editing) return false;
  if (target && typeof target.closest === "function" && target.closest("textarea, input, video, audio")) return false;
  return true;
}
