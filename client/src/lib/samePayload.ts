/**
 * Diz se duas respostas do servidor têm o mesmo conteúdo. As listas de grupos e salas são pequenas e
 * consultadas a cada poucos segundos: se nada mudou, devolver a lista antiga evita redesenhar a tela inteira.
 */
export function samePayload(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}
