import { useChat } from './hooks/useChat.js';
import JoinScreen from './components/JoinScreen.jsx';
import ChatView from './views/ChatView.jsx';

export default function App() {
  const chat = useChat();

  if (chat.status !== 'online') {
    return <JoinScreen status={chat.status} error={chat.error} onJoin={chat.join} />;
  }
  return <ChatView chat={chat} />;
}
