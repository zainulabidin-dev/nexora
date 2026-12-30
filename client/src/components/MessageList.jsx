import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, Download, FileText, Pencil, Trash2, X } from 'lucide-react';
import { formatBytes, formatDay, formatTime, initials } from '../lib/format.js';
import { attachmentUrl } from '../lib/socket.js';

export default function MessageList({
  messages,
  currentUser,
  conversation,
  loading,
  loadingOlder,
  hasOlder,
  onLoadOlder,
  onEdit,
  onDeleteRequest,
}) {
  const scrollRef = useRef(null);
  const lastMessageIdRef = useRef(null);
  const reduceMotion = useReducedMotion();
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const lastMessageId = messages[messages.length - 1]?.id || null;
    if (!lastMessageId || lastMessageId === lastMessageIdRef.current) return;
    lastMessageIdRef.current = lastMessageId;
    const scroller = scrollRef.current;
    if (!scroller) return;
    requestAnimationFrame(() => {
      scroller.scrollTo({
        top: scroller.scrollHeight,
        behavior: reduceMotion ? 'auto' : 'smooth',
      });
    });
  }, [messages, reduceMotion]);

  const grouped = useMemo(() => {
    const groups = [];
    for (const message of messages) {
      const day = formatDay(message.createdAt);
      const last = groups[groups.length - 1];
      if (!last || last.day !== day) groups.push({ day, messages: [message] });
      else last.messages.push(message);
    }
    return groups;
  }, [messages]);

  async function saveEdit(message) {
    setBusyId(message.id);
    setError('');
    try {
      await onEdit(message.id, draft);
      setEditingId(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="skeleton-messages" aria-label="Loading messages">
        {[1, 2, 3, 4].map((item) => (
          <span key={item} className="skeleton skeleton--message" />
        ))}
      </div>
    );
  }

  if (!messages.length) {
    return (
      <div className="empty-state">
        <p className="empty-state__title">No messages yet.</p>
        <p>{conversation?.joined ? 'Send the first message or attach a file.' : 'Join this room to start posting.'}</p>
      </div>
    );
  }

  return (
    <div className="message-scroll" ref={scrollRef}>
      {hasOlder && (
        <button type="button" className="button button--ghost load-older" onClick={onLoadOlder} disabled={loadingOlder}>
          {loadingOlder ? 'Loading…' : 'Load older messages'}
        </button>
      )}
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
      {grouped.map((group) => (
        <section key={group.day} aria-label={group.day}>
          <div className="day-divider">
            <span>{group.day}</span>
          </div>
          <ol className="message-list" aria-label={`Messages on ${group.day}`}>
            {group.messages.map((message) => {
              const own = message.authorId === currentUser.id;
              const canDelete =
                !message.deletedAt &&
                (own ||
                  currentUser.role === 'admin' ||
                  (conversation?.type === 'room' &&
                    (currentUser.role === 'moderator' || ['owner', 'moderator'].includes(conversation.memberRole))));
              return (
                <motion.li
                  key={message.id}
                  className={`message ${own ? 'message--own' : ''}`}
                  initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22 }}
                >
                  <span className="avatar" aria-hidden="true">
                    {initials(message.authorName)}
                  </span>
                  <article className="message__body">
                    <header className="message__meta">
                      <strong>{own ? 'You' : message.authorName}</strong>
                      {message.authorRole && message.authorRole !== 'member' && (
                        <span className="role-pill">{message.authorRole}</span>
                      )}
                      <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
                      {message.editedAt && !message.deletedAt && <span>edited</span>}
                      <span className="message__actions">
                        {own && !message.deletedAt && (
                          <button
                            type="button"
                            className="icon-button icon-button--small"
                            aria-label="Edit message"
                            onClick={() => {
                              setEditingId(message.id);
                              setDraft(message.text);
                            }}
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="icon-button icon-button--small"
                            aria-label="Delete message"
                            onClick={() => onDeleteRequest(message)}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </span>
                    </header>

                    {message.deletedAt ? (
                      <p className="message__deleted">This message was deleted.</p>
                    ) : editingId === message.id ? (
                      <div className="message-edit">
                        <label className="sr-only" htmlFor={`edit-${message.id}`}>
                          Edit message
                        </label>
                        <textarea
                          id={`edit-${message.id}`}
                          value={draft}
                          maxLength={4000}
                          rows={3}
                          onChange={(event) => setDraft(event.target.value)}
                        />
                        <div>
                          <button
                            type="button"
                            className="button button--primary button--small"
                            disabled={busyId === message.id || (!draft.trim() && !message.attachments.length)}
                            onClick={() => saveEdit(message)}
                          >
                            <Check size={15} /> Save
                          </button>
                          <button
                            type="button"
                            className="button button--ghost button--small"
                            onClick={() => setEditingId(null)}
                          >
                            <X size={15} /> Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {message.text && <p className="message__text">{message.text}</p>}
                        {message.attachments?.map((attachment) => (
                          <a
                            key={attachment.id}
                            className="attachment"
                            href={attachmentUrl(attachment.id)}
                            download={attachment.filename}
                          >
                            <FileText size={20} aria-hidden="true" />
                            <span>
                              <strong>{attachment.filename}</strong>
                              <small>
                                {attachment.mime} · {formatBytes(attachment.size)}
                              </small>
                            </span>
                            <Download size={17} aria-hidden="true" />
                          </a>
                        ))}
                      </>
                    )}
                  </article>
                </motion.li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
