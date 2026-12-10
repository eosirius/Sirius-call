// Prepara a foto de perfil no próprio navegador: recorta um quadrado do centro, reduz para 160 px
// e recodifica (WebP, ou JPEG onde o navegador não faz WebP). Fica com poucos KB, então não pesa
// no armazenamento nem nas telas da chamada. Recodificar também tira dados escondidos (como a localização da foto).

const SIZE = 160;
const MAX_INPUT_BYTES = 15 * 1024 * 1024;
/** O servidor aceita até 64 KB; ficamos abaixo para ter folga. */
const MAX_OUTPUT_BYTES = 60 * 1024;
const QUALITIES = [0.85, 0.7, 0.55, 0.4];

export async function decodeImage(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      // "from-image" respeita a rotação gravada pela câmera do celular.
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // Cai para o método antigo logo abaixo.
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Transforma a imagem escolhida em uma foto de perfil pequena. Lança um erro com mensagem pronta para mostrar. */
export async function prepareAvatarPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Escolha um arquivo de imagem (JPG, PNG, WebP...).");
  if (file.size > MAX_INPUT_BYTES) throw new Error("Essa imagem é grande demais (máximo de 15 MB).");

  let decoded;
  try {
    decoded = await decodeImage(file);
  } catch {
    throw new Error("Não foi possível abrir essa imagem. Tente outra.");
  }

  try {
    const side = Math.min(decoded.width, decoded.height);
    if (side < 1) throw new Error("Imagem inválida.");

    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Seu navegador não conseguiu preparar a imagem.");

    // Fundo escuro do tema: PNGs com transparência não ficam pretos (nem estranhos) no JPEG.
    ctx.fillStyle = "#0B1221";
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.imageSmoothingQuality = "high";
    const sx = (decoded.width - side) / 2;
    const sy = (decoded.height - side) / 2;
    ctx.drawImage(decoded.source, sx, sy, side, side, 0, 0, SIZE, SIZE);

    for (const quality of QUALITIES) {
      let blob = await canvasToBlob(canvas, "image/webp", quality);
      // Navegadores sem WebP devolvem PNG (grande): nesse caso usamos JPEG.
      if (!blob || blob.type !== "image/webp") blob = await canvasToBlob(canvas, "image/jpeg", quality);
      if (blob && (blob.type === "image/webp" || blob.type === "image/jpeg") && blob.size <= MAX_OUTPUT_BYTES) return blob;
    }
    throw new Error("Não foi possível reduzir essa imagem. Tente outra.");
  } finally {
    decoded.close();
  }
}

// ---- Foto do banner ----------------------------------------------------------------------------

const BANNER_W = 640;
const BANNER_H = 200;
/** O servidor aceita até 160 KB; ficamos abaixo para ter folga. */
const BANNER_MAX_OUTPUT_BYTES = 150 * 1024;

/**
 * Transforma a imagem escolhida em um banner: recorta uma faixa 3,2:1 do centro, reduz para 640x200 e recodifica (WebP,
 * ou JPEG onde o navegador não faz WebP). Fica com poucas dezenas de KB. Lança um erro com mensagem pronta para mostrar.
 */
export async function prepareBannerPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Escolha um arquivo de imagem (JPG, PNG, WebP...).");
  if (file.size > MAX_INPUT_BYTES) throw new Error("Essa imagem é grande demais (máximo de 15 MB).");

  let decoded;
  try {
    decoded = await decodeImage(file);
  } catch {
    throw new Error("Não foi possível abrir essa imagem. Tente outra.");
  }

  try {
    if (decoded.width < 1 || decoded.height < 1) throw new Error("Imagem inválida.");
    // A maior faixa 3,2:1 que cabe na imagem, centralizada.
    const ratio = BANNER_W / BANNER_H;
    let sw = decoded.width;
    let sh = sw / ratio;
    if (sh > decoded.height) {
      sh = decoded.height;
      sw = sh * ratio;
    }
    const sx = (decoded.width - sw) / 2;
    const sy = (decoded.height - sh) / 2;

    const canvas = document.createElement("canvas");
    canvas.width = BANNER_W;
    canvas.height = BANNER_H;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Seu navegador não conseguiu preparar a imagem.");
    ctx.fillStyle = "#0B1221";
    ctx.fillRect(0, 0, BANNER_W, BANNER_H);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(decoded.source, sx, sy, sw, sh, 0, 0, BANNER_W, BANNER_H);

    for (const quality of QUALITIES) {
      let blob = await canvasToBlob(canvas, "image/webp", quality);
      if (!blob || blob.type !== "image/webp") blob = await canvasToBlob(canvas, "image/jpeg", quality);
      if (blob && (blob.type === "image/webp" || blob.type === "image/jpeg") && blob.size <= BANNER_MAX_OUTPUT_BYTES) return blob;
    }
    throw new Error("Não foi possível reduzir essa imagem. Tente outra.");
  } finally {
    decoded.close();
  }
}
