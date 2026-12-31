export const calls = [];
export const removed = [];
export const closed = [];
export let rooms = [];
let removeResult = { removed: 1, failed: false };
export function setRooms(r) { rooms = r; }
export function setRemoveResult(r) { removeResult = r; }
export async function updateLiveProfile(subjectId, profile) { calls.push([subjectId, profile]); }
export function getRoomSnapshot() { return Promise.resolve(rooms); }
export async function closeRoom(name) { closed.push(name); }
export async function removeSubjectFromRooms(roomNames, subjectId) { removed.push([roomNames, subjectId]); return removeResult; }
export const nameUpdates = [];
export async function updateLiveParticipantNames(subjectId, nameFor) { nameUpdates.push([subjectId, nameFor("ch:x"), nameFor("geral")]); }

export const muted = [];
let muteResult = { muted: 1, failed: false, found: true };
export function setMuteResult(r) { muteResult = r; }
export async function muteSubjectInRooms(roomNames, subjectId) { muted.push([roomNames, subjectId]); return muteResult; }

export const tokens = [];
export async function createRoomToken(opts) { tokens.push(opts); return "tok"; }

export const syncs = [];
export async function syncParticipantAccess(roomNames, accessFor, onlySubject) { syncs.push([roomNames, roomNames.length]); syncCalls.push({ roomNames, accessFor, onlySubject }); }
export function publishPermissions(access) { if (access.speak && access.video) return { canPublish: true }; if (!access.speak && !access.video) return { canPublish: false }; return { canPublish: true, canPublishSources: access.speak ? [2] : [1, 3, 4] }; }

export const notified = [];
export async function notifyRoom(room, topic) { notified.push([room, topic]); }
export const syncCalls = [];
