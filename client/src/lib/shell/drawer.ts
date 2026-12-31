// Gavetas do celular: no Discord mobile as constelações e os canais ficam numa gaveta que desliza da esquerda. As regras do
// gesto são puras (sem DOM) para dar para testar; quem liga ao toque é o AppFrame (abrir) e a Sidebar (fechar).

/** Faixa da borda esquerda, em px, onde o dedo precisa começar para abrir a gaveta. */
export const EDGE_PX = 32;
/** Quanto o dedo precisa andar na horizontal, em px, para o gesto valer. */
export const SWIPE_PX = 64;

/** O deslizar é mais horizontal que vertical? (rolar a lista não pode abrir nem fechar a gaveta.) */
function mostlyHorizontal(dx: number, dy: number): boolean {
  return Math.abs(dx) > Math.abs(dy) * 1.5;
}

/** Começou na borda esquerda e foi para a direita: abre a gaveta. */
export function opensDrawer(startX: number, dx: number, dy: number): boolean {
  return startX <= EDGE_PX && dx >= SWIPE_PX && mostlyHorizontal(dx, dy);
}

/** Deslizou para a esquerda com a gaveta aberta: fecha. */
export function closesDrawer(dx: number, dy: number): boolean {
  return dx <= -SWIPE_PX && mostlyHorizontal(dx, dy);
}

/** Largura da gaveta no celular: quase a tela toda, mas nunca mais larga que no computador + a coluna de ícones. */
export const DRAWER_CLASS = "w-[min(88vw,22rem)]";
