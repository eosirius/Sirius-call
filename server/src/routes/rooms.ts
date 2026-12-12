import { Router } from "express";
import { isCallRoom } from "../calls/calls.js";
import { isChannelRoom } from "../groups/groups.js";
import { getRoomSnapshot } from "../services/livekit.js";

export const roomsRouter = Router();

// GET /api/rooms  -> { "rooms": [{ name, numParticipants, participants: [...] }] }
// Só as salas rápidas (abertas). Os canais de grupo e as ligações diretas ficam de fora: quem está neles só aparece para os membros.
roomsRouter.get("/", async (_req, res, next) => {
  try {
    const rooms = (await getRoomSnapshot()).filter((room) => !isChannelRoom(room.name) && !isCallRoom(room.name));
    res.json({ rooms });
  } catch (err) {
    next(err);
  }
});
