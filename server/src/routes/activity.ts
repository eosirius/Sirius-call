import { Router } from "express";
import { requireAccount } from "../middleware/requireSession.js";
import { creditWatching } from "../profile/activity.js";
import { getRoomSnapshot } from "../services/livekit.js";
import { getDb } from "../storage/database.js";

export const activityRouter = Router();

// POST /api/activity/watching  -> "estou assistindo a uma transmissão" (o app avisa a cada minuto enquanto assiste).
// O servidor só credita se a pessoa está numa sala com mais gente onde outra pessoa transmite; no máximo uma vez por minuto.
activityRouter.post("/watching", requireAccount, async (req, res, next) => {
  try {
    const rooms = await getRoomSnapshot();
    const credited = await creditWatching(getDb(), rooms, req.auth!.subjectId);
    res.json({ credited });
  } catch (err) {
    next(err);
  }
});
