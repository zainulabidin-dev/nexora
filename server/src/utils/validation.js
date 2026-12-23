export const LIMITS = {
  displayName: 32,
  roomName: 48,
  roomTopic: 120,
  message: 2000,
};

export function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function cleanMessage(value) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, LIMITS.message);
}

export function slugify(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function validateDisplayName(value) {
  const name = cleanText(value, LIMITS.displayName);
  if (name.length < 2) return { ok: false, error: 'Display name must be at least 2 characters.' };
  return { ok: true, value: name };
}

export function validateRoomInput(input = {}) {
  const name = cleanText(input.name, LIMITS.roomName);
  const topic = cleanText(input.topic, LIMITS.roomTopic);
  if (name.length < 2) return { ok: false, error: 'Room name must be at least 2 characters.' };
  if (!slugify(name)) return { ok: false, error: 'Room name must contain letters or numbers.' };
  return { ok: true, value: { name, topic } };
}

export function validateMessageInput(input = {}) {
  const roomId = cleanText(input.roomId, 80);
  const text = cleanMessage(input.text);
  if (!roomId) return { ok: false, error: 'A room is required.' };
  if (!text) return { ok: false, error: 'Message cannot be empty.' };
  return { ok: true, value: { roomId, text } };
}
