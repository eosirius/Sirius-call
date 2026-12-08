// Copia as páginas locais (tela de conectar) para dist/, ao lado do código compilado.
import { cpSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
mkdirSync(`${root}dist`, { recursive: true });
cpSync(`${root}static`, `${root}dist/static`, { recursive: true });
console.log("static -> dist/static");
