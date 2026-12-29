import { useState } from 'react';
import RoomList from '../components/RoomList.jsx';
import PresenceList from '../components/PresenceList.jsx';
import MessageList from '../components/MessageList.jsx';
import MessageComposer from '../components/MessageComposer.jsx';
import TypingIndicator from '../components/TypingIndicator.jsx';
import MessageSearch from '../components/MessageSearch.jsx';

export default function ChatView({ chat }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const {
    name,
    rooms,
    presence,
    activeRoom,
    activeRoomId,
    messages,
    typingUsers,
    unreadByRoom,
    loadingRoom,
    transport,
    error,
    openRoom,
    createRoom,
    sendMessage,
    setTyping,
    searchMessages,
  } = chat;

  function handleOpenRoom(roomId) {
    openRoom(roomId);
    setSidebarOpen(false);
  }

  return (
    <div className="chat">
      <aside className={`sidebar${sidebarOpen ? ' sidebar--open' : ''}`} aria-label="Rooms and people">
        <header className="sidebar__brand">
          <p className="eyebrow">Real-time platform</p>
          <p className="sidebar__logo">NEXORA</p>
          <p className="sidebar__user">
            Joined as <strong>{name}</strong> (display name only, no account)
          </p>
        </header>
        <RoomList
          rooms={rooms}
          activeRoomId={activeRoomId}
          unreadByRoom={unreadByRoom}
          onOpenRoom={handleOpenRoom}
          onCreateRoom={createRoom}
        />
        <MessageSearch activeRoom={activeRoom} onSearch={searchMessages} onOpenRoom={handleOpenRoom} />
        <PresenceList presence={presence} currentName={name} />
      </aside>

      <main className="chat__main" id="main-content" tabIndex={-1}>
        <header className="chat__header">
          <button
            type="button"
            className="ghost-button chat__menu"
            onClick={() => setSidebarOpen((value) => !value)}
            aria-expanded={sidebarOpen}
            aria-label="Toggle rooms panel"
          >
            Rooms
          </button>
          <div>
            <h1>{activeRoom ? `# ${activeRoom.name}` : 'Choose a room'}</h1>
            <p>{activeRoom?.topic || 'Pick a room on the left, or create a new one.'}</p>
          </div>
          <span className="live-badge" title={transport === 'polling' ? 'Messages refresh every ~2 seconds on this serverless demo; demo data may reset.' : 'Connected over WebSocket.'}>
            <span className="presence-dot" aria-hidden="true" /> {transport === 'polling' ? 'Live demo (polling)' : 'Live'}
          </span>
        </header>

        {error && (
          <p className="notice notice--error" role="alert">
            {error}
          </p>
        )}

        <section className="chat__messages" aria-label="Conversation">
          {activeRoom ? (
            <MessageList messages={messages} currentName={name} loading={loadingRoom} />
          ) : (
            <div className="empty-state" data-tilt="4">
              <p className="empty-state__title">Welcome to NEXORA, {name}.</p>
              <p>Open General to see messaging, presence and typing indicators in action.{transport === 'polling' ? ' This hosted demo refreshes every ~2 seconds and demo data may reset.' : ''}</p>
            </div>
          )}
        </section>

        <TypingIndicator typingUsers={typingUsers} />
        <MessageComposer disabled={!activeRoom} onSend={sendMessage} onTyping={setTyping} />
      </main>
    </div>
  );
}
