import { useState } from 'react';

export default function RoomList({ rooms, activeRoomId, unreadByRoom, onOpenRoom, onCreateRoom }) {
  const [showForm, setShowForm] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [topic, setTopic] = useState('');

  function handleCreate(event) {
    event.preventDefault();
    if (roomName.trim().length < 2) return;
    onCreateRoom(roomName.trim(), topic.trim());
    setRoomName('');
    setTopic('');
    setShowForm(false);
  }

  return (
    <section className="sidebar__section" aria-labelledby="rooms-heading">
      <div className="sidebar__heading-row">
        <h2 id="rooms-heading">Rooms</h2>
        <button type="button" className="ghost-button" onClick={() => setShowForm((value) => !value)} aria-expanded={showForm}>
          {showForm ? 'Close' : '+ New'}
        </button>
      </div>

      {showForm && (
        <form className="room-form" onSubmit={handleCreate}>
          <label htmlFor="room-name">Room name</label>
          <input
            id="room-name"
            type="text"
            maxLength={48}
            placeholder="e.g. Design Critique"
            value={roomName}
            onChange={(event) => setRoomName(event.target.value)}
            required
          />
          <label htmlFor="room-topic">Topic (optional)</label>
          <input
            id="room-topic"
            type="text"
            maxLength={120}
            placeholder="What is this room for?"
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
          />
          <button type="submit" disabled={roomName.trim().length < 2}>
            Create room
          </button>
        </form>
      )}

      {rooms.length === 0 ? (
        <p className="empty-note">Loading rooms…</p>
      ) : (
        <ul className="room-list">
          {rooms.map((room) => {
            const unread = unreadByRoom[room.id] || 0;
            return (
              <li key={room.id}>
                <button
                  type="button"
                  className={`room-item${room.id === activeRoomId ? ' room-item--active' : ''}`}
                  onClick={() => onOpenRoom(room.id)}
                  aria-current={room.id === activeRoomId ? 'true' : undefined}
                >
                  <span className="room-item__name">
                    <span aria-hidden="true">#</span> {room.name}
                  </span>
                  <span className="room-item__meta">
                    {room.onlineCount} online
                    {unread > 0 && (
                      <span className="unread-badge" aria-label={`${unread} unread messages`}>
                        {unread}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
