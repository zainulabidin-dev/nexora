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

  function handleQuickStart(roomName, topic) {
    const existing = rooms.find((room) => room.name.toLowerCase() === roomName.toLowerCase());
    if (existing) handleOpenRoom(existing.id);
    else {
      createRoom(roomName, topic);
      setSidebarOpen(false);
    }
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
            <div className="welcome-state" data-tilt="4">
              <div className="welcome-state__mark" aria-hidden="true">N</div>
              <p className="eyebrow">Your workspace is ready</p>
              <h2>Welcome, {name}.</h2>
              <p className="welcome-state__lede">Pick a room to join the conversation, or create a space for the next idea.</p>
              <div className="welcome-state__rooms">
                {rooms.slice(0, 3).map((room) => (
                  <button key={room.id} type="button" onClick={() => handleOpenRoom(room.id)}>
                    <span className="welcome-state__hash" aria-hidden="true">#</span>
                    <span><strong>{room.name}</strong><small>{room.topic || 'Open conversation'} · {room.onlineCount} online</small></span>
                    <span aria-hidden="true">↗</span>
                  </button>
                ))}
              </div>
              <div className="welcome-state__actions">
                <button type="button" onClick={() => handleQuickStart('Project Planning', 'Ideas, milestones and next steps.')}>Start project planning</button>
                <button type="button" onClick={() => handleQuickStart('Design Critique', 'Share work and give constructive feedback.')}>Open design critique</button>
              </div>
              <p className="welcome-state__note">
                {transport === 'polling'
                  ? 'Hosted demo uses two-second polling. Presence and demo messages may reset on a server restart.'
                  : 'Connected over WebSocket. Messages and live presence update as your team collaborates.'}
              </p>
            </div>
          )}
        </section>

        <TypingIndicator typingUsers={typingUsers} />
        <MessageComposer disabled={!activeRoom} onSend={sendMessage} onTyping={setTyping} />
      </main>
    </div>
  );
}
