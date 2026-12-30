export const ROLES = ['member', 'moderator', 'admin'];
export const MEMBER_ROLES = ['member', 'moderator', 'owner'];
export const LIMITS = {
  displayName: 48,
  username: 32,
  email: 254,
  passwordMin: 8,
  passwordMax: 128,
  bio: 240,
  roomName: 64,
  roomTopic: 180,
  message: 4000,
  searchQuery: 120,
  fileBytes: 2 * 1024 * 1024,
};
export const ALLOWED_FILE_TYPES = {
  'text/plain': ['.txt'],
  'application/pdf': ['.pdf'],
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/gif': ['.gif'],
  'image/webp': ['.webp'],
  'application/zip': ['.zip'],
};
export const DEMO_ACCOUNTS = [
  {
    displayName: 'Demo Admin',
    username: 'demo-admin',
    email: 'admin@nexora.demo',
    password: 'Admin123!',
    role: 'admin',
  },
  {
    displayName: 'Demo Moderator',
    username: 'demo-moderator',
    email: 'moderator@nexora.demo',
    password: 'Moderator123!',
    role: 'moderator',
  },
  {
    displayName: 'Demo Member',
    username: 'demo-member',
    email: 'member@nexora.demo',
    password: 'Member123!',
    role: 'member',
  },
];
