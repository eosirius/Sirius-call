import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { setMessageStore, getMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { postMessage } from "../.test-build/chat/chat.js";
import { createThread, updateThread } from "../.test-build/chat/threads.js";
import { THREAD_LIMITS } from "../.test-build/chat/threadState.js";
import { createGroup } from "../.test-build/groups/groups.js";
import { buildGroupViews } from "../.test-build/groups/view.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e24-"));
const db = await initDatabase(dir);
const ms = await openFileMessageStore(dir); setMessageStore(ms);
await registerUser(db, "Olga", "senha-bem-longa-1");
const O = db.get().users.find((u) => u.username === "Olga");
const au = { kind: "user", subjectId: O.id, displayName: "Olga" };
const g = (await createGroup(db, O.id, "Nave")).value; const ch = g.channels[0].id;

const T0 = Date.now();
const counts = (since = T0 - THREAD_LIMITS.autoArchiveMs) => getMessageStore().countActiveThreads([ch, "outro"], since);
assert.deepEqual(await counts(), {}, "sem tópicos: nada");
assert.deepEqual(await getMessageStore().countActiveThreads([], 0), {}, "lista vazia");

const ids = [];
for (let i = 0; i < 3; i++) { const r = await postMessage(db, getMessageStore(), au, ch, `mensagem ${i}`, undefined, undefined, T0 + i); assert.ok(r.ok, JSON.stringify(r)); ids.push(r.value.message?.id ?? r.value.id); }
for (const id of ids.slice(0, 2)) { const r = await createThread(db, getMessageStore(), O.id, ch, id, undefined, T0); assert.ok(r.ok, JSON.stringify(r)); }
assert.deepEqual(await counts(), { [ch]: 2 }, "2 tópicos ativos (mensagem sem tópico não conta)");

// arquivar à mão tira da conta
let r = await updateThread(db, getMessageStore(), O.id, ch, ids[0], { archived: true }, T0);
assert.ok(r.ok, JSON.stringify(r));
assert.deepEqual(await counts(), { [ch]: 1 }, "arquivado não conta");
// reabrir volta
r = await updateThread(db, getMessageStore(), O.id, ch, ids[0], { archived: false }, T0);
assert.ok(r.ok); assert.deepEqual(await counts(), { [ch]: 2 }, "reaberto conta de novo");
// auto-arquivo: 24 h depois ninguém conta
assert.deepEqual(await counts(T0 + THREAD_LIMITS.autoArchiveMs + 1), {}, "passou das 24 h: nada ativo");

// a visão do grupo leva o número
const views = buildGroupViews(db.get().groups, [], O.id, { [ch]: 2 });
assert.equal(views[0].channels[0].activeThreads, 2);
assert.equal(buildGroupViews(db.get().groups, [], O.id)[0].channels[0].activeThreads, 0, "sem contagem = 0");
console.log("routes24 ok");
