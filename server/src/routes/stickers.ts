import { Router } from "express";
import { rareStickerOverview } from "../chat/stickers.js";
import { getDb } from "../storage/database.js";

export const stickersRouter = Router();

// GET /api/stickers  -> as figurinhas raras (aba "Raras" do seletor): quais já abriram e o que falta, com o progresso.
// As figurinhas livres não aparecem aqui: valem para todo mundo (veja chat/stickers.ts).
stickersRouter.get("/", (req, res) => {
  const user = getDb().get().users.find((u) => u.id === req.auth!.subjectId);
  res.json({ rare: rareStickerOverview(user) });
});
