import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Hash, LockKeyhole, MessagesSquare, ShieldCheck, Users } from 'lucide-react';
import { TRANSPORT } from '../lib/socket.js';

const DEMO = [
  { label: 'Admin', email: 'admin@nexora.demo', password: 'Admin123!' },
  { label: 'Moderator', email: 'moderator@nexora.demo', password: 'Moderator123!' },
  { label: 'Member', email: 'member@nexora.demo', password: 'Member123!' },
];

export default function JoinScreen({ mode = 'login', onAuthenticate, demo = false }) {
  const navigate = useNavigate();
  const isRegister = mode === 'register';
  const [form, setForm] = useState({ displayName: '', username: '', email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await onAuthenticate(mode, form);
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo(account) {
    setForm((current) => ({ ...current, email: account.email, password: account.password }));
    setError('');
  }

  return (
    <main className="auth" id="main-content" tabIndex={-1}>
      <section className="auth__story" aria-label="About NEXORA">
        <div className="brand-mark" aria-hidden="true">
          <MessagesSquare size={28} />
        </div>
        <p className="auth__product">NEXORA</p>
        <h1>Team conversations that stay where you left them.</h1>
        <p className="auth__lede">
          Rooms, private messages, files, search, roles, and unread state in one dense workspace.
        </p>
        <ul className="auth__proof">
          <li>
            <Hash size={18} aria-hidden="true" /> Public and private rooms
          </li>
          <li>
            <Users size={18} aria-hidden="true" /> Member-only direct messages
          </li>
          <li>
            <ShieldCheck size={18} aria-hidden="true" /> Server-enforced roles and privacy
          </li>
        </ul>
        <p className="transport-note">
          {TRANSPORT === 'polling'
            ? 'Hosted demo refreshes about every 2 seconds. Demo data may reset until MongoDB is configured.'
            : 'Persistent server mode uses Socket.io for live delivery.'}
        </p>
      </section>

      <section className="auth__panel" aria-labelledby="auth-heading">
        <div className="auth__panel-head">
          <span className="auth__lock" aria-hidden="true">
            <LockKeyhole size={20} />
          </span>
          <div>
            <h2 id="auth-heading">{isRegister ? 'Create your account' : 'Sign in to NEXORA'}</h2>
            <p>
              {isRegister
                ? 'Your rooms and unread state follow your account.'
                : 'Use your account to open your workspace.'}
            </p>
          </div>
        </div>

        <form className="form" onSubmit={handleSubmit}>
          {isRegister && (
            <>
              <label htmlFor="display-name">Display name</label>
              <input
                id="display-name"
                name="displayName"
                autoComplete="name"
                maxLength={48}
                required
                value={form.displayName}
                onChange={(event) => update('displayName', event.target.value)}
                placeholder="Ayesha Khan"
              />
              <label htmlFor="username">Username</label>
              <input
                id="username"
                name="username"
                autoComplete="username"
                maxLength={32}
                value={form.username}
                onChange={(event) => update('username', event.target.value)}
                placeholder="ayesha-khan"
              />
            </>
          )}
          <label htmlFor="email">Email</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            value={form.email}
            onChange={(event) => update('email', event.target.value)}
            placeholder="you@company.com"
          />
          <label htmlFor="password">Password</label>
          <div className="password-field">
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              minLength={8}
              maxLength={128}
              required
              value={form.password}
              onChange={(event) => update('password', event.target.value)}
              placeholder="At least 8 characters"
            />
            <button
              type="button"
              className="icon-button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>
          {error && (
            <p className="notice notice--error" role="alert">
              {error}
            </p>
          )}
          <button className="button button--primary button--wide" type="submit" disabled={submitting}>
            {submitting ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}
          </button>
        </form>

        {!isRegister && (
          <div className="demo-accounts" aria-label="Demo accounts">
            <p>{demo ? 'Demo accounts' : 'Seeded demo accounts, when enabled'}</p>
            <div>
              {DEMO.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  className="button button--ghost"
                  onClick={() => fillDemo(account)}
                >
                  {account.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <p className="auth__switch">
          {isRegister ? 'Already have an account?' : 'New to NEXORA?'}{' '}
          <Link to={isRegister ? '/login' : '/register'}>{isRegister ? 'Sign in' : 'Create an account'}</Link>
        </p>
      </section>
    </main>
  );
}
