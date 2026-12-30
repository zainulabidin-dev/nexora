// End-to-end main flow with two real browser contexts (two users):
// register -> create/join room -> send/edit/search/delete -> unread/read
// -> file upload/download -> DM -> role denial -> logout/login.
// Every step asserts the visible UI result AND the underlying API state.
// Console errors, page errors, failed requests and unexpected HTTP error
// responses are collected per page and fail the test at the end.
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const BASE_URL = 'http://127.0.0.1:4173';

// The app bootstraps by calling GET /api/auth/me; a 401 there is the
// expected "not signed in yet" signal on the login/register screens.
function isExpectedAnonymousProbe(url, status) {
  return status === 401 && url.includes('/api/auth/me');
}

function watchPage(page, errors, label) {
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const url = message.location()?.url || '';
    if (isExpectedAnonymousProbe(url, 401)) return;
    errors.push(`[${label}] console: ${message.text()} (${url})`);
  });
  page.on('pageerror', (error) => errors.push(`[${label}] pageerror: ${error.message}`));
  page.on('requestfailed', (request) => {
    errors.push(`[${label}] requestfailed: ${request.method()} ${request.url()} ${request.failure()?.errorText}`);
  });
  page.on('response', (response) => {
    if (response.status() < 400) return;
    if (isExpectedAnonymousProbe(response.url(), response.status())) return;
    errors.push(`[${label}] http ${response.status()}: ${response.request().method()} ${response.url()}`);
  });
}

async function api(context, path, options = {}) {
  const response = await context.request.fetch(path, options);
  const text = await response.text();
  const body = (() => {
    try {
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  })();
  return { status: response.status(), body, text };
}

async function registerViaUi(page, user) {
  await page.goto('/register');
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  await page.getByLabel('Display name').fill(user.displayName);
  await page.getByLabel('Username').fill(user.username);
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: /Good to see you/ })).toBeVisible();
}

test('two-user main flow: room, messages, search, files, DM, unread, role denial', async ({ browser }, testInfo) => {
  const suffix = Date.now().toString(36);
  const roomName = `E2E Room ${suffix}`;
  const alice = {
    displayName: `E2E Alice ${suffix}`,
    username: `e2e-alice-${suffix}`,
    email: `e2e-alice-${suffix}@example.test`,
    password: 'Password123!',
  };
  const bob = {
    displayName: `E2E Bob ${suffix}`,
    username: `e2e-bob-${suffix}`,
    email: `e2e-bob-${suffix}@example.test`,
    password: 'Password123!',
  };
  const originalToken = `orig${suffix}`;
  const editedToken = `edited${suffix}`;

  const errors = [];
  const contextA = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 1440, height: 900 } });
  const contextB = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 1440, height: 900 } });
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  watchPage(pageA, errors, 'alice');
  watchPage(pageB, errors, 'bob');

  try {
    // --- Register both users through the UI -------------------------------
    await registerViaUi(pageA, alice);
    await registerViaUi(pageB, bob);
    const meA = await api(contextA, '/api/auth/me');
    expect(meA.status).toBe(200);
    expect(meA.body.user.email).toBe(alice.email);
    expect(meA.body.user.role).toBe('member');
    const meB = await api(contextB, '/api/auth/me');
    expect(meB.body.user.email).toBe(bob.email);

    // --- Alice creates a room and sends the first message -----------------
    await pageA.getByRole('button', { name: 'Create room' }).click();
    await pageA.getByLabel('Room name').fill(roomName);
    await pageA.getByLabel('Topic').fill('End-to-end coverage');
    await pageA.locator('.mini-form button[type="submit"]').click();
    await expect(pageA.getByRole('heading', { name: roomName, level: 1 })).toBeVisible();
    const roomUrl = pageA.url();
    const roomId = roomUrl.split('/').pop();

    const composerA = pageA.getByPlaceholder(`Message ${roomName}`);
    await composerA.fill(`first message ${originalToken}`);
    await pageA.getByRole('button', { name: 'Send message' }).click();
    await expect(pageA.locator('li.message', { hasText: originalToken })).toBeVisible();
    let history = await api(contextA, `/api/conversations/${roomId}/messages`);
    expect(history.body.messages.some((m) => m.text.includes(originalToken))).toBe(true);

    // --- Bob discovers, joins, and reads it -------------------------------
    await pageB.reload();
    await pageB.getByRole('button', { name: `Join ${roomName}` }).click();
    await expect(pageB.getByPlaceholder(`Message ${roomName}`)).toBeEnabled();
    await expect(pageB.locator('li.message', { hasText: originalToken })).toBeVisible();
    const bobConversations = await api(contextB, '/api/conversations?limit=100');
    const bobRoom = bobConversations.body.conversations.find((c) => c.id === roomId);
    expect(bobRoom.joined).toBe(true);

    // --- Unread: Alice writes while Bob is home; badge + API agree --------
    await pageB.goto('/app');
    await composerA.fill('unread ping for bob');
    await pageA.getByRole('button', { name: 'Send message' }).click();
    await expect(pageA.locator('li.message', { hasText: 'unread ping for bob' })).toBeVisible();

    await pageB.reload();
    const roomLinkB = pageB.locator('.room-list a', { hasText: roomName }).first();
    await expect(roomLinkB.locator('.unread-badge')).toHaveText('1');
    let bobState = await api(contextB, '/api/conversations?limit=100');
    expect(bobState.body.conversations.find((c) => c.id === roomId).unreadCount).toBe(1);

    await roomLinkB.click();
    await expect(pageB.locator('li.message', { hasText: 'unread ping for bob' })).toBeVisible();
    await expect(pageB.locator('.room-list a', { hasText: roomName }).first().locator('.unread-badge')).toHaveCount(0);
    bobState = await api(contextB, '/api/conversations?limit=100');
    expect(bobState.body.conversations.find((c) => c.id === roomId).unreadCount).toBe(0);

    // --- Realtime: Bob sends, Alice sees it without reloading -------------
    // (Alice reloads once first so her socket joins the room she created
    // after connecting; memberships are joined at socket connect time.)
    await pageA.reload();
    await expect(pageA.getByPlaceholder(`Message ${roomName}`)).toBeEnabled();
    const composerB = pageB.getByPlaceholder(`Message ${roomName}`);
    await composerB.fill('realtime hello from bob');
    await pageB.getByRole('button', { name: 'Send message' }).click();
    await expect(pageA.locator('li.message', { hasText: 'realtime hello from bob' })).toBeVisible();

    // --- Edit: Alice edits her first message; Bob sees the edit -----------
    const ownMessage = pageA.locator('li.message', { hasText: originalToken });
    await ownMessage.getByRole('button', { name: 'Edit message' }).click();
    await ownMessage.locator('textarea').fill(`first message ${editedToken}`);
    // Not scoped to ownMessage: filling the editor removed the original
    // token from that <li>, so a hasText-scoped locator would never resolve.
    await pageA.locator('.message-edit').getByRole('button', { name: 'Save' }).click();
    await expect(pageA.locator('li.message', { hasText: editedToken })).toBeVisible();
    await expect(pageB.locator('li.message', { hasText: editedToken })).toBeVisible();
    history = await api(contextA, `/api/conversations/${roomId}/messages?limit=100`);
    const edited = history.body.messages.find((m) => m.text.includes(editedToken));
    expect(edited).toBeTruthy();
    expect(edited.editedAt).toBeTruthy();
    expect(history.body.messages.some((m) => m.text.includes(originalToken))).toBe(false);

    // --- Search finds the edited message ----------------------------------
    await pageA.getByRole('link', { name: 'Search' }).click();
    await expect(pageA.getByRole('heading', { name: 'Search messages' })).toBeVisible();
    await pageA.getByPlaceholder('Search decisions, files, people…').fill(editedToken);
    const result = pageA.locator('.search-result', { hasText: editedToken });
    await expect(result).toBeVisible();
    const searchApi = await api(contextA, `/api/messages/search?q=${editedToken}`);
    expect(searchApi.body.count).toBe(1);
    expect(searchApi.body.results[0].conversationId).toBe(roomId);
    await result.click();
    await expect(pageA.getByPlaceholder(`Message ${roomName}`)).toBeEnabled();

    // --- File upload + download (UI download and API bytes) ---------------
    const fileName = `e2e-notes-${suffix}.txt`;
    const fileContent = `attachment body ${suffix}\n`;
    await pageA.getByLabel('Attach file', { exact: true }).setInputFiles({
      name: fileName,
      mimeType: 'text/plain',
      buffer: Buffer.from(fileContent, 'utf8'),
    });
    await pageA.getByPlaceholder(`Message ${roomName}`).fill('with attachment');
    await pageA.getByRole('button', { name: 'Send message' }).click();
    const attachmentLink = pageA.locator('a.attachment', { hasText: fileName });
    await expect(attachmentLink).toBeVisible();
    await expect(pageB.locator('a.attachment', { hasText: fileName })).toBeVisible();

    const [download] = await Promise.all([pageA.waitForEvent('download'), attachmentLink.click()]);
    const downloadPath = testInfo.outputPath(fileName);
    await download.saveAs(downloadPath);
    expect(await readFile(downloadPath, 'utf8')).toBe(fileContent);

    history = await api(contextB, `/api/conversations/${roomId}/messages?limit=100`);
    const fileMessage = history.body.messages.find((m) => m.attachments.length);
    expect(fileMessage.attachments[0].filename).toBe(fileName);
    const downloadApi = await api(contextB, `/api/attachments/${fileMessage.attachments[0].id}/download`);
    expect(downloadApi.status).toBe(200);
    expect(downloadApi.text).toBe(fileContent);

    // --- Delete: tombstone in UI and API ----------------------------------
    await pageA.getByPlaceholder(`Message ${roomName}`).fill('delete me e2e');
    await pageA.getByRole('button', { name: 'Send message' }).click();
    const doomed = pageA.locator('li.message', { hasText: 'delete me e2e' });
    await expect(doomed).toBeVisible();
    await doomed.getByRole('button', { name: 'Delete message' }).click();
    await pageA.locator('.dialog').getByRole('button', { name: 'Delete message' }).click();
    await expect(pageA.getByText('This message was deleted.').first()).toBeVisible();
    history = await api(contextA, `/api/conversations/${roomId}/messages?limit=100`);
    const tombstone = history.body.messages.find((m) => m.deletedAt && m.authorId === meA.body.user.id);
    expect(tombstone).toBeTruthy();
    expect(tombstone.text).toBe('');

    // --- DM: Alice messages Bob privately; unread then read ---------------
    await pageA.getByRole('link', { name: 'People' }).click();
    await expect(pageA.getByRole('heading', { name: 'People', level: 1 })).toBeVisible();
    await pageA.getByPlaceholder('Search name, username, or email').fill(bob.username);
    await pageA
      .locator('main.center-pane')
      .getByRole('button', { name: `Message ${bob.displayName}` })
      .click();
    await expect(pageA.getByRole('heading', { name: bob.displayName, level: 1 })).toBeVisible();
    const dmId = pageA.url().split('/').pop();
    await pageA.getByPlaceholder(`Message ${bob.displayName}`).fill('private dm e2e hello');
    await pageA.getByRole('button', { name: 'Send message' }).click();
    await expect(pageA.locator('li.message', { hasText: 'private dm e2e hello' })).toBeVisible();

    await pageB.reload();
    const dmLinkB = pageB.locator('.room-list a', { hasText: alice.displayName }).first();
    await expect(dmLinkB.locator('.unread-badge')).toHaveText('1');
    let bobDmState = await api(contextB, '/api/conversations?limit=100');
    expect(bobDmState.body.conversations.find((c) => c.id === dmId).unreadCount).toBe(1);
    await dmLinkB.click();
    await expect(pageB.locator('li.message', { hasText: 'private dm e2e hello' })).toBeVisible();
    bobDmState = await api(contextB, '/api/conversations?limit=100');
    expect(bobDmState.body.conversations.find((c) => c.id === dmId).unreadCount).toBe(0);

    // --- Role denial: no admin UI for members, API refuses self-promotion -
    await pageB.getByRole('link', { name: 'Settings' }).click();
    await expect(pageB.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
    await expect(pageB.getByRole('heading', { name: 'Global roles' })).toHaveCount(0);
    const promote = await api(contextB, `/api/users/${meB.body.user.id}/role`, {
      method: 'PATCH',
      data: { role: 'admin' },
    });
    expect(promote.status).toBe(403);
    const meBAfter = await api(contextB, '/api/auth/me');
    expect(meBAfter.body.user.role).toBe('member');

    // --- Logout and login again -------------------------------------------
    await pageB.getByRole('button', { name: 'Sign out' }).click();
    await expect(pageB.getByRole('heading', { name: 'Sign in to NEXORA' })).toBeVisible();
    expect((await api(contextB, '/api/auth/me')).status).toBe(401);
    await pageB.getByLabel('Email').fill(bob.email);
    await pageB.getByLabel('Password', { exact: true }).fill(bob.password);
    await pageB.getByRole('button', { name: 'Sign in' }).click();
    await expect(pageB.getByRole('heading', { name: /Good to see you/ })).toBeVisible();
    expect((await api(contextB, '/api/auth/me')).body.user.email).toBe(bob.email);

    // --- No unexpected browser errors anywhere in the flow ----------------
    expect(errors, errors.join('\n')).toEqual([]);
  } finally {
    await contextA.close();
    await contextB.close();
  }
});

test('unauthenticated visit to /app redirects to sign-in', async ({ page }) => {
  const errors = [];
  watchPage(page, errors, 'anon');
  await page.goto('/app');
  await expect(page.getByRole('heading', { name: 'Sign in to NEXORA' })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('error collector can fail: injected console/page errors are captured', async ({ page }) => {
  const errors = [];
  watchPage(page, errors, 'proof');
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in to NEXORA' })).toBeVisible();
  expect(errors).toEqual([]);

  await page.evaluate(() => {
    console.error('intentional e2e collector proof');
    setTimeout(() => {
      throw new Error('intentional e2e pageerror proof');
    }, 0);
  });
  await expect.poll(() => errors.join('\n'), { timeout: 5000 }).toContain('intentional e2e collector proof');
  await expect.poll(() => errors.join('\n'), { timeout: 5000 }).toContain('intentional e2e pageerror proof');
  // The collector having caught both proves the main flow's empty-errors
  // assertion is not vacuous.
  expect(errors.length).toBeGreaterThanOrEqual(2);
});
