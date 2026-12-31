// Celular igual ao Discord mobile: constelações, salas de voz e canais de texto moram numa gaveta que desliza da esquerda
// (a Sidebar do computador); o topo só tem o botão da gaveta, a constelação atual, membros e busca.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const compile = (code) => ts.transpileModule(code, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(compile(await read("lib/shell/drawer.ts"))).toString("base64"));

assert.equal(m.EDGE_PX, 32);
assert.equal(m.SWIPE_PX, 64);
// abrir: começa na borda, anda para a direita, quase na horizontal
assert.equal(m.opensDrawer(10, 80, 5), true);
assert.equal(m.opensDrawer(m.EDGE_PX, m.SWIPE_PX, 0), true, "limites valem");
assert.equal(m.opensDrawer(m.EDGE_PX + 1, 200, 0), false, "fora da borda não abre");
assert.equal(m.opensDrawer(10, m.SWIPE_PX - 1, 0), false, "curto demais");
assert.equal(m.opensDrawer(10, 100, 80), false, "rolando na vertical não abre");
assert.equal(m.opensDrawer(10, -100, 0), false, "para a esquerda não abre");
// fechar: para a esquerda
assert.equal(m.closesDrawer(-80, 10), true);
assert.equal(m.closesDrawer(-m.SWIPE_PX, 0), true);
assert.equal(m.closesDrawer(-(m.SWIPE_PX - 1), 0), false);
assert.equal(m.closesDrawer(80, 0), false, "para a direita não fecha");
assert.equal(m.closesDrawer(-100, 90), false, "rolar a lista não fecha");

// Sidebar: gaveta no celular, barra fixa no computador
const side = await read("components/shell/Sidebar.tsx");
assert.match(side, /drawerOpen\?: boolean;\s*onCloseDrawer\?: \(\) => void;/);
assert.match(side, /fixed inset-y-0 left-0 z-40 flex \$\{DRAWER_CLASS\}/);
assert.match(side, /drawerOpen \? "visible translate-x-0" : "invisible -translate-x-full"/, "fechada some e não recebe foco");
assert.match(side, /md:visible md:relative md:inset-auto md:z-20 md:m-3 md:mr-0 md:w-\[19\.5rem\] md:translate-x-0/, "no computador continua a barra de sempre");
assert.match(side, /onClick=\{props\.onCloseDrawer\}/, "tocar no fundo fecha");
assert.match(side, /drawerOpen && start && t && closesDrawer\(t\.clientX - start\.x, t\.clientY - start\.y\)\) props\.onCloseDrawer/);
assert.doesNotMatch(side, /className="relative z-20 m-3 mr-0 hidden w-\[19\.5rem\]/, "não é mais escondida no celular");

// TopBar: sem pílulas de canais no alto
const top = await read("components/shell/TopBar.tsx");
assert.doesNotMatch(top, /ChannelStrip/);
assert.doesNotMatch(top, /ConstellationMenu/);
assert.match(top, /onClick=\{props\.onOpenDrawer\} aria-label="Abrir constelações e canais"/);
assert.match(top, /md:hidden/);

// AppFrame: estado, fechar ao escolher, borda abre
const frame = await read("components/shell/AppFrame.tsx");
assert.match(frame, /const \[drawerOpen, setDrawerOpen\] = useState\(false\);/);
assert.match(frame, /useEffect\(\(\) => setDrawerOpen\(false\), \[openChannelId, currentRoom, showHome, homeView\]\);/);
assert.match(frame, /event\.key === "Escape"\) setDrawerOpen\(false\)/);
assert.match(frame, /!drawerOpen && opensDrawer\(start\.x, t\.clientX - start\.x, t\.clientY - start\.y\)\) setDrawerOpen\(true\)/);
assert.match(frame, /onJoinChannel=\{thenClose\(onJoinChannel\)\}/, "entrar numa sala fecha a gaveta");
assert.match(frame, /onOpenSettings=\{thenClose\(onOpenSettings\)\}/);
assert.match(frame, /drawerOpen=\{drawerOpen\}\s*onCloseDrawer=\{closeDrawer\}/);
assert.match(frame, /onOpenDrawer=\{\(\) => setDrawerOpen\(true\)\}/);
assert.match(frame, /const attention = useTotalUnread\(\) \+ \(friends\.overview\?\.attention \?\? 0\);/);
// trocar de constelação NÃO fecha (como no Discord): onView segue direto
assert.match(frame, /onView=\{viewGroup\}\s*onAddGroup=\{thenClose\(actions\.openAddGroup\)\}/);

console.log("routes102 ok");
