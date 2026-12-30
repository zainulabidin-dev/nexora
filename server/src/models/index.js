import mongoose from 'mongoose';

const base = {
  _id: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
};

function model(name, collection, fields, indexes = []) {
  if (mongoose.models[name]) return mongoose.models[name];
  const schema = new mongoose.Schema({ ...base, ...fields }, { collection, strict: false, versionKey: false });
  for (const [keys, options] of indexes) schema.index(keys, options);
  return mongoose.model(name, schema);
}

export const UserModel = model(
  'NexoraUserV2',
  'nexora_users',
  {
    displayName: { type: String, required: true, trim: true, maxlength: 48 },
    username: { type: String, required: true, lowercase: true, trim: true, maxlength: 32 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['member', 'moderator', 'admin'], default: 'member', index: true },
    bio: { type: String, default: '', maxlength: 240 },
    lastSeenAt: { type: Date, default: null },
  },
  [
    [{ email: 1 }, { unique: true }],
    [{ username: 1 }, { unique: true }],
    [{ displayName: 1 }, {}],
  ],
);

export const ConversationModel = model(
  'NexoraConversationV2',
  'nexora_conversations',
  {
    type: { type: String, enum: ['room', 'dm'], required: true, index: true },
    name: { type: String, default: '', trim: true, maxlength: 64 },
    topic: { type: String, default: '', trim: true, maxlength: 180 },
    visibility: { type: String, enum: ['public', 'private'], default: 'private', index: true },
    ownerId: { type: String, default: null, index: true },
    createdByName: { type: String, default: '' },
    participantIds: { type: [String], default: [] },
    participantKey: { type: String },
    lastMessageAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
  },
  [
    [{ type: 1, visibility: 1, lastMessageAt: -1 }, {}],
    [{ participantKey: 1 }, { unique: true, partialFilterExpression: { participantKey: { $type: 'string' } } }],
    [{ name: 1 }, {}],
  ],
);

export const MembershipModel = model(
  'NexoraMembershipV2',
  'nexora_memberships',
  {
    conversationId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    role: { type: String, enum: ['member', 'moderator', 'owner'], default: 'member' },
    joinedAt: { type: Date, default: Date.now },
    lastReadAt: { type: Date, default: null },
  },
  [
    [{ conversationId: 1, userId: 1 }, { unique: true }],
    [{ userId: 1, conversationId: 1 }, {}],
  ],
);

export const MessageModel = model(
  'NexoraMessageV2',
  'nexora_messages',
  {
    conversationId: { type: String, required: true },
    authorId: { type: String, default: null },
    authorName: { type: String, required: true },
    text: { type: String, default: '', maxlength: 4000 },
    attachmentIds: { type: [String], default: [] },
    attachments: { type: [mongoose.Schema.Types.Mixed], default: [] },
    editedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: String, default: null },
  },
  [
    [{ conversationId: 1, createdAt: -1, _id: -1 }, {}],
    [{ authorId: 1, createdAt: -1 }, {}],
    [{ text: 1 }, {}],
  ],
);

export const AttachmentModel = model(
  'NexoraAttachmentV2',
  'nexora_attachments',
  {
    conversationId: { type: String, required: true, index: true },
    messageId: { type: String, default: null, index: true },
    uploaderId: { type: String, required: true, index: true },
    filename: { type: String, required: true, maxlength: 180 },
    mime: { type: String, required: true },
    size: { type: Number, required: true, min: 1 },
    sha256: { type: String, required: true },
    data: { type: Buffer, required: true, select: false },
  },
  [[{ conversationId: 1, createdAt: -1 }, {}]],
);

export const MODELS = {
  users: UserModel,
  conversations: ConversationModel,
  memberships: MembershipModel,
  messages: MessageModel,
  attachments: AttachmentModel,
};
