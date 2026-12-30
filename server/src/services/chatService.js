import { EventEmitter } from 'node:events';
import { createHash, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { DEMO_ACCOUNTS } from '../../../shared/constants.js';
import {
  HttpError,
  decodeCursor,
  encodeCursor,
  parseLimit,
  parsePage,
  slugify,
  validateFile,
  validateLogin,
  validateMemberRole,
  validateMessageText,
  validateProfile,
  validateRegistration,
  validateRole,
  validateRoomInput,
  validateSearchQuery,
} from '../utils/validation.js';

const SEED_ROOMS = [
  { id: 'general', name: 'General', topic: 'Everyday conversation for everyone.' },
  { id: 'announcements', name: 'Announcements', topic: 'Product updates and important notices.' },
  { id: 'dev-talk', name: 'Dev Talk', topic: 'Code, architecture and shipping ideas.' },
];

let lastTimestamp = 0;
function nowIso() {
  const now = Math.max(Date.now(), lastTimestamp + 1);
  lastTimestamp = now;
  return new Date(now).toISOString();
}

export function publicUser(user, onlineUserIds = new Set()) {
  if (!user) return null;
  return {
    id: user.id,
    displayName: user.displayName,
    username: user.username,
    email: user.email,
    role: user.role,
    bio: user.bio || '',
    lastSeenAt: user.lastSeenAt || null,
    online: onlineUserIds.has(user.id),
    createdAt: user.createdAt,
  };
}

function publicMessage(message, author) {
  const deleted = Boolean(message.deletedAt);
  return {
    id: message.id,
    conversationId: message.conversationId,
    authorId: message.authorId || null,
    authorName: author?.displayName || message.authorName,
    authorUsername: author?.username || null,
    authorRole: author?.role || null,
    text: deleted ? '' : message.text || '',
    attachments: deleted ? [] : message.attachments || [],
    editedAt: message.editedAt || null,
    deletedAt: message.deletedAt || null,
    deletedBy: message.deletedBy || null,
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
  };
}

export class ChatService extends EventEmitter {
  constructor(store, { jwtSecret, adminEmail = '', seedDemoUsers = false, storeMode = store.mode } = {}) {
    super();
    if (!jwtSecret) throw new Error('JWT_SECRET is required to create ChatService.');
    this.store = store;
    this.storeMode = storeMode;
    this.jwtSecret = jwtSecret;
    this.adminEmail = adminEmail.toLowerCase();
    this.seedDemoUsers = seedDemoUsers;
    this.presence = new Map();
    this.typing = new Map();
  }

  async init() {
    const timestamp = nowIso();
    for (const room of SEED_ROOMS) {
      await this.store.insertIfAbsent('conversations', {
        ...room,
        type: 'room',
        visibility: 'public',
        ownerId: null,
        createdByName: 'NEXORA',
        participantIds: [],
        lastMessageAt: null,
        deletedAt: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    }
    if (this.seedDemoUsers) {
      for (const account of DEMO_ACCOUNTS) {
        const existing = await this.store.findOne('users', { email: account.email });
        let user = existing;
        if (!user) {
          user = await this.store.insert('users', {
            id: `demo-${account.role}`,
            displayName: account.displayName,
            username: account.username,
            email: account.email,
            passwordHash: await bcrypt.hash(account.password, 12),
            role: account.role,
            bio: 'Seeded demo account. Data may reset in demo mode.',
            lastSeenAt: null,
            createdAt: timestamp,
            updatedAt: timestamp,
          });
        }
        await this.joinSeedRooms(user.id);
      }
    }
    return this;
  }

  async joinSeedRooms(userId) {
    for (const room of SEED_ROOMS) {
      const id = `${room.id}:${userId}`;
      await this.store.insertIfAbsent('memberships', {
        id,
        conversationId: room.id,
        userId,
        role: 'member',
        joinedAt: nowIso(),
        lastReadAt: null,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      });
    }
  }

  issueToken(user) {
    return jwt.sign({ sub: user.id }, this.jwtSecret, { expiresIn: '7d', issuer: 'nexora' });
  }

  async userFromToken(token) {
    if (!token) return null;
    try {
      const payload = jwt.verify(token, this.jwtSecret, { issuer: 'nexora' });
      return this.store.get('users', payload.sub);
    } catch {
      return null;
    }
  }

  async register(input) {
    const value = validateRegistration(input);
    if (await this.store.findOne('users', { email: value.email })) {
      throw new HttpError(409, 'An account with this email already exists.');
    }
    if (await this.store.findOne('users', { username: value.username })) {
      throw new HttpError(409, 'That username is already taken.');
    }
    const timestamp = nowIso();
    const user = await this.store.insert('users', {
      id: randomUUID(),
      displayName: value.displayName,
      username: value.username,
      email: value.email,
      passwordHash: await bcrypt.hash(value.password, 12),
      role: this.adminEmail && value.email === this.adminEmail ? 'admin' : 'member',
      bio: '',
      lastSeenAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    await this.joinSeedRooms(user.id);
    return { user, token: this.issueToken(user) };
  }

  async login(input) {
    const value = validateLogin(input);
    const user = await this.store.findOne('users', { email: value.email });
    const hash = user?.passwordHash || '$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalid12';
    const ok = await bcrypt.compare(value.password, hash).catch(() => false);
    if (!user || !ok) throw new HttpError(401, 'Email or password is incorrect.');
    const updated = await this.store.update('users', user.id, { lastSeenAt: nowIso() });
    return { user: updated, token: this.issueToken(updated) };
  }

  async updateProfile(user, input) {
    return this.store.update('users', user.id, validateProfile(input));
  }

  async listUsers(currentUser, { q = '', page = 1, limit = 30, sort = 'name' } = {}) {
    const query = String(q || '')
      .trim()
      .toLowerCase();
    let users = await this.store.find('users', { sort: { displayName: 1 } });
    if (query) {
      users = users.filter((user) =>
        [user.displayName, user.username, user.email].some((field) => field.toLowerCase().includes(query)),
      );
    }
    if (sort === 'recent') users.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    else users.sort((a, b) => a.displayName.localeCompare(b.displayName));
    const pageSize = parseLimit(limit, 30, 100);
    const pageNumber = parsePage(page);
    const total = users.length;
    const online = this.onlineUserIds();
    return {
      users: users.slice((pageNumber - 1) * pageSize, pageNumber * pageSize).map((user) => publicUser(user, online)),
      page: pageNumber,
      limit: pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      currentUserId: currentUser.id,
    };
  }

  async getUser(userId) {
    const user = await this.store.get('users', userId);
    if (!user) throw new HttpError(404, 'User not found.');
    return publicUser(user, this.onlineUserIds());
  }

  async updateUserRole(actor, userId, roleInput) {
    if (actor.role !== 'admin') throw new HttpError(403, 'Only an admin can change global roles.');
    const role = validateRole(roleInput);
    const target = await this.store.get('users', userId);
    if (!target) throw new HttpError(404, 'User not found.');
    if (actor.id === target.id && role !== 'admin') throw new HttpError(400, 'You cannot demote yourself.');
    if (target.role === 'admin' && role !== 'admin') {
      const admins = await this.store.count('users', { role: 'admin' });
      if (admins <= 1) throw new HttpError(400, 'At least one admin must remain.');
    }
    const updated = await this.store.update('users', userId, { role });
    this.emitEvent('user:updated', { userIds: [userId], payload: { user: publicUser(updated, this.onlineUserIds()) } });
    return publicUser(updated, this.onlineUserIds());
  }

  emitEvent(type, { conversationId = null, userIds = [], payload = {} } = {}) {
    this.emit('event', { type, conversationId, userIds, payload });
  }

  async membership(conversationId, userId) {
    return this.store.findOne('memberships', { conversationId, userId });
  }

  async membershipsForUser(userId) {
    return this.store.find('memberships', { filter: { userId } });
  }

  canModerate(user, membership = null) {
    return (
      user.role === 'admin' ||
      user.role === 'moderator' ||
      membership?.role === 'owner' ||
      membership?.role === 'moderator'
    );
  }

  async requireConversation(conversationId, user, { memberOnly = false } = {}) {
    const conversation = await this.store.get('conversations', conversationId);
    if (!conversation || conversation.deletedAt) throw new HttpError(404, 'Conversation not found.');
    const membership = await this.membership(conversationId, user.id);
    const isParticipant = conversation.type === 'dm' && conversation.participantIds?.includes(user.id);
    const canRead =
      Boolean(membership) ||
      isParticipant ||
      (!memberOnly && conversation.type === 'room' && conversation.visibility === 'public') ||
      (!memberOnly && conversation.type === 'room' && this.canModerate(user));
    if (!canRead) throw new HttpError(403, 'You do not have access to this conversation.');
    if (memberOnly && !membership && !isParticipant) throw new HttpError(403, 'Join this room before posting.');
    return { conversation, membership };
  }

  async unreadCount(conversationId, userId, membership) {
    if (!membership) return 0;
    const filter = {
      conversationId,
      deletedAt: null,
      authorId: { $ne: userId },
    };
    if (membership.lastReadAt) filter.createdAt = { $gt: membership.lastReadAt };
    return this.store.count('messages', filter);
  }

  async serializeConversation(conversation, user, membership = undefined) {
    const member = membership === undefined ? await this.membership(conversation.id, user.id) : membership;
    const members = await this.store.find('memberships', { filter: { conversationId: conversation.id } });
    const online = this.onlineUserIds();
    let otherUser = null;
    if (conversation.type === 'dm') {
      const otherId = conversation.participantIds.find((id) => id !== user.id);
      otherUser = publicUser(await this.store.get('users', otherId), online);
    }
    const latest = await this.store.find('messages', {
      filter: { conversationId: conversation.id, deletedAt: null },
      sort: { createdAt: -1, id: -1 },
      limit: 1,
    });
    return {
      id: conversation.id,
      type: conversation.type,
      name: conversation.type === 'dm' ? otherUser?.displayName || 'Direct message' : conversation.name,
      topic: conversation.topic || '',
      visibility: conversation.visibility,
      ownerId: conversation.ownerId || null,
      createdByName: conversation.createdByName || '',
      participantIds: conversation.participantIds || [],
      otherUser,
      joined: Boolean(member),
      memberRole: member?.role || null,
      memberCount: members.length,
      onlineCount: members.filter((item) => online.has(item.userId)).length,
      unreadCount: await this.unreadCount(conversation.id, user.id, member),
      lastMessageAt: conversation.lastMessageAt || latest[0]?.createdAt || null,
      lastMessagePreview: latest[0] ? (latest[0].text || 'Attachment').slice(0, 120) : '',
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
    };
  }

  async listConversations(
    user,
    { type = 'all', q = '', filter = 'all', visibility = 'all', sort = 'recent', page = 1, limit = 50 } = {},
  ) {
    const memberships = await this.membershipsForUser(user.id);
    const membershipByConversation = new Map(memberships.map((item) => [item.conversationId, item]));
    let conversations = await this.store.find('conversations', { filter: { deletedAt: null } });
    conversations = conversations.filter((conversation) => {
      const joined = membershipByConversation.has(conversation.id);
      const participant = conversation.type === 'dm' && conversation.participantIds?.includes(user.id);
      if (conversation.type === 'dm' && !participant) return false;
      if (conversation.type === 'room' && conversation.visibility === 'private' && !joined && !this.canModerate(user))
        return false;
      if (type !== 'all' && conversation.type !== type) return false;
      if (filter === 'joined' && !joined && !participant) return false;
      if (filter === 'discoverable' && (joined || conversation.type !== 'room' || conversation.visibility !== 'public'))
        return false;
      if (visibility !== 'all' && conversation.visibility !== visibility) return false;
      return true;
    });

    const serialized = [];
    for (const conversation of conversations) {
      serialized.push(
        await this.serializeConversation(conversation, user, membershipByConversation.get(conversation.id) || null),
      );
    }
    const query = String(q || '')
      .trim()
      .toLowerCase();
    const filtered = query
      ? serialized.filter((item) =>
          [item.name, item.topic, item.otherUser?.username || ''].some((field) => field.toLowerCase().includes(query)),
        )
      : serialized;
    if (sort === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === 'members') filtered.sort((a, b) => b.memberCount - a.memberCount || a.name.localeCompare(b.name));
    else
      filtered.sort((a, b) =>
        String(b.lastMessageAt || b.createdAt).localeCompare(String(a.lastMessageAt || a.createdAt)),
      );

    const pageSize = parseLimit(limit, 50, 100);
    const pageNumber = parsePage(page);
    return {
      conversations: filtered.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
      page: pageNumber,
      limit: pageSize,
      total: filtered.length,
      totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
    };
  }

  async createRoom(user, input) {
    const value = validateRoomInput(input);
    const base = slugify(value.name);
    let id = base;
    if (await this.store.get('conversations', id)) id = `${base}-${randomUUID().slice(0, 6)}`;
    const timestamp = nowIso();
    const conversation = await this.store.insert('conversations', {
      id,
      type: 'room',
      ...value,
      ownerId: user.id,
      createdByName: user.displayName,
      participantIds: [],
      lastMessageAt: null,
      deletedAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    const membership = await this.store.insert('memberships', {
      id: `${id}:${user.id}`,
      conversationId: id,
      userId: user.id,
      role: 'owner',
      joinedAt: timestamp,
      lastReadAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    const serialized = await this.serializeConversation(conversation, user, membership);
    this.emitEvent('conversation:created', {
      conversationId: id,
      userIds: [user.id],
      payload: { conversation: serialized },
    });
    return serialized;
  }

  async createDm(user, otherUserId) {
    if (!otherUserId || otherUserId === user.id) throw new HttpError(400, 'Choose another user for a direct message.');
    const other = await this.store.get('users', otherUserId);
    if (!other) throw new HttpError(404, 'User not found.');
    const participantIds = [user.id, other.id].sort();
    const participantKey = participantIds.join(':');
    let conversation = await this.store.findOne('conversations', { participantKey });
    if (!conversation) {
      const timestamp = nowIso();
      conversation = await this.store.insert('conversations', {
        id: `dm-${randomUUID()}`,
        type: 'dm',
        name: '',
        topic: '',
        visibility: 'private',
        ownerId: null,
        createdByName: user.displayName,
        participantIds,
        participantKey,
        lastMessageAt: null,
        deletedAt: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      for (const participantId of participantIds) {
        await this.store.insertIfAbsent('memberships', {
          id: `${conversation.id}:${participantId}`,
          conversationId: conversation.id,
          userId: participantId,
          role: 'member',
          joinedAt: timestamp,
          lastReadAt: timestamp,
          createdAt: timestamp,
          updatedAt: timestamp,
        });
      }
      this.emitEvent('conversation:created', {
        conversationId: conversation.id,
        userIds: participantIds,
        payload: { conversationId: conversation.id },
      });
    }
    return this.serializeConversation(conversation, user);
  }

  async getConversation(user, conversationId) {
    const { conversation, membership } = await this.requireConversation(conversationId, user);
    return this.serializeConversation(conversation, user, membership);
  }

  async updateRoom(user, roomId, input) {
    const { conversation, membership } = await this.requireConversation(roomId, user);
    if (conversation.type !== 'room') throw new HttpError(400, 'Only rooms can be updated.');
    if (!this.canModerate(user, membership))
      throw new HttpError(403, 'Only the room owner, a moderator, or an admin can update this room.');
    const updated = await this.store.update('conversations', roomId, validateRoomInput(input, { partial: true }));
    const serialized = await this.serializeConversation(updated, user, membership);
    this.emitEvent('conversation:updated', { conversationId: roomId, payload: { conversation: serialized } });
    return serialized;
  }

  async archiveRoom(user, roomId) {
    const { conversation, membership } = await this.requireConversation(roomId, user);
    if (conversation.type !== 'room') throw new HttpError(400, 'Direct messages cannot be archived.');
    if (!(user.role === 'admin' || membership?.role === 'owner')) {
      throw new HttpError(403, 'Only the room owner or an admin can archive this room.');
    }
    await this.store.update('conversations', roomId, { deletedAt: nowIso() });
    this.emitEvent('conversation:deleted', { conversationId: roomId, payload: { conversationId: roomId } });
    return { archived: true, conversationId: roomId };
  }

  async joinRoom(user, roomId) {
    const conversation = await this.store.get('conversations', roomId);
    if (!conversation || conversation.deletedAt || conversation.type !== 'room')
      throw new HttpError(404, 'Room not found.');
    if (conversation.visibility === 'private' && !this.canModerate(user)) {
      throw new HttpError(403, 'This is a private room. Ask the owner or a moderator to add you.');
    }
    const timestamp = nowIso();
    const membership = await this.store.insertIfAbsent('memberships', {
      id: `${roomId}:${user.id}`,
      conversationId: roomId,
      userId: user.id,
      role: 'member',
      joinedAt: timestamp,
      lastReadAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    const serialized = await this.serializeConversation(conversation, user, membership);
    this.emitEvent('conversation:updated', {
      conversationId: roomId,
      userIds: [user.id],
      payload: { conversation: serialized },
    });
    return serialized;
  }

  async leaveRoom(user, roomId) {
    const { conversation, membership } = await this.requireConversation(roomId, user, { memberOnly: true });
    if (conversation.type === 'dm') throw new HttpError(400, 'Direct messages cannot be left.');
    await this.store.remove('memberships', membership.id);
    if (membership.role === 'owner') {
      const remaining = await this.store.find('memberships', {
        filter: { conversationId: roomId },
        sort: { joinedAt: 1 },
      });
      const successor = remaining.find((item) => item.role === 'moderator') || remaining[0];
      if (successor) {
        await this.store.update('memberships', successor.id, { role: 'owner' });
        await this.store.update('conversations', roomId, { ownerId: successor.userId });
      } else {
        await this.store.update('conversations', roomId, { ownerId: null });
      }
    }
    this.emitEvent('conversation:updated', {
      conversationId: roomId,
      userIds: [user.id],
      payload: { conversationId: roomId },
    });
    return { left: true, conversationId: roomId };
  }

  async listMembers(user, conversationId) {
    await this.requireConversation(conversationId, user);
    const memberships = await this.store.find('memberships', { filter: { conversationId }, sort: { joinedAt: 1 } });
    const online = this.onlineUserIds();
    const members = [];
    for (const membership of memberships) {
      const memberUser = await this.store.get('users', membership.userId);
      if (memberUser)
        members.push({ ...publicUser(memberUser, online), memberRole: membership.role, joinedAt: membership.joinedAt });
    }
    return members;
  }

  async addMember(actor, conversationId, userId, roleInput = 'member') {
    const { conversation, membership } = await this.requireConversation(conversationId, actor);
    if (conversation.type !== 'room') throw new HttpError(400, 'Members cannot be added to a direct message.');
    if (!this.canModerate(actor, membership))
      throw new HttpError(403, 'Only the owner, a moderator, or an admin can add members.');
    const role = validateMemberRole(roleInput);
    if (role === 'owner' && actor.role !== 'admin' && membership?.role !== 'owner') {
      throw new HttpError(403, 'Only the current owner or an admin can assign ownership.');
    }
    const target = await this.store.get('users', userId);
    if (!target) throw new HttpError(404, 'User not found.');
    const timestamp = nowIso();
    const added = await this.store.insertIfAbsent('memberships', {
      id: `${conversationId}:${userId}`,
      conversationId,
      userId,
      role,
      joinedAt: timestamp,
      lastReadAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    this.emitEvent('conversation:updated', { conversationId, userIds: [userId], payload: { conversationId } });
    return { ...publicUser(target, this.onlineUserIds()), memberRole: added.role, joinedAt: added.joinedAt };
  }

  async updateMemberRole(actor, conversationId, userId, roleInput) {
    const { conversation, membership } = await this.requireConversation(conversationId, actor);
    if (conversation.type !== 'room') throw new HttpError(400, 'Direct messages do not have member roles.');
    if (!this.canModerate(actor, membership))
      throw new HttpError(403, 'Only the owner, a moderator, or an admin can change member roles.');
    const role = validateMemberRole(roleInput);
    const targetMembership = await this.membership(conversationId, userId);
    if (!targetMembership) throw new HttpError(404, 'Member not found.');
    if (targetMembership.role === 'owner' && role !== 'owner') {
      const owners = await this.store.count('memberships', { conversationId, role: 'owner' });
      if (owners <= 1) throw new HttpError(400, 'Assign another owner before demoting the only owner.');
    }
    const updated = await this.store.update('memberships', targetMembership.id, { role });
    if (role === 'owner') await this.store.update('conversations', conversationId, { ownerId: userId });
    this.emitEvent('conversation:updated', { conversationId, userIds: [userId], payload: { conversationId } });
    return updated;
  }

  async serializeMessages(messages) {
    const authorIds = [...new Set(messages.map((message) => message.authorId).filter(Boolean))];
    const authors = new Map();
    for (const authorId of authorIds) authors.set(authorId, await this.store.get('users', authorId));
    return messages.map((message) => publicMessage(message, authors.get(message.authorId)));
  }

  async listMessages(user, conversationId, { cursor = '', limit = 50 } = {}) {
    const { conversation, membership } = await this.requireConversation(conversationId, user);
    const pageSize = parseLimit(limit, 50, 100);
    const decoded = decodeCursor(cursor);
    const filter = { conversationId };
    if (decoded) {
      filter.$or = [
        { createdAt: { $lt: decoded.createdAt } },
        { $and: [{ createdAt: decoded.createdAt }, { id: { $lt: decoded.id } }] },
      ];
    }
    const found = await this.store.find('messages', {
      filter,
      sort: { createdAt: -1, id: -1 },
      limit: pageSize + 1,
    });
    const hasMore = found.length > pageSize;
    const page = found.slice(0, pageSize).reverse();
    return {
      conversation: await this.serializeConversation(conversation, user, membership),
      messages: await this.serializeMessages(page),
      nextCursor: hasMore && page.length ? encodeCursor(page[0]) : null,
      typing: this.listTyping(conversationId, user.id),
      presence: this.listPresence(),
    };
  }

  async postMessage(user, conversationId, { text: rawText = '', file = null } = {}) {
    const { membership } = await this.requireConversation(conversationId, user, { memberOnly: true });
    const validatedFile = validateFile(file);
    const text = validateMessageText(rawText, { allowEmpty: Boolean(validatedFile) });
    const timestamp = nowIso();
    const messageId = randomUUID();
    let attachment = null;
    if (validatedFile) {
      attachment = await this.store.insert('attachments', {
        id: randomUUID(),
        conversationId,
        messageId,
        uploaderId: user.id,
        filename: validatedFile.filename,
        mime: validatedFile.mime,
        size: validatedFile.size,
        sha256: createHash('sha256').update(validatedFile.buffer).digest('hex'),
        data: validatedFile.buffer,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    }
    const attachmentMeta = attachment
      ? [
          {
            id: attachment.id,
            filename: attachment.filename,
            mime: attachment.mime,
            size: attachment.size,
            sha256: attachment.sha256,
          },
        ]
      : [];
    let message;
    try {
      message = await this.store.insert('messages', {
        id: messageId,
        conversationId,
        authorId: user.id,
        authorName: user.displayName,
        text,
        attachmentIds: attachment ? [attachment.id] : [],
        attachments: attachmentMeta,
        editedAt: null,
        deletedAt: null,
        deletedBy: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    } catch (error) {
      if (attachment) await this.store.remove('attachments', attachment.id);
      throw error;
    }
    await this.store.update('conversations', conversationId, { lastMessageAt: timestamp });
    if (membership) await this.store.update('memberships', membership.id, { lastReadAt: timestamp });
    const serialized = publicMessage(message, user);
    this.emitEvent('message:new', { conversationId, payload: { message: serialized, conversationId } });
    return serialized;
  }

  async editMessage(user, messageId, rawText) {
    const message = await this.store.get('messages', messageId);
    if (!message || message.deletedAt) throw new HttpError(404, 'Message not found.');
    if (message.authorId !== user.id) throw new HttpError(403, 'You can edit only your own messages.');
    const text = validateMessageText(rawText, { allowEmpty: Boolean(message.attachmentIds?.length) });
    const updated = await this.store.update('messages', messageId, { text, editedAt: nowIso() });
    const serialized = publicMessage(updated, user);
    this.emitEvent('message:updated', { conversationId: message.conversationId, payload: { message: serialized } });
    return serialized;
  }

  async deleteMessage(user, messageId) {
    const message = await this.store.get('messages', messageId);
    if (!message || message.deletedAt) throw new HttpError(404, 'Message not found.');
    const membership = await this.membership(message.conversationId, user.id);
    const conversation = await this.store.get('conversations', message.conversationId);
    const isDmParticipant = conversation?.type === 'dm' && conversation.participantIds?.includes(user.id);
    if (message.authorId !== user.id && !this.canModerate(user, membership)) {
      throw new HttpError(403, 'You cannot delete this message.');
    }
    if (conversation?.type === 'dm' && message.authorId !== user.id && user.role !== 'admin') {
      throw new HttpError(403, 'Only the author or an admin can delete a direct message.');
    }
    if (!membership && !isDmParticipant && user.role !== 'admin')
      throw new HttpError(403, 'You do not have access to this conversation.');
    const updated = await this.store.update('messages', messageId, { deletedAt: nowIso(), deletedBy: user.id });
    const serialized = publicMessage(updated, await this.store.get('users', message.authorId));
    this.emitEvent('message:deleted', { conversationId: message.conversationId, payload: { message: serialized } });
    return serialized;
  }

  async searchMessages(user, rawQuery, { conversationId = null, cursor = '', limit = 20 } = {}) {
    const result = validateSearchQuery(rawQuery);
    if (!result.ok) throw new HttpError(400, result.error);
    const memberships = await this.membershipsForUser(user.id);
    let accessibleIds = memberships.map((item) => item.conversationId);
    if (conversationId) {
      await this.requireConversation(conversationId, user, { memberOnly: true });
      accessibleIds = [conversationId];
    }
    if (!accessibleIds.length) return { query: result.value, results: [], nextCursor: null, count: 0 };
    const pageSize = parseLimit(limit, 20, 50);
    const decoded = decodeCursor(cursor);
    const filter = {
      conversationId: { $in: accessibleIds },
      deletedAt: null,
      $or: [{ text: { $contains: result.value } }, { authorName: { $contains: result.value } }],
    };
    if (decoded) {
      filter.$and = [
        {
          $or: [
            { createdAt: { $lt: decoded.createdAt } },
            { $and: [{ createdAt: decoded.createdAt }, { id: { $lt: decoded.id } }] },
          ],
        },
      ];
    }
    const found = await this.store.find('messages', {
      filter,
      sort: { createdAt: -1, id: -1 },
      limit: pageSize + 1,
    });
    const hasMore = found.length > pageSize;
    const page = found.slice(0, pageSize);
    const conversations = new Map();
    for (const id of [...new Set(page.map((message) => message.conversationId))]) {
      const conversation = await this.store.get('conversations', id);
      conversations.set(id, conversation ? await this.serializeConversation(conversation, user) : null);
    }
    const serialized = await this.serializeMessages(page);
    return {
      query: result.value,
      results: serialized.map((message) => ({
        ...message,
        conversationName: conversations.get(message.conversationId)?.name || 'Conversation',
        conversationType: conversations.get(message.conversationId)?.type || 'room',
      })),
      nextCursor: hasMore && page.length ? encodeCursor(page[page.length - 1]) : null,
      count: page.length,
    };
  }

  async markRead(user, conversationId) {
    const { membership } = await this.requireConversation(conversationId, user, { memberOnly: true });
    const timestamp = nowIso();
    await this.store.update('memberships', membership.id, { lastReadAt: timestamp });
    this.emitEvent('unread:update', {
      conversationId,
      userIds: [user.id],
      payload: { conversationId, unreadCount: 0 },
    });
    return { conversationId, unreadCount: 0, lastReadAt: timestamp };
  }

  async downloadAttachment(user, attachmentId) {
    const attachment = await this.store.get('attachments', attachmentId);
    if (!attachment) throw new HttpError(404, 'Attachment not found.');
    const message = attachment.messageId ? await this.store.get('messages', attachment.messageId) : null;
    if (message?.deletedAt && user.role !== 'admin') throw new HttpError(404, 'Attachment not found.');
    await this.requireConversation(attachment.conversationId, user, { memberOnly: true });
    const data = Buffer.isBuffer(attachment.data) ? attachment.data : Buffer.from(attachment.data || []);
    if (!data.length) throw new HttpError(404, 'Attachment data is unavailable.');
    return { ...attachment, data };
  }

  onlineUserIds() {
    const cutoff = Date.now() - 20000;
    for (const [userId, entry] of this.presence) {
      if (!entry.sockets.size && entry.lastSeenAt < cutoff) this.presence.delete(userId);
    }
    return new Set(this.presence.keys());
  }

  async heartbeat(user, conversationId = null) {
    const existing = this.presence.get(user.id) || {
      user,
      sockets: new Set(),
      lastSeenAt: Date.now(),
      conversationId: null,
    };
    existing.user = user;
    existing.lastSeenAt = Date.now();
    existing.conversationId = conversationId;
    this.presence.set(user.id, existing);
    await this.store.update('users', user.id, { lastSeenAt: nowIso() });
    return this.listPresence();
  }

  socketConnected(user, socketId) {
    const existing = this.presence.get(user.id) || {
      user,
      sockets: new Set(),
      lastSeenAt: Date.now(),
      conversationId: null,
    };
    existing.user = user;
    existing.sockets.add(socketId);
    existing.lastSeenAt = Date.now();
    this.presence.set(user.id, existing);
    this.emitEvent('presence:update', { payload: { presence: this.listPresence() } });
  }

  socketDisconnected(userId, socketId) {
    const existing = this.presence.get(userId);
    if (!existing) return;
    existing.sockets.delete(socketId);
    existing.lastSeenAt = Date.now();
    if (!existing.sockets.size) this.presence.delete(userId);
    this.emitEvent('presence:update', { payload: { presence: this.listPresence() } });
  }

  listPresence() {
    const online = this.onlineUserIds();
    return [...this.presence.values()]
      .filter((entry) => online.has(entry.user.id))
      .map((entry) => ({ ...publicUser(entry.user, online), conversationId: entry.conversationId || null }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  async setTyping(user, conversationId, typing) {
    await this.requireConversation(conversationId, user, { memberOnly: true });
    if (!this.typing.has(conversationId)) this.typing.set(conversationId, new Map());
    const roomTyping = this.typing.get(conversationId);
    if (typing)
      roomTyping.set(user.id, { userId: user.id, displayName: user.displayName, expiresAt: Date.now() + 4000 });
    else roomTyping.delete(user.id);
    const users = this.listTyping(conversationId);
    this.emitEvent('typing:update', { conversationId, payload: { conversationId, typing: users } });
    return users;
  }

  listTyping(conversationId, excludeUserId = null) {
    const roomTyping = this.typing.get(conversationId);
    if (!roomTyping) return [];
    const now = Date.now();
    for (const [userId, entry] of roomTyping) {
      if (entry.expiresAt <= now) roomTyping.delete(userId);
    }
    return [...roomTyping.values()].filter((entry) => entry.userId !== excludeUserId);
  }

  async counts() {
    const [users, conversations, messages, attachments] = await Promise.all([
      this.store.count('users'),
      this.store.count('conversations', { deletedAt: null }),
      this.store.count('messages', { deletedAt: null }),
      this.store.count('attachments'),
    ]);
    return { users, conversations, messages, attachments };
  }
}
