import { useState } from 'react';

export default function JoinScreen({ status, error, onJoin }) {
  const [displayName, setDisplayName] = useState('');
  const connecting = status === 'connecting';

  function handleSubmit(event) {
    event.preventDefault();
    if (displayName.trim().length >= 2) onJoin(displayName.trim());
  }

  return (
    <main className="join">
      <div className="join__grid" aria-hidden="true" />
      <section className="join__panel" aria-labelledby="join-heading">
        <p className="eyebrow">React · Node · Socket.io</p>
        <h1 id="join-heading" className="join__title">
          NEXORA
        </h1>
        <p className="join__tagline">Real-time conversations, without the wait.</p>
        <form className="join__form" onSubmit={handleSubmit}>
          <label htmlFor="display-name">Display name</label>
          <input
            id="display-name"
            name="display-name"
            type="text"
            autoComplete="nickname"
            maxLength={32}
            placeholder="e.g. Zain Ul Abidin"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            required
          />
          <button type="submit" disabled={connecting || displayName.trim().length < 2}>
            {connecting ? 'Connecting…' : 'Enter NEXORA'}
          </button>
        </form>
        {error ? (
          <p className="notice notice--error" role="alert">
            {error}
          </p>
        ) : (
          <p className="join__hint">Pick a name, join a room, and start talking instantly. No account needed for the demo.</p>
        )}
      </section>
    </main>
  );
}
