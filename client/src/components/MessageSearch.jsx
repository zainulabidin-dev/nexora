import { useEffect, useRef, useState } from 'react';
import { formatTime } from '../lib/format.js';

/** Wrap case-insensitive query matches in <mark> for scanning results. */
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

/**
 * Message search across all rooms (or the open room). Queries the REST
 * search endpoint, which works in both socket and polling transports.
 * Picking a result opens that room.
 */
export default function MessageSearch({ activeRoom, onSearch, onOpenRoom }) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('all'); // 'all' | 'room'
  const [state, setState] = useState({ status: 'idle', results: [], error: '' });
  const requestRef = useRef(0);

  const scopedRoomId = scope === 'room' && activeRoom ? activeRoom.id : null;

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setState({ status: 'idle', results: [], error: '' });
      return undefined;
    }
    setState((prev) => ({ ...prev, status: 'searching', error: '' }));
    const requestId = ++requestRef.current;
    const timer = setTimeout(async () => {
      try {
        const data = await onSearch(trimmed, scopedRoomId);
        if (requestRef.current !== requestId) return; // stale response
        setState({ status: 'done', results: data.results, error: '' });
      } catch (err) {
        if (requestRef.current !== requestId) return;
        setState({ status: 'error', results: [], error: err.message || 'Search failed. Try again.' });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, scopedRoomId, onSearch]);

  function clear() {
    setQuery('');
    setState({ status: 'idle', results: [], error: '' });
  }

  return (
    <section className="sidebar__section search" aria-labelledby="search-heading">
      <h2 id="search-heading">Search messages</h2>
      <form
        className="search__form"
        role="search"
        onSubmit={(event) => event.preventDefault()}
      >
        <label className="sr-only" htmlFor="message-search">
          Search message text or author
        </label>
        <input
          id="message-search"
          type="search"
          maxLength={100}
          placeholder="Search text or author…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') clear();
          }}
          autoComplete="off"
        />
        {query && (
          <button type="button" className="ghost-button" onClick={clear}>
            Clear
          </button>
        )}
      </form>
      <label className="search__scope">
        <input
          type="checkbox"
          checked={scope === 'room'}
          disabled={!activeRoom}
          onChange={(event) => setScope(event.target.checked ? 'room' : 'all')}
        />
        {activeRoom ? `Only in # ${activeRoom.name}` : 'Only in current room (open one first)'}
      </label>

      <div aria-live="polite">
        {state.status === 'searching' && <p className="empty-note">Searching…</p>}
        {state.status === 'error' && (
          <p className="notice notice--error" role="alert">
            {state.error}
          </p>
        )}
        {state.status === 'done' && state.results.length === 0 && (
          <p className="empty-note">No messages match “{query.trim()}”.</p>
        )}
        {state.status === 'done' && state.results.length > 0 && (
          <>
            <p className="empty-note">
              {state.results.length} result{state.results.length === 1 ? '' : 's'}, newest first
            </p>
            <ul className="search__results">
              {state.results.map((message) => (
                <li key={message.id}>
                  <button
                    type="button"
                    className="search__result"
                    onClick={() => onOpenRoom(message.roomId)}
                    aria-label={`Open room ${message.roomName}: message by ${message.author}`}
                  >
                    <span className="search__result-meta">
                      <strong>{highlight(message.author, query)}</strong>
                      <span>
                        # {message.roomName} · <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
                      </span>
                    </span>
                    <span className="search__result-text">{highlight(message.text, query)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
