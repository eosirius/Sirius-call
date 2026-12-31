// No celular, abrir um chat de texto durante a chamada mostra SÓ o texto (a sala fica oculta por CSS, continua montada e
// ativa); "Voltar à chamada" traz a sala de volta. No computador nada muda: o chat do canal fica ao lado da sala.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");

const room = await read("pages/RoomPage.tsx");
// com chat aberto: oculta no celular, volta a aparecer (flex) a partir de md; sem chat: sempre flex
assert.match(room, /className=\{`min-h-0 min-w-0 flex-1 flex-col \$\{\s*chat\.panel \? "hidden md:order-2 md:flex md:w-\[24rem\]/);
assert.match(room, /lg:w-\[27rem\]" : "flex"/, "sem chat a sala aparece sempre");
// a sala continua montada (nada de renderização condicional que a desmontaria)
assert.match(room, /<RoomArea panel=\{chat\.panel !== null\} \/>/);

const frame = await read("components/call/CallFrame.tsx");
assert.match(frame, /const isDesktop = useIsDesktop\(\);/);
assert.match(frame, /chatCloseLabel=\{chatIsHere && isDesktop \? "Fechar chat" : "Voltar à chamada"\}/);
assert.match(frame, /chatLayout=\{chatIsHere \? "side" : "full"\}/, "o layout do computador não mudou");

const hook = await read("hooks/useIsDesktop.ts");
assert.match(hook, /DESKTOP_MIN_WIDTH = 768/);
assert.match(hook, /useSyncExternalStore\(subscribe, snapshot, \(\) => true\)/);

const panel = await read("components/chat/ChatPanel.tsx");
assert.match(panel, /"h-full min-h-0 w-full md:order-1 md:h-auto md:min-w-0 md:flex-1"/, "no celular o chat ocupa a altura toda (a sala está oculta)");
assert.doesNotMatch(panel, /h-\[45%\]/);

console.log("routes103 ok");
