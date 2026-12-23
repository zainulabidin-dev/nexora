import { io } from 'socket.io-client';

// Transport selection:
// - VITE_SERVER_URL set  -> Socket.io against that persistent server.
// - Production, no URL   -> same-origin REST polling (serverless hosting
//   cannot hold a persistent socket). The UI labels this honestly.
// - Local dev, no URL    -> Socket.io against the local server on :4000.
const configuredUrl = import.meta.env.VITE_SERVER_URL || '';
export const TRANSPORT = configuredUrl || !import.meta.env.PROD ? 'socket' : 'polling';
export const SERVER_URL = configuredUrl || (import.meta.env.PROD ? '' : 'http://localhost:4000');
export const API_BASE = TRANSPORT === 'polling' ? '' : SERVER_URL;

export function createSocket() {
  return io(SERVER_URL, { autoConnect: false, reconnectionAttempts: 5 });
}

export async function apiFetch(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}
