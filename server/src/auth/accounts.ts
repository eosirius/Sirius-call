import type { DbStore } from "../storage/database.js";
import type { UserRecord } from "../storage/types.js";
import { hashPassword, verifyPassword } from "./passwords.js";
import { newId } from "./sessions.js";

/** Cria uma conta. Devolve null se o nome de usuário já está em uso (maiúsculas não importam). */
export async function registerUser(
  db: DbStore,
  username: string,
  password: string,
  now: number = Date.now(),
  avatar: string | null = null
): Promise<UserRecord | null> {
  const usernameKey = username.toLowerCase();

  // Checagem rápida antes do hash, que é caro de propósito.
  if (db.get().users.some((u) => u.usernameKey === usernameKey)) return null;

  const user: UserRecord = {
    id: newId("usr"),
    username,
    usernameKey,
    passwordHash: await hashPassword(password),
    createdAt: now,
    ...(avatar ? { avatar } : {}),
  };

  // Checa de novo dentro da gravação: dois cadastros iguais ao mesmo tempo não passam os dois.
  const created = await db.update((data) => {
    if (data.users.some((u) => u.usernameKey === usernameKey)) return false;
    data.users.push(user);
    return true;
  });

  return created ? user : null;
}

// Hash de mentira, usado quando o usuário não existe: assim o tempo de resposta é o mesmo
// e ninguém descobre quais nomes têm conta só medindo a demora.
let dummyHash: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword("senha-falsa-para-igualar-o-tempo");
  return dummyHash;
}

/** Confere usuário e senha. Devolve a conta ou null (sem dizer qual dos dois estava errado). */
export async function verifyLogin(db: DbStore, username: string, password: string): Promise<UserRecord | null> {
  const user = db.get().users.find((u) => u.usernameKey === username.toLowerCase());
  if (!user) {
    await verifyPassword(password, await getDummyHash());
    return null;
  }
  return (await verifyPassword(password, user.passwordHash)) ? user : null;
}
