import type { NextFunction, Request, Response } from "express";

/**
 * Cabeçalhos de segurança em todas as respostas. Escolhidos para NÃO atrapalhar o app (chamadas, tela, câmera, desktop, Android):
 *  - nosniff: o navegador não "adivinha" o tipo de um arquivo (uma foto nunca vira script);
 *  - nenhuma página nossa abre dentro de outro site (clickjacking): X-Frame-Options e frame-ancestors;
 *  - a política de conteúdo só fecha o que o app nunca usa (plugins, <base>, formulário para outro site). Ela NÃO limita
 *    scripts nem conexões, porque o LiveKit conecta a endereços que variam; fechar isso pede um teste com a chamada real;
 *  - câmera, microfone e captura de tela só para o próprio site; localização e outros sensores desligados;
 *  - nas respostas da API, "no-store": nada de conta ou chat fica guardado em cache do navegador ou de proxy
 *    (as rotas de foto e mídia definem o próprio cache e não são afetadas);
 *  - HSTS (só em HTTPS): o navegador passa a falar com o site só por HTTPS.
 */
export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Content-Security-Policy", "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=()");
  if (req.secure) res.setHeader("Strict-Transport-Security", "max-age=15552000");
  if (req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
  next();
}
