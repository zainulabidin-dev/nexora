import { lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { CheckCircle2, MessagesSquare, TriangleAlert } from 'lucide-react';
import { useChat } from './hooks/useChat.js';

const JoinScreen = lazy(() => import('./components/JoinScreen.jsx'));
const ChatView = lazy(() => import('./views/ChatView.jsx'));

function LoadingScreen() {
  return (
    <main className="boot-screen" id="main-content" tabIndex={-1} aria-label="Loading NEXORA">
      <span className="brand-mark" aria-hidden="true">
        <MessagesSquare size={28} />
      </span>
      <p>Opening your workspace…</p>
      <div className="skeleton-list boot-screen__skeletons" aria-hidden="true">
        <span className="skeleton skeleton--row" />
        <span className="skeleton skeleton--row" />
        <span className="skeleton skeleton--row" />
      </div>
    </main>
  );
}

function ErrorScreen({ chat }) {
  return (
    <main className="boot-screen" id="main-content" tabIndex={-1}>
      <span className="brand-mark" aria-hidden="true">
        <TriangleAlert size={28} />
      </span>
      <h1>NEXORA could not open.</h1>
      <p>{chat.error || 'The workspace service did not respond.'}</p>
      <button type="button" className="button button--primary" onClick={chat.bootstrap}>
        Try again
      </button>
    </main>
  );
}

function Protected({ chat, children }) {
  const location = useLocation();
  if (chat.authStatus === 'loading') return <LoadingScreen />;
  if (chat.authStatus === 'error') return <ErrorScreen chat={chat} />;
  if (chat.authStatus !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return children;
}

function AuthRoute({ chat, mode }) {
  if (chat.authStatus === 'loading') return <LoadingScreen />;
  if (chat.authStatus === 'authenticated') return <Navigate to="/app" replace />;
  return <JoinScreen mode={mode} onAuthenticate={chat.authenticate} demo={chat.demo} />;
}

function ConversationRoute({ chat }) {
  const { conversationId } = useParams();
  return <ChatView chat={chat} mode="conversation" conversationId={conversationId} />;
}

function NotFound() {
  return (
    <main className="boot-screen" id="main-content" tabIndex={-1}>
      <span className="brand-mark" aria-hidden="true">
        <MessagesSquare size={28} />
      </span>
      <p className="boot-screen__code">404</p>
      <h1>This conversation does not exist.</h1>
      <p>The link may be old, or the room may have been archived.</p>
      <Link className="button button--primary" to="/app">
        Open workspace
      </Link>
    </main>
  );
}

export default function App() {
  const chat = useChat();

  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
          <Route path="/" element={<Navigate to={chat.authStatus === 'authenticated' ? '/app' : '/login'} replace />} />
          <Route path="/login" element={<AuthRoute chat={chat} mode="login" />} />
          <Route path="/register" element={<AuthRoute chat={chat} mode="register" />} />
          <Route
            path="/app"
            element={
              <Protected chat={chat}>
                <ChatView chat={chat} mode="home" />
              </Protected>
            }
          />
          <Route
            path="/app/rooms/:conversationId"
            element={
              <Protected chat={chat}>
                <ConversationRoute chat={chat} />
              </Protected>
            }
          />
          <Route
            path="/app/dm/:conversationId"
            element={
              <Protected chat={chat}>
                <ConversationRoute chat={chat} />
              </Protected>
            }
          />
          <Route
            path="/app/search"
            element={
              <Protected chat={chat}>
                <ChatView chat={chat} mode="search" />
              </Protected>
            }
          />
          <Route
            path="/app/people"
            element={
              <Protected chat={chat}>
                <ChatView chat={chat} mode="people" />
              </Protected>
            }
          />
          <Route
            path="/app/settings"
            element={
              <Protected chat={chat}>
                <ChatView chat={chat} mode="settings" />
              </Protected>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>

      <div className="toast-region" aria-live="polite" aria-atomic="false">
        {chat.toasts.map((toast) => (
          <p key={toast.id} className={`toast toast--${toast.tone}`} role="status">
            {toast.tone === 'error' ? <TriangleAlert size={17} /> : <CheckCircle2 size={17} />}
            <span>{toast.message}</span>
          </p>
        ))}
      </div>
    </>
  );
}
