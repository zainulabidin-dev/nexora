import { useChat } from './hooks/useChat.js';
import { useTilt } from './hooks/useTilt.js';
import JoinScreen from './components/JoinScreen.jsx';
import ChatView from './views/ChatView.jsx';

export default function App() {
  const chat = useChat();
  useTilt();

  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      {chat.status !== 'online' ? (
        <JoinScreen status={chat.status} error={chat.error} onJoin={chat.join} />
      ) : (
        <ChatView chat={chat} />
      )}
    </>
  );
}
