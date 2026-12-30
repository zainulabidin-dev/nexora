import { MessageCircle, ShieldCheck } from 'lucide-react';
import { initials } from '../lib/format.js';

export default function PresenceList({
  title = 'Members',
  people = [],
  currentUser,
  onMessage,
  emptyText = 'No people to show.',
}) {
  return (
    <section className="people-list" aria-labelledby="people-heading">
      <div className="section-head">
        <h2 id="people-heading">{title}</h2>
        <span className="count-pill">{people.length}</span>
      </div>
      {people.length === 0 ? (
        <p className="empty-note">{emptyText}</p>
      ) : (
        <ul>
          {people.map((person) => (
            <li key={person.id} className="person-row">
              <span className="avatar" aria-hidden="true">
                {initials(person.displayName)}
                <span className={`presence-dot ${person.online ? 'presence-dot--online' : ''}`} />
              </span>
              <span className="person-copy">
                <strong>
                  {person.displayName}
                  {person.id === currentUser?.id ? ' (you)' : ''}
                </strong>
                <span>
                  @{person.username}
                  {person.memberRole ? ` · ${person.memberRole}` : ''}
                  {person.role && person.role !== 'member' ? ` · ${person.role}` : ''}
                </span>
              </span>
              {person.role !== 'member' && (
                <ShieldCheck size={16} className="role-icon" aria-label={`${person.role} role`} />
              )}
              {onMessage && person.id !== currentUser?.id && (
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => onMessage(person)}
                  aria-label={`Message ${person.displayName}`}
                >
                  <MessageCircle size={18} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
