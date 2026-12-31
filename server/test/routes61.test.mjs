// Ordem das constelações (client/src/lib/groups/order.ts): puro + armazenamento, e a ligação no menu e no useGroups.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const src = await readFile(new URL("lib/groups/order.ts", CLIENT), "utf8");

// armazenamento e eventos de mentira
const events = [];
const store = new Map();
let broken = false;
globalThis.window = {
  localStorage: {
    getItem: (k) => { if (broken) throw new Error("sem armazenamento"); return store.has(k) ? store.get(k) : null; },
    setItem: (k, v) => { if (broken) throw new Error("cheio"); store.set(k, String(v)); },
  },
  dispatchEvent: (e) => { events.push(e.type); return true; },
  addEventListener: () => {}, removeEventListener: () => {},
};
globalThis.Event = class { constructor(type) { this.type = type; } };
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const { applyGroupOrder, moveInOrder, loadGroupOrder, saveGroupOrder, groupOrderSnapshot, MAX_ORDER } = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
const G = (...ids) => ids.map((id) => ({ id, name: id.toUpperCase() }));
const ids = (list) => list.map((g) => g.id).join(",");

// ---- applyGroupOrder
assert.equal(ids(applyGroupOrder(G("a", "b", "c"), [])), "a,b,c", "sem ordem guardada: a do servidor");
assert.equal(ids(applyGroupOrder(G("a", "b", "c"), ["c", "a", "b"])), "c,a,b");
assert.equal(ids(applyGroupOrder(G("a", "b", "c"), ["b"])), "b,a,c", "o que não está na lista vai para o fim, na ordem de chegada");
assert.equal(ids(applyGroupOrder(G("a", "b", "c", "d"), ["c", "x", "a"])), "c,a,b,d", "ids que não existem mais são ignorados");
assert.equal(ids(applyGroupOrder(G("a", "b"), ["b", "b", "a"])), "b,a", "repetido não duplica");
assert.equal(ids(applyGroupOrder(G("a", "b"), ["a", "b", "a"])), "a,b", "repetido vale pela primeira vez");
assert.equal(ids(applyGroupOrder([], ["a"])), "");
const original = G("a", "b", "c"); applyGroupOrder(original, ["c"]); assert.equal(ids(original), "a,b,c", "não altera a lista de entrada");
assert.equal(applyGroupOrder(original, ["c"])[0], original[2], "devolve os mesmos objetos");
// nunca perde nem inventa item, qualquer que seja a ordem guardada
for (const order of [["z"], ["c", "b", "a"], ["a", "a", "a"], ["b", "q", "c", "a", "r"], []]) assert.equal(ids(applyGroupOrder(G("a", "b", "c"), order).sort((x, y) => x.id.localeCompare(y.id))), "a,b,c");

// ---- moveInOrder
assert.equal(moveInOrder(["a", "b", "c"], "b", -1).join(), "b,a,c");
assert.equal(moveInOrder(["a", "b", "c"], "b", 1).join(), "a,c,b");
assert.equal(moveInOrder(["a", "b", "c"], "a", -1).join(), "a,b,c", "no topo não sobe");
assert.equal(moveInOrder(["a", "b", "c"], "c", 1).join(), "a,b,c", "no fim não desce");
assert.equal(moveInOrder(["a", "b", "c"], "x", 1).join(), "a,b,c", "id desconhecido não muda nada");
assert.equal(moveInOrder(["a", "b", "c"], "a", 0).join(), "a,b,c");
assert.equal(moveInOrder(["a", "b", "c", "d"], "a", 2).join(), "b,c,a,d", "mais de uma casa");
const vis = ["a", "b"]; moveInOrder(vis, "a", 1); assert.equal(vis.join(), "a,b", "não altera a entrada");
// mover duas vezes na tela dá a ordem que a pessoa vê
let order = ["a", "b", "c", "d"]; order = moveInOrder(order, "d", -1); order = moveInOrder(order, "d", -1);
assert.equal(ids(applyGroupOrder(G("a", "b", "c", "d"), order)), "a,d,b,c");

// ---- armazenamento
assert.deepEqual(loadGroupOrder(), [], "vazio no começo");
saveGroupOrder(["c", "a"]);
assert.deepEqual(loadGroupOrder(), ["c", "a"]); assert.equal(events.at(-1), "discord-lite:group-order-changed", "avisa quem usa a ordem");
assert.equal(groupOrderSnapshot(), JSON.stringify(["c", "a"]));
store.set("discord-lite:group-order", "{ não é json"); assert.deepEqual(loadGroupOrder(), [], "lixo vira vazio");
store.set("discord-lite:group-order", JSON.stringify({ a: 1 })); assert.deepEqual(loadGroupOrder(), [], "objeto não é lista");
store.set("discord-lite:group-order", JSON.stringify(["a", 5, null, "", "b", "a", "c"])); assert.deepEqual(loadGroupOrder(), ["a", "b", "c"], "só texto, sem vazio nem repetido");
store.set("discord-lite:group-order", JSON.stringify(Array.from({ length: 500 }, (_, i) => `g${i}`)));
assert.equal(loadGroupOrder().length, MAX_ORDER, "teto ao ler");
saveGroupOrder(Array.from({ length: 500 }, (_, i) => `g${i}`)); assert.equal(JSON.parse(store.get("discord-lite:group-order")).length, MAX_ORDER, "teto ao gravar");
// sem armazenamento (navegação privada): vale até recarregar
broken = true;
saveGroupOrder(["z", "y"]); assert.deepEqual(loadGroupOrder(), ["z", "y"], "memória quando o navegador recusa");
assert.equal(groupOrderSnapshot(), JSON.stringify(["z", "y"]));
broken = false;

// ---- ligações
const hook = await readFile(new URL("hooks/useGroups.ts", CLIENT), "utf8");
assert.ok(hook.includes("applyGroupOrder(fetched, loadGroupOrder())"), "useGroups entrega as constelações na ordem escolhida");
assert.ok(hook.includes("useSyncExternalStore(subscribeGroupOrder"), "e redesenha quando a ordem muda");
const rail = await readFile(new URL("components/shell/ConstellationRail.tsx", CLIENT), "utf8");
assert.ok(rail.includes("saveGroupOrder(moveInOrder((groups ?? []).map((g) => g.id), context.group.id, delta))"), "o menu grava a nova ordem");
const menu = await readFile(new URL("components/shell/ConstellationContextMenu.tsx", CLIENT), "utf8");
assert.ok(menu.includes("Mover para cima") && menu.includes("Mover para baixo"));
assert.ok(menu.includes("disabled={index <= 0}") && menu.includes("index >= total - 1"), "no topo não sobe e no fim não desce");
assert.ok(menu.includes("{total > 1 &&"), "com uma constelação só, sem os itens");
console.log("routes61 ok");
