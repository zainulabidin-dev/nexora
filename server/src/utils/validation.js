import { ALLOWED_FILE_TYPES, LIMITS, MEMBER_ROLES, ROLES } from '../../../shared/constants.js';

export { LIMITS };

export class HttpError extends Error {
  constructor(status, message, code = undefined) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function requiredText(value, { label, min = 1, max }) {
  if (typeof value !== 'string') throw new HttpError(400, `${label} is required.`);
  const cleaned = value.replace(/\s+/g, ' ').trim();
  if (cleaned.length < min) throw new HttpError(400, `${label} must be at least ${min} characters.`);
  if (cleaned.length > max) throw new HttpError(400, `${label} must be ${max} characters or fewer.`);
  return cleaned;
}

export function validateDisplayName(value) {
  try {
    return { ok: true, value: requiredText(value, { label: 'Display name', min: 2, max: LIMITS.displayName }) };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

export function validateRegistration(input = {}) {
  const displayName = requiredText(input.displayName, { label: 'Display name', min: 2, max: LIMITS.displayName });
  const email = requiredText(input.email, { label: 'Email', max: LIMITS.email }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.');
  const usernameRaw = input.username
    ? requiredText(input.username, { label: 'Username', min: 3, max: LIMITS.username })
    : email.split('@')[0];
  const username = slugify(usernameRaw);
  if (username.length < 3) throw new HttpError(400, 'Username must contain at least 3 letters or numbers.');
  if (typeof input.password !== 'string' || input.password.length < LIMITS.passwordMin) {
    throw new HttpError(400, `Password must be at least ${LIMITS.passwordMin} characters.`);
  }
  if (input.password.length > LIMITS.passwordMax) throw new HttpError(400, 'Password is too long.');
  return { displayName, email, username, password: input.password };
}

export function validateLogin(input = {}) {
  const email = requiredText(input.email, { label: 'Email', max: LIMITS.email }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.');
  if (typeof input.password !== 'string' || !input.password) throw new HttpError(400, 'Password is required.');
  return { email, password: input.password };
}

export function validateProfile(input = {}) {
  const patch = {};
  if (input.displayName !== undefined) {
    patch.displayName = requiredText(input.displayName, { label: 'Display name', min: 2, max: LIMITS.displayName });
  }
  if (input.bio !== undefined) {
    if (typeof input.bio !== 'string') throw new HttpError(400, 'Bio must be text.');
    const bio = input.bio.trim();
    if (bio.length > LIMITS.bio) throw new HttpError(400, `Bio must be ${LIMITS.bio} characters or fewer.`);
    patch.bio = bio;
  }
  if (!Object.keys(patch).length) throw new HttpError(400, 'Nothing to update.');
  return patch;
}

export function validateRoomInput(input = {}, { partial = false } = {}) {
  const value = {};
  if (!partial || input.name !== undefined) {
    value.name = requiredText(input.name, { label: 'Room name', min: 2, max: LIMITS.roomName });
    if (!slugify(value.name)) throw new HttpError(400, 'Room name must contain letters or numbers.');
  }
  if (!partial || input.topic !== undefined) {
    const topic = typeof input.topic === 'string' ? input.topic.replace(/\s+/g, ' ').trim() : '';
    if (topic.length > LIMITS.roomTopic)
      throw new HttpError(400, `Room topic must be ${LIMITS.roomTopic} characters or fewer.`);
    value.topic = topic;
  }
  if (!partial || input.visibility !== undefined) {
    const visibility = input.visibility || 'public';
    if (!['public', 'private'].includes(visibility)) throw new HttpError(400, 'Visibility must be public or private.');
    value.visibility = visibility;
  }
  if (partial && !Object.keys(value).length) throw new HttpError(400, 'Nothing to update.');
  return value;
}

export function validateMessageText(value, { allowEmpty = false } = {}) {
  if (typeof value !== 'string') {
    if (allowEmpty) return '';
    throw new HttpError(400, 'Message cannot be empty.');
  }
  const text = value.trim();
  if (!allowEmpty && !text) throw new HttpError(400, 'Message cannot be empty.');
  if (text.length > LIMITS.message) throw new HttpError(400, `Message must be ${LIMITS.message} characters or fewer.`);
  return text;
}

export function validateSearchQuery(value) {
  try {
    return { ok: true, value: requiredText(value, { label: 'Search query', min: 2, max: LIMITS.searchQuery }) };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

export function parseLimit(value, fallback = 30, max = 100) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(1, parsed));
}

export function parseSearchLimit(value) {
  return parseLimit(value, 20, 50);
}

export function parsePage(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export function validateRole(value) {
  if (!ROLES.includes(value)) throw new HttpError(400, 'Role must be member, moderator, or admin.');
  return value;
}

export function validateMemberRole(value) {
  if (!MEMBER_ROLES.includes(value)) throw new HttpError(400, 'Member role must be member, moderator, or owner.');
  return value;
}

export function validateFile(file) {
  if (!file) return null;
  if (!file.buffer?.length) throw new HttpError(400, 'The uploaded file is empty.');
  if (file.size > LIMITS.fileBytes) throw new HttpError(413, 'Files must be 2 MB or smaller.');
  const filename = String(file.originalname || 'attachment')
    .replace(/[\\/\0]/g, '-')
    .slice(0, 180);
  const extension = filename.includes('.') ? `.${filename.split('.').pop().toLowerCase()}` : '';
  const allowedExtensions = ALLOWED_FILE_TYPES[file.mimetype];
  if (!allowedExtensions || !allowedExtensions.includes(extension)) {
    throw new HttpError(415, 'Allowed files: TXT, PDF, PNG, JPG, GIF, WebP, or ZIP up to 2 MB.');
  }
  return { filename, mime: file.mimetype, size: file.size, buffer: file.buffer };
}

export function encodeCursor(message) {
  return Buffer.from(`${message.createdAt}|${message.id}`).toString('base64url');
}

export function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    const [createdAt, id] = Buffer.from(String(cursor), 'base64url').toString('utf8').split('|');
    if (!createdAt || !id || Number.isNaN(Date.parse(createdAt))) throw new Error('bad cursor');
    return { createdAt, id };
  } catch {
    throw new HttpError(400, 'Invalid pagination cursor.');
  }
}
