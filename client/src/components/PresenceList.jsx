import { initials } from '../lib/format.js';

export default function PresenceList({ presence, currentName }) {
  return (
    <section className="sidebar__section" aria-labelledby="presence-heading">
      <h2 id="presence-heading">Online — {presence.length}</h2>
      {presence.length === 0 ? (
        <p className="empty-note">Nobody is online yet.</p>
      ) : (
        <ul className="presence-list">
          {presence.map((user, index) => (
            <li key={`${user.name}-${index}`} className="presence-item">
              <span className="avatar" aria-hidden="true">
                {initials(user.name)}
              </span>
              <span className="presence-item__name">
                {user.name}
                {user.name === currentName ? ' (you)' : ''}
              </span>
              <span className="presence-dot" aria-label="online" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
