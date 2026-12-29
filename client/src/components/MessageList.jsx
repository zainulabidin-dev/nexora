import { useEffect, useRef } from 'react';
import { formatTime, initials } from '../lib/format.js';

export default function MessageList({ messages, currentName, loading }) {
  const endRef = useRef(null);

  useEffect(() => {
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    endRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'end' });
  }, [messages.length]);

  if (loading) return <p className="empty-note empty-note--center">Loading conversation…</p>;
  if (messages.length === 0) {
    return (
      <div className="empty-state">
        <p className="empty-state__title">No messages yet.</p>
        <p>Say hello — this room is listening in real time.</p>
      </div>
    );
  }

  return (
    <ol className="message-list" aria-live="polite" aria-label="Messages">
      {messages.map((message) => {
        const own = message.author === currentName;
        return (
          <li key={message.id} className={`message${own ? ' message--own' : ''}`}>
            <span className="avatar" aria-hidden="true">
              {initials(message.author)}
            </span>
            <div className="message__body">
              <p className="message__meta">
                <strong>{own ? 'You' : message.author}</strong>
                <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
              </p>
              <p className="message__text">{message.text}</p>
            </div>
          </li>
        );
      })}
      <li ref={endRef} aria-hidden="true" />
    </ol>
  );
}
