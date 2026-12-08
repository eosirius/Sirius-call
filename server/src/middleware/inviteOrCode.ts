import type { RequestHandler } from "express";
import { findUsableInvite, normalizeInviteCode } from "../groups/invites.js";
import { getDb } from "../storage/database.js";

/**
 * Porteiro de cadastro e convidado. Deixa passar quem traz um convite válido (cabeçalho `x-invite-code`):
 * um amigo convidado por um membro não precisa saber o código de acesso do servidor.
 * Sem convite válido, vale a regra de sempre (o código de acesso, se houver).
 */
export function createInviteOrCodeGuard(accessCodeGuard: RequestHandler): RequestHandler {
  return (req, res, next) => {
    const code = normalizeInviteCode(req.header("x-invite-code"));
    if (code && findUsableInvite(getDb(), code)) {
      next();
      return;
    }
    accessCodeGuard(req, res, next);
  };
}
