import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, createSocket, TRANSPORT } from '../lib/socket.js';

const POLL_MS = 2000;

function mergeMessages(existing = [], incoming = []) {
  const byId = new Map(existing.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * Owns chat state: session, rooms, presence, per-room messages, typing
 * and unread counts.
 *
 * Two transports, same UI:
 * - 'socket'  — Socket.io against a persistent server (local/self-hosted,
 *   or production when VITE_SERVER_URL points at one).
 * - 'polling' — same-origin REST polling every ~2s for serverless hosting
 *   (Vercel), where no persistent socket can be held. Presence uses a
 *   heartbeat; the UI labels this mode "Live demo (polling)".
 */
export function useChat() {
  const socketRef = useRef(null);
  const sessionIdRef = useRef(null);
  const pollTimerRef = useRef(null);
  const activeRoomRef = useRef(null);
  const nameRef = useRef('');
  const roomCountsRef = useRef({});
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [rooms, setRooms] = useState([]);
  const [presence, setPresence] = useState([]);
  const [activeRoomId, setActiveRoomId] = useState(null);
  const [messagesByRoom, setMessagesByRoom] = useState({});
  const [typingByRoom, setTypingByRoom] = useState({});
  const [unreadByRoom, setUnreadByRoom] = useState({});
  const [loadingRoom, setLoadingRoom] = useState(false);

  useEffect(() => {
    activeRoomRef.current = activeRoomId;
  }, [activeRoomId]);

  const applyRooms = useCallback((list) => {
    if (TRANSPORT === 'polling') {
      setUnreadByRoom((prev) => {
        const next = { ...prev };
        for (const room of list) {
          const before = roomCountsRef.current[room.id];
          if (before !== undefined && room.messageCount > before && room.id !== activeRoomRef.current) {
            next[room.id] = (next[room.id] || 0) + (room.messageCount - before);
          }
          roomCountsRef.current[room.id] = room.messageCount;
        }
        return next;
      });
    }
    setRooms(list);
  }, []);

  const pollOnce = useCallback(async () => {
    const roomId = activeRoomRef.current;
    const heartbeat = await apiFetch('/api/presence', {
      method: 'POST',
      body: JSON.stringify({ sessionId: sessionIdRef.current, name: nameRef.current, roomId }),
    });
    setPresence(heartbeat.presence);
    applyRooms(heartbeat.rooms);
    if (roomId) {
      const history = await apiFetch(`/api/rooms/${roomId}/messages`);
      setMessagesByRoom((prev) => ({ ...prev, [roomId]: mergeMessages(prev[roomId], history.messages) }));
      setTypingByRoom((prev) => ({ ...prev, [roomId]: history.typing || [] }));
      if (history.presence) setPresence(history.presence);
    }
  }, [applyRooms]);

  const joinPolling = useCallback(
    async (displayName) => {
      sessionIdRef.current =
        globalThis.crypto?.randomUUID?.() || `session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      nameRef.current = displayName;
      try {
        const heartbeat = await apiFetch('/api/presence', {
          method: 'POST',
          body: JSON.stringify({ sessionId: sessionIdRef.current, name: displayName, roomId: null }),
        });
        setName(heartbeat.user.name);
        nameRef.current = heartbeat.user.name;
        setPresence(heartbeat.presence);
        applyRooms(heartbeat.rooms);
        setStatus('online');
        pollTimerRef.current = setInterval(() => {
          pollOnce().catch(() => {});
        }, POLL_MS);
      } catch {
        setStatus('error');
        setError('Could not reach the NEXORA server. Check your connection, then try again.');
      }
    },
    [applyRooms, pollOnce],
  );

  const join = useCallback(
    (displayName) => {
      setStatus('connecting');
      setError('');
      if (TRANSPORT === 'polling') {
        joinPolling(displayName);
        return;
      }
      const socket = createSocket();
      socketRef.current = socket;
      socket.on('connect', () => socket.emit('user:join', { name: displayName }));
      socket.on('connect_error', () => {
        setStatus('error');
        setError('Could not reach the NEXORA server. Check that it is running, then try again.');
      });
      socket.on('session:ready', (session) => {
        setName(session.name);
        nameRef.current = session.name;
        setStatus('online');
      });
      socket.on('rooms:list', (list) => applyRooms(list));
      socket.on('room:created', (room) =>
        setRooms((prev) => (prev.some((r) => r.id === room.id) ? prev : [...prev, room])),
      );
      socket.on('presence:list', (list) => setPresence(list));
      socket.on('room:history', ({ room, messages }) => {
        setMessagesByRoom((prev) => ({ ...prev, [room.id]: messages }));
        setLoadingRoom(false);
      });
      socket.on('message:new', (message) => {
        setMessagesByRoom((prev) => ({
          ...prev,
          [message.roomId]: mergeMessages(prev[message.roomId], [message]),
        }));
        if (message.roomId !== activeRoomRef.current) {
          setUnreadByRoom((prev) => ({ ...prev, [message.roomId]: (prev[message.roomId] || 0) + 1 }));
        }
      });
      socket.on('typing:update', ({ roomId, name: typer, typing }) => {
        setTypingByRoom((prev) => {
          const current = new Set(prev[roomId] || []);
          if (typing) current.add(typer);
          else current.delete(typer);
          return { ...prev, [roomId]: [...current] };
        });
      });
      socket.on('error:notice', ({ error: message }) => setError(message));
      socket.connect();
    },
    [applyRooms, joinPolling],
  );

  useEffect(
    () => () => {
      socketRef.current?.disconnect();
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    },
    [],
  );

  const openRoom = useCallback(async (roomId) => {
    setActiveRoomId(roomId);
    activeRoomRef.current = roomId;
    setUnreadByRoom((prev) => ({ ...prev, [roomId]: 0 }));
    setLoadingRoom(true);
    if (TRANSPORT === 'polling') {
      try {
        const history = await apiFetch(`/api/rooms/${roomId}/messages`);
        setMessagesByRoom((prev) => ({ ...prev, [roomId]: history.messages }));
        setTypingByRoom((prev) => ({ ...prev, [roomId]: history.typing || [] }));
        if (history.presence) setPresence(history.presence);
        roomCountsRef.current[roomId] = history.messages.length;
      } catch (err) {
        setError(err.message);
      } finally {
        setLoadingRoom(false);
      }
      return;
    }
    socketRef.current?.emit('room:join', { roomId });
  }, []);

  const createRoom = useCallback(
    async (roomName, topic) => {
      if (TRANSPORT === 'polling') {
        try {
          const { room } = await apiFetch('/api/rooms', {
            method: 'POST',
            body: JSON.stringify({ name: roomName, topic, createdBy: nameRef.current }),
          });
          setRooms((prev) => (prev.some((r) => r.id === room.id) ? prev : [...prev, room]));
          roomCountsRef.current[room.id] = 0;
          openRoom(room.id);
        } catch (err) {
          setError(err.message);
        }
        return;
      }
      const socket = socketRef.current;
      if (!socket) return;
      const onAck = (room) => {
        socket.off('room:created:ack', onAck);
        openRoom(room.id);
      };
      socket.on('room:created:ack', onAck);
      socket.emit('room:create', { name: roomName, topic });
    },
    [openRoom],
  );

  const sendMessage = useCallback(async (text) => {
    const roomId = activeRoomRef.current;
    if (!roomId || !text.trim()) return;
    if (TRANSPORT === 'polling') {
      try {
        const { message } = await apiFetch(`/api/rooms/${roomId}/messages`, {
          method: 'POST',
          body: JSON.stringify({ author: nameRef.current, text: text.trim() }),
        });
        setMessagesByRoom((prev) => ({ ...prev, [roomId]: mergeMessages(prev[roomId], [message]) }));
        roomCountsRef.current[roomId] = (roomCountsRef.current[roomId] || 0) + 1;
        apiFetch('/api/typing', {
          method: 'POST',
          body: JSON.stringify({ sessionId: sessionIdRef.current, name: nameRef.current, roomId, typing: false }),
        }).catch(() => {});
      } catch (err) {
        setError(err.message);
      }
      return;
    }
    socketRef.current?.emit('message:send', { roomId, text: text.trim() });
    socketRef.current?.emit('typing:stop', { roomId });
  }, []);

  const setTyping = useCallback((typing) => {
    const roomId = activeRoomRef.current;
    if (!roomId) return;
    if (TRANSPORT === 'polling') {
      apiFetch('/api/typing', {
        method: 'POST',
        body: JSON.stringify({ sessionId: sessionIdRef.current, name: nameRef.current, roomId, typing }),
      }).catch(() => {});
      return;
    }
    socketRef.current?.emit(typing ? 'typing:start' : 'typing:stop', { roomId });
  }, []);

  /** REST message search; works in both socket and polling transports. */
  const searchMessages = useCallback(async (query, roomId = null) => {
    const params = new URLSearchParams({ q: query });
    if (roomId) params.set('roomId', roomId);
    return apiFetch(`/api/messages/search?${params.toString()}`);
  }, []);

  const activeRoom = useMemo(() => rooms.find((room) => room.id === activeRoomId) || null, [rooms, activeRoomId]);
  const messages = messagesByRoom[activeRoomId] || [];
  const typingUsers = (typingByRoom[activeRoomId] || []).filter((typer) => typer !== name);

  return {
    status,
    error,
    name,
    rooms,
    presence,
    activeRoom,
    activeRoomId,
    messages,
    typingUsers,
    unreadByRoom,
    loadingRoom,
    transport: TRANSPORT,
    join,
    openRoom,
    createRoom,
    sendMessage,
    setTyping,
    searchMessages,
  };
}
