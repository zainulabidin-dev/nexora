import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Archive,
  Hash,
  Home,
  Info,
  LockKeyhole,
  LogOut,
  MessagesSquare,
  Search,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import RoomList from '../components/RoomList.jsx';
import PresenceList from '../components/PresenceList.jsx';
import MessageList from '../components/MessageList.jsx';
import MessageComposer from '../components/MessageComposer.jsx';
import TypingIndicator from '../components/TypingIndicator.jsx';
import MessageSearch from '../components/MessageSearch.jsx';
import { initials } from '../lib/format.js';

function ConfirmDialog({ title, body, confirmLabel, onCancel, onConfirm, busy }) {
  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={onCancel}>
      <section
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-body"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="confirm-title">{title}</h2>
        <p id="confirm-body">{body}</p>
        <div className="dialog__actions">
          <button type="button" className="button button--ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="button button--danger" onClick={onConfirm} disabled={busy}>
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}

export default function ChatView({ chat, mode = 'home', conversationId = null }) {
  const navigate = useNavigate();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [peopleResult, setPeopleResult] = useState({ key: '', people: [] });
  const [peopleQuery, setPeopleQuery] = useState('');
  const [profileDraft, setProfileDraft] = useState(null);
  const [roomDraft, setRoomDraft] = useState(null);
  const [addMemberId, setAddMemberId] = useState('');

  const {
    user,
    demo,
    transport,
    conversations,
    presence,
    activeConversation,
    messages,
    members,
    typingUsers,
    loadingConversations,
    loadingMessages,
    loadingOlder,
    nextCursor,
    totalUnread,
    notify,
  } = chat;

  const people = peopleResult.people;
  const peopleLoading = (['people', 'settings'].includes(mode) || detailsOpen) && peopleResult.key !== peopleQuery;
  const profile = profileDraft || { displayName: user.displayName, bio: user.bio || '' };
  const setProfile = setProfileDraft;
  const roomForm =
    roomDraft && roomDraft.conversationId === activeConversation?.id
      ? roomDraft.values
      : {
          name: activeConversation?.name || '',
          topic: activeConversation?.topic || '',
          visibility: activeConversation?.visibility || 'public',
        };
  const setRoomForm = (values) => setRoomDraft({ conversationId: activeConversation?.id || null, values });

  useEffect(() => {
    if (mode === 'conversation' && conversationId) {
      chat.loadConversation(conversationId).catch(() => {});
    }
    // loadConversation is stable enough for route changes; active id is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, conversationId]);

  useEffect(() => {
    if (!['people', 'settings'].includes(mode) && !detailsOpen) return;
    let cancelled = false;
    const key = peopleQuery;
    chat
      .listUsers(peopleQuery)
      .then((data) => {
        if (!cancelled) setPeopleResult({ key, people: data.users });
      })
      .catch((err) => {
        if (!cancelled) {
          setPeopleResult({ key, people: [] });
          notify(err.message, 'error');
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, detailsOpen, peopleQuery]);

  const joinedConversations = useMemo(() => conversations.filter((item) => item.joined), [conversations]);
  const canManageRoom =
    activeConversation?.type === 'room' &&
    (user.role === 'admin' ||
      user.role === 'moderator' ||
      ['owner', 'moderator'].includes(activeConversation.memberRole));
  const canArchiveRoom =
    activeConversation?.type === 'room' && (user.role === 'admin' || activeConversation.memberRole === 'owner');

  async function openDm(person) {
    try {
      const conversation = await chat.createDm(person.id);
      navigate(`/app/dm/${conversation.id}`);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function runConfirm() {
    if (!confirm) return;
    setConfirmBusy(true);
    try {
      await confirm.action();
      setConfirm(null);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setConfirmBusy(false);
    }
  }

  async function handleLogout() {
    await chat.logout();
    navigate('/login', { replace: true });
  }

  const center = (() => {
    if (mode === 'search') {
      return <MessageSearch conversations={conversations} onSearch={chat.searchMessages} />;
    }

    if (mode === 'people') {
      return (
        <section className="page-panel" aria-labelledby="people-page-heading">
          <header className="page-head">
            <div>
              <h1 id="people-page-heading">People</h1>
              <p>Find a teammate and start a private conversation.</p>
            </div>
          </header>
          <label className="search-field search-field--large">
            <Search size={19} aria-hidden="true" />
            <span className="sr-only">Search people</span>
            <input
              value={peopleQuery}
              onChange={(event) => setPeopleQuery(event.target.value)}
              placeholder="Search name, username, or email"
            />
          </label>
          {peopleLoading ? (
            <div className="skeleton-list" aria-label="Loading people">
              {[1, 2, 3].map((item) => (
                <span key={item} className="skeleton skeleton--row" />
              ))}
            </div>
          ) : (
            <PresenceList
              title="Directory"
              people={people}
              currentUser={user}
              onMessage={openDm}
              emptyText="No people match this search."
            />
          )}
        </section>
      );
    }

    if (mode === 'settings') {
      return (
        <section className="page-panel settings" aria-labelledby="settings-heading">
          <header className="page-head">
            <div>
              <h1 id="settings-heading">Settings</h1>
              <p>Your profile and workspace role.</p>
            </div>
            <span className="role-pill role-pill--large">
              <ShieldCheck size={15} /> {user.role}
            </span>
          </header>
          <form
            className="form settings__form"
            onSubmit={async (event) => {
              event.preventDefault();
              try {
                await chat.updateProfile(profile);
                setProfileDraft(null);
              } catch (err) {
                notify(err.message, 'error');
              }
            }}
          >
            <label htmlFor="profile-name">Display name</label>
            <input
              id="profile-name"
              required
              minLength={2}
              maxLength={48}
              value={profile.displayName}
              onChange={(event) => setProfile({ ...profile, displayName: event.target.value })}
            />
            <label htmlFor="profile-bio">Bio</label>
            <textarea
              id="profile-bio"
              rows={4}
              maxLength={240}
              value={profile.bio}
              onChange={(event) => setProfile({ ...profile, bio: event.target.value })}
              placeholder="What does your team come to you for?"
            />
            <dl className="profile-facts">
              <div>
                <dt>Username</dt>
                <dd>@{user.username}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{user.email}</dd>
              </div>
              <div>
                <dt>Transport</dt>
                <dd>{transport === 'polling' ? 'Polling, about every 2 seconds' : 'Socket.io live'}</dd>
              </div>
              <div>
                <dt>Storage</dt>
                <dd>{demo ? 'Demo memory, may reset' : 'MongoDB persistent'}</dd>
              </div>
            </dl>
            <button className="button button--primary" type="submit">
              Save profile
            </button>
          </form>

          {user.role === 'admin' && (
            <section className="admin-roles" aria-labelledby="admin-roles-heading">
              <h2 id="admin-roles-heading">Global roles</h2>
              <p>Admins can promote members to moderator or admin. Nobody can promote themselves.</p>
              <ul>
                {people.map((person) => (
                  <li key={person.id}>
                    <span className="avatar" aria-hidden="true">
                      {initials(person.displayName)}
                    </span>
                    <span>
                      <strong>{person.displayName}</strong>
                      <small>@{person.username}</small>
                    </span>
                    <label>
                      <span className="sr-only">Role for {person.displayName}</span>
                      <select
                        value={person.role}
                        disabled={person.id === user.id}
                        onChange={async (event) => {
                          try {
                            const updated = await chat.updateUserRole(person.id, event.target.value);
                            setPeopleResult((current) => ({
                              ...current,
                              people: current.people.map((item) =>
                                item.id === updated.id ? { ...item, role: updated.role } : item,
                              ),
                            }));
                          } catch (err) {
                            notify(err.message, 'error');
                          }
                        }}
                      >
                        <option value="member">Member</option>
                        <option value="moderator">Moderator</option>
                        <option value="admin">Admin</option>
                      </select>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </section>
      );
    }

    if (mode !== 'conversation' || !activeConversation) {
      return (
        <section className="home-panel" aria-labelledby="home-heading">
          <p className="home-panel__kicker">Workspace</p>
          <h1 id="home-heading">Good to see you, {user.displayName.split(' ')[0]}.</h1>
          <p className="home-panel__lede">
            {totalUnread
              ? `You have ${totalUnread} unread message${totalUnread === 1 ? '' : 's'} across your conversations.`
              : 'You are caught up. Open a room or start a direct message.'}
          </p>
          <div className="home-stats">
            <div>
              <strong>{joinedConversations.length}</strong>
              <span>Joined conversations</span>
            </div>
            <div>
              <strong>{presence.length}</strong>
              <span>People online</span>
            </div>
            <div>
              <strong>{totalUnread}</strong>
              <span>Unread messages</span>
            </div>
          </div>
          <div className="home-actions">
            <Link className="button button--primary" to="/app/rooms/general">
              <Hash size={17} /> Open General
            </Link>
            <Link className="button button--ghost" to="/app/people">
              <Users size={17} /> Find people
            </Link>
            <Link className="button button--ghost" to="/app/search">
              <Search size={17} /> Search messages
            </Link>
          </div>
          {demo && (
            <p className="demo-note">
              Demo storage is active: accounts and messages may reset when the hosted instance restarts.
            </p>
          )}
        </section>
      );
    }

    return (
      <>
        <header className="conversation-head">
          <Link to="/app" className="icon-button mobile-back" aria-label="Back to conversations">
            <MessagesSquare size={19} />
          </Link>
          <span className="conversation-head__icon" aria-hidden="true">
            {activeConversation.type === 'dm' ? (
              initials(activeConversation.name)
            ) : activeConversation.visibility === 'private' ? (
              <LockKeyhole size={19} />
            ) : (
              <Hash size={20} />
            )}
          </span>
          <div className="conversation-head__copy">
            <h1>{activeConversation.name}</h1>
            <p>
              {activeConversation.type === 'dm'
                ? `@${activeConversation.otherUser?.username || 'member'} · ${activeConversation.otherUser?.online ? 'Online' : 'Offline'}`
                : activeConversation.topic ||
                  `${activeConversation.memberCount} members · ${activeConversation.onlineCount} online`}
            </p>
          </div>
          <span className="transport-pill">{transport === 'polling' ? 'Polling' : 'Live'}</span>
          <button
            type="button"
            className="icon-button"
            onClick={() => setDetailsOpen((value) => !value)}
            aria-expanded={detailsOpen}
            aria-label="Toggle conversation details"
          >
            <Info size={19} />
          </button>
        </header>

        {!activeConversation.joined && activeConversation.type === 'room' && (
          <div className="join-banner">
            <div>
              <strong>You are previewing this public room.</strong>
              <p>Join to post, receive unread counts, and search its messages.</p>
            </div>
            <button
              type="button"
              className="button button--primary"
              onClick={async () => {
                try {
                  await chat.joinRoom(activeConversation.id);
                  await chat.loadConversation(activeConversation.id);
                } catch (err) {
                  notify(err.message, 'error');
                }
              }}
            >
              <UserPlus size={16} /> Join room
            </button>
          </div>
        )}

        <section className="messages-panel" aria-label="Conversation messages">
          <MessageList
            messages={messages}
            currentUser={user}
            conversation={activeConversation}
            loading={loadingMessages}
            loadingOlder={loadingOlder}
            hasOlder={Boolean(nextCursor)}
            onLoadOlder={chat.loadOlder}
            onEdit={chat.editMessage}
            onDeleteRequest={(message) =>
              setConfirm({
                title: 'Delete this message?',
                body: 'The message will be replaced with a deleted notice and removed from search and unread counts.',
                confirmLabel: 'Delete message',
                action: () => chat.deleteMessage(message.id),
              })
            }
          />
        </section>
        <TypingIndicator typingUsers={typingUsers} />
        <MessageComposer
          disabled={!activeConversation.joined}
          placeholder={activeConversation.joined ? `Message ${activeConversation.name}` : 'Join this room to post'}
          onSend={chat.sendMessage}
          onTyping={chat.setTyping}
        />
      </>
    );
  })();

  return (
    <div className={`workspace workspace--${mode} ${detailsOpen ? 'workspace--details-open' : ''}`}>
      <nav className="rail" aria-label="Workspace">
        <Link to="/app" className="rail__brand" aria-label="NEXORA home">
          <MessagesSquare size={24} />
        </Link>
        <NavLink
          to="/app"
          end
          className={({ isActive }) => `rail__link ${isActive ? 'rail__link--active' : ''}`}
          aria-label="Home"
        >
          <Home size={20} />
          {totalUnread > 0 && <span className="rail__badge">{totalUnread > 99 ? '99+' : totalUnread}</span>}
        </NavLink>
        <NavLink
          to="/app/search"
          className={({ isActive }) => `rail__link ${isActive ? 'rail__link--active' : ''}`}
          aria-label="Search"
        >
          <Search size={20} />
        </NavLink>
        <NavLink
          to="/app/people"
          className={({ isActive }) => `rail__link ${isActive ? 'rail__link--active' : ''}`}
          aria-label="People"
        >
          <Users size={20} />
        </NavLink>
        <NavLink
          to="/app/settings"
          className={({ isActive }) => `rail__link ${isActive ? 'rail__link--active' : ''}`}
          aria-label="Settings"
        >
          <Settings size={20} />
        </NavLink>
        <span className="rail__spacer" />
        <button type="button" className="rail__link" onClick={handleLogout} aria-label="Sign out">
          <LogOut size={20} />
        </button>
      </nav>

      <aside className="sidebar" aria-label="Conversations">
        <header className="sidebar__brand">
          <div>
            <p>NEXORA</p>
            <span>{transport === 'polling' ? 'Polling demo' : 'Live workspace'}</span>
          </div>
          <span className="avatar" aria-hidden="true">
            {initials(user.displayName)}
          </span>
        </header>
        <RoomList
          conversations={conversations}
          activeId={conversationId}
          loading={loadingConversations}
          onCreateRoom={chat.createRoom}
          onJoinRoom={async (roomId) => {
            try {
              await chat.joinRoom(roomId);
              navigate(`/app/rooms/${roomId}`);
            } catch (err) {
              notify(err.message, 'error');
            }
          }}
        />
        <footer className="sidebar__user">
          <span className="avatar" aria-hidden="true">
            {initials(user.displayName)}
          </span>
          <span>
            <strong>{user.displayName}</strong>
            <small>
              @{user.username} · {user.role}
            </small>
          </span>
        </footer>
        {demo && <p className="demo-note demo-note--small">Demo data may reset.</p>}
      </aside>

      <main className="center-pane" id="main-content" tabIndex={-1}>
        {center}
      </main>

      <aside className="details-pane" aria-label="Conversation details">
        <div className="details-pane__head">
          <h2>{mode === 'conversation' && activeConversation ? 'Details' : 'Online now'}</h2>
          <button
            type="button"
            className="icon-button details-close"
            onClick={() => setDetailsOpen(false)}
            aria-label="Close details"
          >
            <X size={18} />
          </button>
        </div>
        {mode === 'conversation' && activeConversation ? (
          <>
            <section className="details-card">
              <span className="conversation-head__icon" aria-hidden="true">
                {activeConversation.type === 'dm' ? initials(activeConversation.name) : <Hash size={20} />}
              </span>
              <h3>{activeConversation.name}</h3>
              <p>
                {activeConversation.topic ||
                  (activeConversation.type === 'dm' ? 'Private direct message' : 'No topic set.')}
              </p>
              <dl>
                <div>
                  <dt>Members</dt>
                  <dd>{activeConversation.memberCount}</dd>
                </div>
                <div>
                  <dt>Online</dt>
                  <dd>{activeConversation.onlineCount}</dd>
                </div>
                <div>
                  <dt>Your role</dt>
                  <dd>{activeConversation.memberRole || 'Not joined'}</dd>
                </div>
              </dl>
            </section>

            <PresenceList title="Members" people={members} currentUser={user} onMessage={openDm} />

            {canManageRoom && (
              <section className="details-actions" aria-labelledby="room-settings-heading">
                <h3 id="room-settings-heading">Room settings</h3>
                <form
                  className="mini-form"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    try {
                      await chat.updateRoom(activeConversation.id, roomForm);
                      setRoomDraft(null);
                    } catch (err) {
                      notify(err.message, 'error');
                    }
                  }}
                >
                  <label htmlFor="room-name">Name</label>
                  <input
                    id="room-name"
                    required
                    minLength={2}
                    maxLength={64}
                    value={roomForm.name}
                    onChange={(event) => setRoomForm({ ...roomForm, name: event.target.value })}
                  />
                  <label htmlFor="room-topic">Topic</label>
                  <input
                    id="room-topic"
                    maxLength={180}
                    value={roomForm.topic}
                    onChange={(event) => setRoomForm({ ...roomForm, topic: event.target.value })}
                  />
                  <label htmlFor="room-visibility">Visibility</label>
                  <select
                    id="room-visibility"
                    value={roomForm.visibility}
                    onChange={(event) => setRoomForm({ ...roomForm, visibility: event.target.value })}
                  >
                    <option value="public">Public</option>
                    <option value="private">Private</option>
                  </select>
                  <button className="button button--primary" type="submit">
                    Save room
                  </button>
                </form>

                <label htmlFor="add-member">Add member</label>
                <div className="inline-action">
                  <select id="add-member" value={addMemberId} onChange={(event) => setAddMemberId(event.target.value)}>
                    <option value="">Choose a person</option>
                    {people
                      .filter((person) => !members.some((member) => member.id === person.id))
                      .map((person) => (
                        <option key={person.id} value={person.id}>
                          {person.displayName} (@{person.username})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className="button button--ghost"
                    disabled={!addMemberId}
                    onClick={async () => {
                      try {
                        await chat.addMember(activeConversation.id, addMemberId);
                        setAddMemberId('');
                      } catch (err) {
                        notify(err.message, 'error');
                      }
                    }}
                  >
                    <UserPlus size={16} /> Add
                  </button>
                </div>

                <ul className="member-role-list">
                  {members.map((member) => (
                    <li key={member.id}>
                      <span>{member.displayName}</span>
                      <label>
                        <span className="sr-only">Member role for {member.displayName}</span>
                        <select
                          value={member.memberRole}
                          onChange={async (event) => {
                            try {
                              await chat.updateMemberRole(activeConversation.id, member.id, event.target.value);
                            } catch (err) {
                              notify(err.message, 'error');
                            }
                          }}
                        >
                          <option value="member">Member</option>
                          <option value="moderator">Moderator</option>
                          <option value="owner">Owner</option>
                        </select>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {activeConversation.type === 'room' && activeConversation.joined && (
              <section className="details-actions">
                <button
                  type="button"
                  className="button button--ghost button--wide"
                  onClick={() =>
                    setConfirm({
                      title: `Leave ${activeConversation.name}?`,
                      body: 'You will stop receiving unread counts for this room. Public rooms can be rejoined later.',
                      confirmLabel: 'Leave room',
                      action: async () => {
                        await chat.leaveRoom(activeConversation.id);
                        navigate('/app');
                      },
                    })
                  }
                >
                  Leave room
                </button>
                {canArchiveRoom && (
                  <button
                    type="button"
                    className="button button--danger-ghost button--wide"
                    onClick={() =>
                      setConfirm({
                        title: `Archive ${activeConversation.name}?`,
                        body: 'The room will disappear from conversation lists. Existing records are not hard-deleted.',
                        confirmLabel: 'Archive room',
                        action: async () => {
                          await chat.archiveRoom(activeConversation.id);
                          navigate('/app');
                        },
                      })
                    }
                  >
                    <Archive size={16} /> Archive room
                  </button>
                )}
              </section>
            )}
          </>
        ) : (
          <PresenceList
            title="Online"
            people={presence}
            currentUser={user}
            onMessage={openDm}
            emptyText="Nobody else is online right now."
          />
        )}
      </aside>

      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          body={confirm.body}
          confirmLabel={confirm.confirmLabel}
          busy={confirmBusy}
          onCancel={() => setConfirm(null)}
          onConfirm={runConfirm}
        />
      )}
    </div>
  );
}
