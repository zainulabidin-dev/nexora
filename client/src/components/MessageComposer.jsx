import { useEffect, useRef, useState } from 'react';

export default function MessageComposer({ disabled, onSend, onTyping }) {
  const [text, setText] = useState('');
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

  function handleSubmit(event) {
    event.preventDefault();
    if (!text.trim()) return;
    onSend(text);
    setText('');
    isTyping.current = false;
  }

  return (
    <form className="composer" onSubmit={handleSubmit}>
      <label className="sr-only" htmlFor="message-input">
        Message
      </label>
      <input
        id="message-input"
        type="text"
        maxLength={2000}
        placeholder={disabled ? 'Choose a room to start messaging' : 'Write a message…'}
        value={text}
        onChange={handleChange}
        disabled={disabled}
        autoComplete="off"
      />
      <button type="submit" disabled={disabled || !text.trim()}>
        Send
      </button>
    </form>
  );
}
