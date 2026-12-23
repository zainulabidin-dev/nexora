import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createSocket } from '../lib/socket.js';

/**
 * Owns the socket lifecycle and all chat state:
 * session, rooms, presence, per-room messages, typing and unread counts.
 */
export function useChat() {
  const socketRef = useRef(null);
  const activeRoomRef = useRef(null);
  const [status, setStatus] = useState('idle'); // idle | connecting | online | error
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

  const join = useCallback((displayName) => {
    setStatus('connecting');
    setError('');
    const socket = createSocket();
    socketRef.current = socket;

    socket.on('connect', () => socket.emit('user:join', { name: displayName }));
    socket.on('connect_error', () => {
      setStatus('error');
      setError('Could not reach the NEXORA server. Check that it is running, then try again.');
    });
    socket.on('session:ready', (session) => {
      setName(session.name);
      setStatus('online');
    });
    socket.on('rooms:list', (list) => setRooms(list));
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
        [message.roomId]: [...(prev[message.roomId] || []), message],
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
  }, []);

  useEffect(() => () => socketRef.current?.disconnect(), []);

  const openRoom = useCallback((roomId) => {
    setActiveRoomId(roomId);
    setUnreadByRoom((prev) => ({ ...prev, [roomId]: 0 }));
    setLoadingRoom(true);
    socketRef.current?.emit('room:join', { roomId });
  }, []);

  const createRoom = useCallback(
    (roomName, topic) => {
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

  const sendMessage = useCallback((text) => {
    if (!activeRoomRef.current || !text.trim()) return;
    socketRef.current?.emit('message:send', { roomId: activeRoomRef.current, text: text.trim() });
    socketRef.current?.emit('typing:stop', { roomId: activeRoomRef.current });
  }, []);

  const setTyping = useCallback((typing) => {
    if (!activeRoomRef.current) return;
    socketRef.current?.emit(typing ? 'typing:start' : 'typing:stop', { roomId: activeRoomRef.current });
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
    join,
    openRoom,
    createRoom,
    sendMessage,
    setTyping,
  };
}
