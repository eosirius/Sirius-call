// Imagem sobre imagem (PiP): o vídeo de uma pessoa ou da tela compartilhada numa janelinha que fica por cima dos outros
// programas. É um recurso do navegador; onde ele não existe (alguns celulares, o app Android), o botão nem aparece.

export function pipSupported(): boolean {
  return typeof document !== "undefined" && document.pictureInPictureEnabled === true;
}

/** O <video> que está rodando dentro de um elemento (a tile, o palco), se houver. */
export function videoIn(root: ParentNode | null | undefined): HTMLVideoElement | null {
  return root?.querySelector("video") ?? null;
}

/** Abre a janelinha desse vídeo; se ele já está nela, fecha. Devolve false se o navegador recusou. */
export async function togglePip(video: HTMLVideoElement | null): Promise<boolean> {
  if (!video) return false;
  try {
    if (document.pictureInPictureElement === video) {
      await document.exitPictureInPicture();
      return true;
    }
    // Um vídeo que acabou de ser ligado pode ainda não ter imagem: o navegador só abre depois dos metadados.
    if (video.readyState < 1) return false;
    await video.requestPictureInPicture();
    return true;
  } catch {
    return false;
  }
}
