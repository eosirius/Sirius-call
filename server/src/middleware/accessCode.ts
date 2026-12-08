import { timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

function safeEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  return bufferA.length === bufferB.length && timingSafeEqual(bufferA, bufferB);
}

/**
 * Cria o "porteiro" das rotas que dão acesso às salas.
 * Se não houver código configurado, deixa todo mundo passar (bom para testes locais).
 * Com código, o cliente precisa mandar o mesmo valor no cabeçalho `x-access-code`.
 */
export function createAccessCodeGuard(expected: string | undefined) {
  return function accessCodeGuard(req: Request, res: Response, next: NextFunction): void {
    if (!expected) {
      next();
      return;
    }

    const provided = req.header("x-access-code") ?? "";
    if (!safeEqual(provided, expected)) {
      res.status(401).json({ error: "Código de acesso incorreto." });
      return;
    }

    next();
  };
}
