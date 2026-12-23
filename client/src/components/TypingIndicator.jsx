export default function TypingIndicator({ typingUsers }) {
  if (typingUsers.length === 0) return <p className="typing" aria-hidden="true" />;
  const label =
    typingUsers.length === 1
      ? `${typingUsers[0]} is typing…`
      : `${typingUsers.slice(0, 2).join(' and ')} are typing…`;
  return (
    <p className="typing" role="status">
      <span className="typing__dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      {label}
    </p>
  );
}
