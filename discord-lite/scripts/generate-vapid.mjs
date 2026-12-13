// Gera o par de chaves VAPID do aviso com o app fechado (Web Push). Rode UMA vez: `npm run vapid:generate`.
// Copie as duas linhas para as variáveis de ambiente do servidor (Render: Environment) e reinicie. Não perca a chave privada
// nem a troque depois: quem já ativou os avisos teria que ativar de novo. Nada é enviado para fora desta máquina.
import { createECDH } from "node:crypto";

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const priv = ecdh.getPrivateKey();
const padded = Buffer.concat([Buffer.alloc(32 - priv.length), priv]);

console.log("Cole estas variáveis no servidor (Render → Environment) e reinicie:\n");
console.log(`VAPID_PUBLIC_KEY=${ecdh.getPublicKey().toString("base64url")}`);
console.log(`VAPID_PRIVATE_KEY=${padded.toString("base64url")}`);
console.log("VAPID_SUBJECT=mailto:seu-email@exemplo.com");
console.log("\nA chave privada é segredo: não coloque no GitHub nem mostre a ninguém.");
