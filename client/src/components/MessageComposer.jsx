import { useEffect, useRef, useState } from 'react';
import { FileText, Paperclip, SendHorizontal, X } from 'lucide-react';
import { formatBytes } from '../lib/format.js';

const ACCEPT = '.txt,.pdf,.png,.jpg,.jpeg,.gif,.webp,.zip';

export default function MessageComposer({ disabled, placeholder, onSend, onTyping }) {
  const [text, setText] = useState('');
  const [file, setFile] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  const typingTimer = useRef(null);
  const isTyping = useRef(false);

  useEffect(() => () => clearTimeout(typingTimer.current), []);

  function handleChange(event) {
    setText(event.target.value);
    if (!isTyping.current) {
      isTyping.current = true;
      onTyping(true);
    }
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      isTyping.current = false;
      onTyping(false);
    }, 1500);
  }

  function chooseFile(event) {
    const selected = event.target.files?.[0] || null;
    setError('');
    if (selected && selected.size > 2 * 1024 * 1024) {
      setError('Files must be 2 MB or smaller.');
      event.target.value = '';
      return;
    }
    setFile(selected);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (disabled || sending || (!text.trim() && !file)) return;
    setSending(true);
    setError('');
    try {
      await onSend(text.trim(), file);
      setText('');
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
      isTyping.current = false;
      onTyping(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="composer" onSubmit={handleSubmit}>
      {file && (
        <div className="composer__file">
          <FileText size={18} aria-hidden="true" />
          <span>
            <strong>{file.name}</strong>
            <small>{formatBytes(file.size)}</small>
          </span>
          <button
            type="button"
            className="icon-button icon-button--small"
            aria-label="Remove attachment"
            onClick={() => {
              setFile(null);
              if (fileRef.current) fileRef.current.value = '';
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {error && (
        <p className="notice notice--error composer__error" role="alert">
          {error}
        </p>
      )}
      <div className="composer__row">
        <input
          ref={fileRef}
          className="sr-only"
          type="file"
          accept={ACCEPT}
          onChange={chooseFile}
          aria-label="Attach file"
        />
        <button
          type="button"
          className="icon-button composer__attach"
          disabled={disabled || sending}
          onClick={() => fileRef.current?.click()}
          aria-label="Attach a file"
          title="Attach TXT, PDF, image, or ZIP up to 2 MB"
        >
          <Paperclip size={20} />
        </button>
        <label className="sr-only" htmlFor="message-input">
          Message
        </label>
        <textarea
          id="message-input"
          rows={1}
          maxLength={4000}
          placeholder={placeholder || 'Write a message'}
          value={text}
          onChange={handleChange}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          disabled={disabled || sending}
          autoComplete="off"
        />
        <button
          type="submit"
          className="button button--primary composer__send"
          disabled={disabled || sending || (!text.trim() && !file)}
          aria-label="Send message"
        >
          <SendHorizontal size={18} aria-hidden="true" />
          <span>{sending ? 'Sending' : 'Send'}</span>
        </button>
      </div>
      <p className="composer__hint">Enter to send · Shift+Enter for a new line · Files up to 2 MB</p>
    </form>
  );
}
