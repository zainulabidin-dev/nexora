import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, createSocket, TRANSPORT } from '../lib/socket.js';

const POLL_MS = 2000;

function mergeMessages(existing = [], incoming = []) {
  const byId = new Map(existing.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export function useChat() {
  const socketRef = useRef(null);
  const activeIdRef = useRef(null);
  const userRef = useRef(null);
  const [authStatus, setAuthStatus] = useState('loading');
  const [user, setUser] = useState(null);
  const [demo, setDemo] = useState(false);
  const [error, setError] = useState('');
  const [toasts, setToasts] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [presence, setPresence] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [members, setMembers] = useState([]);
  const [typingUsers, setTypingUsers] = useState([]);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const notify = useCallback((message, tone = 'success') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((current) => [...current.slice(-3), { id, message, tone }]);
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 4200);
  }, []);

  const refreshConversations = useCallback(async () => {
    const data = await apiFetch('/api/conversations?limit=100&sort=recent');
    setConversations(data.conversations);
    setPresence(data.presence || []);
    setDemo(Boolean(data.demo));
    return data.conversations;
  }, []);

  const loadMembers = useCallback(async (conversationId) => {
    const data = await apiFetch(`/api/conversations/${conversationId}/members`);
    setMembers(data.members);
    return data.members;
  }, []);

  const loadConversation = useCallback(
    async (conversationId, { quiet = false } = {}) => {
      if (!conversationId) return null;
      activeIdRef.current = conversationId;
      setActiveId(conversationId);
      if (!quiet) setLoadingMessages(true);
      try {
        const data = await apiFetch(`/api/conversations/${conversationId}/messages?limit=50`);
        setActiveConversation(data.conversation);
        setMessages((current) => (quiet ? mergeMessages(current, data.messages) : data.messages));
        setNextCursor(data.nextCursor);
        setTypingUsers((data.typing || []).filter((item) => item.userId !== userRef.current?.id));
        setPresence(data.presence || []);
        await loadMembers(conversationId).catch(() => setMembers([]));
        if (data.conversation.joined) {
          await apiFetch(`/api/conversations/${conversationId}/read`, { method: 'POST', body: '{}' }).catch(() => {});
          setConversations((current) =>
            current.map((item) => (item.id === conversationId ? { ...item, unreadCount: 0 } : item)),
          );
        }
        return data.conversation;
      } catch (err) {
        setError(err.message);
        throw err;
      } finally {
        if (!quiet) setLoadingMessages(false);
      }
    },
    [loadMembers],
  );

  const loadOlder = useCallback(async () => {
    if (!activeIdRef.current || !nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const data = await apiFetch(
        `/api/conversations/${activeIdRef.current}/messages?limit=50&cursor=${encodeURIComponent(nextCursor)}`,
      );
      setMessages((current) => mergeMessages(data.messages, current));
      setNextCursor(data.nextCursor);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoadingOlder(false);
    }
  }, [nextCursor, loadingOlder, notify]);

  const connectSocket = useCallback(async () => {
    if (TRANSPORT !== 'socket' || socketRef.current) return;
    socketRef.current = { connecting: true, disconnect() {} };
    const socket = await createSocket();
    socketRef.current = socket;
    socket.on('presence:update', ({ presence: nextPresence }) => setPresence(nextPresence || []));
    socket.on('message:new', ({ message }) => {
      if (message.conversationId === activeIdRef.current) {
        setMessages((current) => mergeMessages(current, [message]));
        apiFetch(`/api/conversations/${message.conversationId}/read`, { method: 'POST', body: '{}' }).catch(() => {});
      }
      refreshConversations().catch(() => {});
    });
    socket.on('message:updated', ({ message }) => {
      if (message.conversationId === activeIdRef.current) {
        setMessages((current) => current.map((item) => (item.id === message.id ? message : item)));
      }
    });
    socket.on('message:deleted', ({ message }) => {
      if (message.conversationId === activeIdRef.current) {
        setMessages((current) => current.map((item) => (item.id === message.id ? message : item)));
      }
      refreshConversations().catch(() => {});
    });
    socket.on('typing:update', ({ conversationId, typing }) => {
      if (conversationId === activeIdRef.current) {
        setTypingUsers((typing || []).filter((item) => item.userId !== userRef.current?.id));
      }
    });
    socket.on('conversation:created', () => refreshConversations().catch(() => {}));
    socket.on('conversation:updated', () => refreshConversations().catch(() => {}));
    socket.on('conversation:deleted', () => refreshConversations().catch(() => {}));
    socket.on('unread:update', () => refreshConversations().catch(() => {}));
    socket.connect();
  }, [refreshConversations]);

  const bootstrap = useCallback(async () => {
    setAuthStatus('loading');
    try {
      const data = await apiFetch('/api/auth/me');
      setUser(data.user);
      userRef.current = data.user;
      setDemo(Boolean(data.demo));
      setAuthStatus('authenticated');
      setLoadingConversations(true);
      await refreshConversations();
      connectSocket();
    } catch (err) {
      if (err.status === 401) {
        setUser(null);
        userRef.current = null;
        setAuthStatus('anonymous');
      } else {
        setError(err.message);
        setAuthStatus('error');
      }
    } finally {
      setLoadingConversations(false);
    }
  }, [connectSocket, refreshConversations]);

  useEffect(() => {
    queueMicrotask(() => bootstrap());
  }, [bootstrap]);

  useEffect(() => {
    if (authStatus !== 'authenticated') return undefined;
    const heartbeat = async () => {
      try {
        const data = await apiFetch('/api/presence', {
          method: 'POST',
          body: JSON.stringify({ conversationId: activeIdRef.current }),
        });
        setPresence(data.presence || []);
        if (TRANSPORT === 'polling') {
          setConversations(data.conversations || []);
          if (activeIdRef.current) await loadConversation(activeIdRef.current, { quiet: true });
        }
      } catch {
        // The next heartbeat retries; visible actions still report errors.
      }
    };
    heartbeat();
    const timer = window.setInterval(heartbeat, TRANSPORT === 'polling' ? POLL_MS : 15000);
    return () => window.clearInterval(timer);
  }, [authStatus, loadConversation]);

  useEffect(
    () => () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
    },
    [],
  );

  const authenticate = useCallback(
    async (mode, payload) => {
      setError('');
      const data = await apiFetch(`/api/auth/${mode}`, { method: 'POST', body: JSON.stringify(payload) });
      setUser(data.user);
      userRef.current = data.user;
      setDemo(Boolean(data.demo));
      setAuthStatus('authenticated');
      await refreshConversations();
      connectSocket();
      notify(mode === 'register' ? 'Account created. Welcome to NEXORA.' : 'Welcome back.');
      return data.user;
    },
    [connectSocket, notify, refreshConversations],
  );

  const logout = useCallback(async () => {
    await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => {});
    socketRef.current?.disconnect();
    socketRef.current = null;
    setUser(null);
    userRef.current = null;
    setConversations([]);
    setMessages([]);
    setActiveConversation(null);
    setActiveId(null);
    activeIdRef.current = null;
    setAuthStatus('anonymous');
  }, []);

  const createRoom = useCallback(
    async (payload) => {
      const data = await apiFetch('/api/rooms', { method: 'POST', body: JSON.stringify(payload) });
      await refreshConversations();
      notify('Room created.');
      return data.conversation;
    },
    [notify, refreshConversations],
  );

  const createDm = useCallback(
    async (userId) => {
      const data = await apiFetch('/api/dms', { method: 'POST', body: JSON.stringify({ userId }) });
      await refreshConversations();
      return data.conversation;
    },
    [refreshConversations],
  );

  const joinRoom = useCallback(
    async (roomId) => {
      const data = await apiFetch(`/api/rooms/${roomId}/join`, { method: 'POST', body: '{}' });
      await refreshConversations();
      notify('Room joined.');
      return data.conversation;
    },
    [notify, refreshConversations],
  );

  const leaveRoom = useCallback(
    async (roomId) => {
      await apiFetch(`/api/rooms/${roomId}/leave`, { method: 'POST', body: '{}' });
      await refreshConversations();
      notify('You left the room.');
    },
    [notify, refreshConversations],
  );

  const updateRoom = useCallback(
    async (roomId, payload) => {
      const data = await apiFetch(`/api/rooms/${roomId}`, { method: 'PATCH', body: JSON.stringify(payload) });
      setActiveConversation(data.conversation);
      await refreshConversations();
      notify('Room updated.');
      return data.conversation;
    },
    [notify, refreshConversations],
  );

  const archiveRoom = useCallback(
    async (roomId) => {
      await apiFetch(`/api/rooms/${roomId}`, { method: 'DELETE' });
      await refreshConversations();
      notify('Room archived.');
    },
    [notify, refreshConversations],
  );

  const sendMessage = useCallback(
    async (text, file = null) => {
      const conversationId = activeIdRef.current;
      if (!conversationId) throw new Error('Choose a conversation first.');
      const form = new FormData();
      form.append('text', text || '');
      if (file) form.append('file', file);
      const data = await apiFetch(`/api/conversations/${conversationId}/messages`, { method: 'POST', body: form });
      setMessages((current) => mergeMessages(current, [data.message]));
      await refreshConversations().catch(() => {});
      return data.message;
    },
    [refreshConversations],
  );

  const editMessage = useCallback(
    async (messageId, text) => {
      const data = await apiFetch(`/api/messages/${messageId}`, { method: 'PATCH', body: JSON.stringify({ text }) });
      setMessages((current) => current.map((item) => (item.id === messageId ? data.message : item)));
      notify('Message updated.');
      return data.message;
    },
    [notify],
  );

  const deleteMessage = useCallback(
    async (messageId) => {
      const data = await apiFetch(`/api/messages/${messageId}`, { method: 'DELETE' });
      setMessages((current) => current.map((item) => (item.id === messageId ? data.message : item)));
      await refreshConversations().catch(() => {});
      notify('Message deleted.');
      return data.message;
    },
    [notify, refreshConversations],
  );

  const searchMessages = useCallback(async (query, conversationId = null) => {
    const params = new URLSearchParams({ q: query, limit: '50' });
    if (conversationId) params.set('conversationId', conversationId);
    return apiFetch(`/api/messages/search?${params.toString()}`);
  }, []);

  const listUsers = useCallback(async (query = '') => {
    const params = new URLSearchParams({ limit: '100', sort: 'name' });
    if (query) params.set('q', query);
    return apiFetch(`/api/users?${params.toString()}`);
  }, []);

  const addMember = useCallback(
    async (conversationId, userId, role = 'member') => {
      const data = await apiFetch(`/api/conversations/${conversationId}/members`, {
        method: 'POST',
        body: JSON.stringify({ userId, role }),
      });
      await loadMembers(conversationId);
      await refreshConversations();
      notify('Member added.');
      return data.member;
    },
    [loadMembers, notify, refreshConversations],
  );

  const updateMemberRole = useCallback(
    async (conversationId, userId, role) => {
      await apiFetch(`/api/conversations/${conversationId}/members/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      await loadMembers(conversationId);
      notify('Member role updated.');
    },
    [loadMembers, notify],
  );

  const updateUserRole = useCallback(
    async (userId, role) => {
      const data = await apiFetch(`/api/users/${userId}/role`, { method: 'PATCH', body: JSON.stringify({ role }) });
      notify('Global role updated.');
      return data.user;
    },
    [notify],
  );

  const updateProfile = useCallback(
    async (payload) => {
      const data = await apiFetch('/api/auth/profile', { method: 'PATCH', body: JSON.stringify(payload) });
      setUser(data.user);
      userRef.current = data.user;
      notify('Profile updated.');
      return data.user;
    },
    [notify],
  );

  const setTyping = useCallback((typing) => {
    const conversationId = activeIdRef.current;
    if (!conversationId) return;
    if (TRANSPORT === 'socket' && socketRef.current?.connected) {
      socketRef.current.emit(typing ? 'typing:start' : 'typing:stop', { conversationId });
      return;
    }
    apiFetch('/api/typing', {
      method: 'POST',
      body: JSON.stringify({ conversationId, typing }),
    }).catch(() => {});
  }, []);

  const totalUnread = useMemo(
    () => conversations.reduce((sum, conversation) => sum + (conversation.unreadCount || 0), 0),
    [conversations],
  );

  return {
    authStatus,
    user,
    demo,
    error,
    toasts,
    notify,
    conversations,
    presence,
    activeId,
    activeConversation,
    messages,
    nextCursor,
    members,
    typingUsers,
    loadingConversations,
    loadingMessages,
    loadingOlder,
    totalUnread,
    transport: TRANSPORT,
    bootstrap,
    authenticate,
    logout,
    refreshConversations,
    loadConversation,
    loadOlder,
    createRoom,
    createDm,
    joinRoom,
    leaveRoom,
    updateRoom,
    archiveRoom,
    sendMessage,
    editMessage,
    deleteMessage,
    searchMessages,
    listUsers,
    addMember,
    updateMemberRole,
    updateUserRole,
    updateProfile,
    setTyping,
  };
}
