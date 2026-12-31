export const tokenCalls = [];
export async function createRoomToken(args) { tokenCalls.push(args); return args.phoneScreen ? "jwt-tela" : "jwt-normal"; }
export function getRoomSnapshot() { return Promise.resolve([]); }
export async function updateLiveProfile() {}
export async function closeRoom() {}
export async function removeSubjectFromRooms() { return { removed: 0, failed: false }; }
export async function updateLiveParticipantNames() {}
export const syncs = [];
export async function syncParticipantAccess(roomNames, accessFor, onlySubject) { syncs.push([roomNames, roomNames.length]); syncCalls.push({ roomNames, accessFor, onlySubject }); }
export function publishPermissions(access) { return { canPublish: true }; }

export const notified = [];
export async function notifyRoom(room, topic) { notified.push([room, topic]); }
export const syncCalls = [];
