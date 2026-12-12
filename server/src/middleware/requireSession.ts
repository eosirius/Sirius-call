import type { NextFunction, Request, Response } from "express";
import { findSession, touchSession } from "../auth/sessions.js";
import { getDb } from "../storage/database.js";

/** Quem está fazendo o pedido, depois de validado. Disponível em `req.auth`. */
export interface AuthContext {
  kind: "user" | "guest";
  subjectId: string;
  displayName: string;
  /** Token da sessão atual (usado no logout). */
  token: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

function readBearer(req: Request): string | null {
  const header = req.header("authorization") ?? "";
  const match = /^Bearer (\S+)$/.exec(header);
  return match ? match[1] : null;
}

/** Exige uma sessão válida (conta ou convidado). Responde 401 caso contrário. */
export function requireSession(req: Request, res: Response, next: NextFunction): void {
  const token = readBearer(req);
  const session = token ? findSession(getDb(), token) : null;
  if (!token || !session) {
    res.status(401).json({ error: "Sessão inválida ou expirada. Entre novamente." });
    return;
  }
  touchSession(getDb(), session);
  req.auth = {
    kind: session.kind,
    subjectId: session.subjectId,
    displayName: session.displayName,
    token,
  };
  next();
}

/** Exige conta de verdade (não convidado). Usado a partir das Etapas 3 e 4 (grupos e convites). */
export function requireAccount(req: Request, res: Response, next: NextFunction): void {
  if (req.auth?.kind !== "user") {
    res.status(403).json({ error: "Crie uma conta para usar este recurso." });
    return;
  }
  next();
}
