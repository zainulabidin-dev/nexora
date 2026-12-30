import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Hash, MessageCircle, Search, X } from 'lucide-react';
import { formatDateTime } from '../lib/format.js';

function highlight(text, query) {
  const needle = query.trim().toLowerCase();
  if (!needle) return text;
  const parts = [];
  let rest = text;
  let key = 0;
  for (;;) {
    const index = rest.toLowerCase().indexOf(needle);
    if (index === -1) break;
    if (index > 0) parts.push(rest.slice(0, index));
    parts.push(<mark key={key++}>{rest.slice(index, index + needle.length)}</mark>);
    rest = rest.slice(index + needle.length);
  }
  if (rest) parts.push(rest);
  return parts;
}

export default function MessageSearch({ conversations, onSearch }) {
  const [query, setQuery] = useState('');
  const [conversationId, setConversationId] = useState('');
  const [state, setState] = useState({ key: '', status: 'idle', results: [], error: '' });
  const trimmed = query.trim();
  const searchKey = JSON.stringify([trimmed, conversationId]);
  const status = trimmed.length < 2 ? 'idle' : state.key !== searchKey ? 'searching' : state.status;
  const requestRef = useRef(0);

  useEffect(() => {
    if (trimmed.length < 2) return undefined;
    const requestId = ++requestRef.current;
    const timer = setTimeout(async () => {
      try {
        const data = await onSearch(trimmed, conversationId || null);
        if (requestRef.current !== requestId) return;
        setState({ key: searchKey, status: 'done', results: data.results, error: '' });
      } catch (err) {
        if (requestRef.current !== requestId) return;
        setState({ key: searchKey, status: 'error', results: [], error: err.message });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [trimmed, conversationId, onSearch, searchKey]);

  const joined = conversations.filter((conversation) => conversation.joined);

  return (
    <section className="search-page" aria-labelledby="search-heading">
      <header className="page-head">
        <div>
          <h1 id="search-heading">Search messages</h1>
          <p>Only conversations you belong to are searched.</p>
        </div>
      </header>
      <form className="search-controls" role="search" onSubmit={(event) => event.preventDefault()}>
        <label className="search-field search-field--large">
          <Search size={19} aria-hidden="true" />
          <span className="sr-only">Search message text or author</span>
          <input
            type="search"
            maxLength={120}
            placeholder="Search decisions, files, people…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
          />
          {query && (
            <button
              type="button"
              className="icon-button icon-button--small"
              onClick={() => setQuery('')}
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          )}
        </label>
        <label>
          <span className="sr-only">Search scope</span>
          <select
            value={conversationId}
            onChange={(event) => setConversationId(event.target.value)}
            aria-label="Search scope"
          >
            <option value="">All my conversations</option>
            {joined.map((conversation) => (
              <option key={conversation.id} value={conversation.id}>
                {conversation.type === 'dm' ? conversation.name : `# ${conversation.name}`}
              </option>
            ))}
          </select>
        </label>
      </form>

      <div aria-live="polite">
        {status === 'idle' && (
          <div className="empty-state">
            <p className="empty-state__title">Find the message, not the thread.</p>
            <p>
              Type at least two characters. Deleted messages and private conversations you cannot access stay hidden.
            </p>
          </div>
        )}
        {status === 'searching' && (
          <div className="skeleton-list" aria-label="Searching">
            {[1, 2, 3].map((item) => (
              <span key={item} className="skeleton skeleton--row" />
            ))}
          </div>
        )}
        {status === 'error' && (
          <p className="notice notice--error" role="alert">
            {state.error}
          </p>
        )}
        {status === 'done' && state.results.length === 0 && (
          <div className="empty-state">
            <p className="empty-state__title">No matches.</p>
            <p>Nothing in your conversations matches “{query.trim()}”.</p>
          </div>
        )}
        {status === 'done' && state.results.length > 0 && (
          <>
            <p className="result-count">
              {state.results.length} result{state.results.length === 1 ? '' : 's'}, newest first
            </p>
            <ul className="search-results">
              {state.results.map((message) => (
                <li key={message.id}>
                  <Link
                    to={
                      message.conversationType === 'dm'
                        ? `/app/dm/${message.conversationId}`
                        : `/app/rooms/${message.conversationId}`
                    }
                    className="search-result"
                  >
                    <span className="search-result__icon" aria-hidden="true">
                      {message.conversationType === 'dm' ? <MessageCircle size={17} /> : <Hash size={17} />}
                    </span>
                    <span>
                      <span className="search-result__meta">
                        <strong>{highlight(message.authorName, query)}</strong>
                        <span>{message.conversationName}</span>
                        <time dateTime={message.createdAt}>{formatDateTime(message.createdAt)}</time>
                      </span>
                      <span className="search-result__text">{highlight(message.text || 'Attachment', query)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
