import { Router } from "express";
import { createRateLimiter } from "../auth/rateLimit.js";
import { isPhotoKey } from "../profile/avatars.js";
import { getPhotoStore } from "../profile/photoStore.js";

export const avatarsRouter = Router();

// A página carrega várias fotos de uma vez, mas o navegador guarda cada uma para sempre (o nome muda a cada troca).
const readLimiter = createRateLimiter({ max: 600, windowMs: 60 * 1000 });

// GET /api/avatars/:key  -> a foto de perfil (pública; o nome do arquivo é aleatório e não dá para adivinhar).
// Precisa ser pública porque <img> não consegue mandar o cabeçalho de login.
avatarsRouter.get("/:key", async (req, res, next) => {
  try {
    if (!readLimiter.consume(req.ip ?? "desconhecido")) {
      res.status(429).end();
      return;
    }
    const key = req.params.key;
    const photo = isPhotoKey(key) ? await getPhotoStore().read(key) : null;
    if (!photo) {
      res.status(404).end();
      return;
    }
    res.set({
      "Content-Type": photo.type,
      "Content-Length": String(photo.data.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    });
    res.end(photo.data);
  } catch (err) {
    next(err);
  }
});
