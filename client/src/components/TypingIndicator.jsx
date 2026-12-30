export default function TypingIndicator({ typingUsers = [] }) {
  if (!typingUsers.length) return <p className="typing" aria-hidden="true" />;
  const names = typingUsers.map((user) => user.displayName || user.name).filter(Boolean);
  const label =
    names.length === 1
      ? `${names[0]} is typing`
      : names.length === 2
        ? `${names[0]} and ${names[1]} are typing`
        : `${names[0]} and ${names.length - 1} others are typing`;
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
