// Shared test harness for the NEXORA server suites.
//
// Every suite gets its own in-process Express app (and, when requested, a
// Socket.io server) backed by a fresh MemoryStore, bound to an ephemeral
// loopback port. Nothing here touches real data, the network beyond
// 127.0.0.1, or files outside the OS temp directory.
//
// The harness is deliberately assertion-free: it returns raw status,
// headers and parsed bodies so each test states its own expectation. That
// a wrong expectation really fails is proven in tests/harness.test.js,
// which runs a deliberately failing test file through the same runner.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { MemoryStore } from '../../src/store/memoryStore.js';
import { ChatService } from '../../src/services/chatService.js';
import { createApp } from '../../src/app.js';
import { attachSocket } from '../../src/socket/index.js';

export const TEST_JWT_SECRET = 'nexora-test-secret-not-for-production';
export const TEST_ORIGIN = 'http://localhost:5173';

let userCounter = 0;

/** Unique, valid registration payload. Override any field per test. */
export function userPayload(overrides = {}) {
  userCounter += 1;
  const suffix = `${Date.now().toString(36)}-${userCounter}-${randomUUID().slice(0, 6)}`;
  return {
    displayName: `Test User ${userCounter}`,
    username: `test-user-${suffix}`,
    email: `test-user-${suffix}@example.test`,
    password: 'Password123!',
    ...overrides,
  };
}

/**
 * Minimal cookie-jar HTTP client. Captures Set-Cookie (including the
 * clearing cookie on logout) and replays it, like a browser would.
 */
export class Client {
  constructor(base) {
    this.base = base;
    this.cookies = new Map();
    this.user = null;
    this.payload = null;
  }

  cookieHeader() {
    return [...this.cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  absorbCookies(headers) {
    const setCookies = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
    for (const header of setCookies) {
      const [pair] = header.split(';');
      const index = pair.indexOf('=');
      if (index === -1) continue;
      const name = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      // An empty value or an expiry in the past is a cleared cookie.
      if (!value || /expires=thu, 01 jan 1970/i.test(header) || /max-age=0(?:;|$)/i.test(header)) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, value);
      }
    }
    return setCookies;
  }

  /**
   * @returns {{status:number, headers:Headers, setCookies:string[],
   *            body:any, text:string, buffer:Buffer}}
   */
  async request(path, { method = 'GET', json, form, headers = {}, rawBody } = {}) {
    const finalHeaders = { ...headers };
    const cookie = this.cookieHeader();
    if (cookie && !('cookie' in finalHeaders) && !('Cookie' in finalHeaders)) {
      finalHeaders.cookie = cookie;
    }
    let body;
    if (form !== undefined) {
      body = form;
    } else if (json !== undefined) {
      finalHeaders['content-type'] = finalHeaders['content-type'] || 'application/json';
      body = JSON.stringify(json);
    } else if (rawBody !== undefined) {
      body = rawBody;
    }
    const response = await fetch(`${this.base}${path}`, { method, headers: finalHeaders, body });
    const setCookies = this.absorbCookies(response.headers);
    const buffer = Buffer.from(await response.arrayBuffer());
    const text = buffer.toString('utf8');
    const parsed = (() => {
      try {
        return text ? JSON.parse(text) : null;
      } catch {
        return null;
      }
    })();
    return { status: response.status, headers: response.headers, setCookies, body: parsed, text, buffer };
  }

  get(path, options) {
    return this.request(path, { ...options, method: 'GET' });
  }

  post(path, json = {}, options = {}) {
    return this.request(path, { ...options, method: 'POST', json });
  }

  patch(path, json = {}, options = {}) {
    return this.request(path, { ...options, method: 'PATCH', json });
  }

  delete(path, options = {}) {
    return this.request(path, { ...options, method: 'DELETE' });
  }

  /** Register a fresh account on this client and remember it. */
  async register(overrides = {}) {
    const payload = userPayload(overrides);
    const result = await this.post('/api/auth/register', payload);
    if (result.status !== 201) {
      throw new Error(`register failed (${result.status}): ${result.text}`);
    }
    this.payload = payload;
    this.user = result.body.user;
    return result;
  }

  async login(email = this.payload?.email, password = this.payload?.password) {
    const result = await this.post('/api/auth/login', { email, password });
    if (result.status === 200) this.user = result.body.user;
    return result;
  }

  /** Post a message, optionally with one file attachment. */
  async sendMessage(conversationId, text = '', file = null) {
    const form = new FormData();
    form.append('text', text);
    if (file) {
      form.append('file', new Blob([file.data], { type: file.type }), file.name);
    }
    return this.request(`/api/conversations/${conversationId}/messages`, { method: 'POST', form });
  }
}

/**
 * Start an isolated app server for one suite.
 * Options: transport ('socket' | 'polling'), seedDemoUsers, adminEmail,
 * withSocket (attach Socket.io), clientOrigins.
 */
export async function startTestServer({
  transport = 'socket',
  seedDemoUsers = false,
  adminEmail = '',
  withSocket = false,
  clientOrigins = [TEST_ORIGIN],
} = {}) {
  const store = new MemoryStore();
  await store.init();
  const chatService = new ChatService(store, {
    jwtSecret: TEST_JWT_SECRET,
    adminEmail,
    seedDemoUsers,
    storeMode: 'memory',
  });
  await chatService.init();
  const app = createApp({ chatService, storeMode: 'memory', clientOrigins, transport });
  const httpServer = createServer(app);
  let io = null;
  if (withSocket) io = attachSocket(httpServer, { chatService, clientOrigins });
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address();
  const base = `http://127.0.0.1:${port}`;

  let closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    if (io) await new Promise((resolve) => io.close(resolve));
    await new Promise((resolve) => {
      httpServer.close(resolve);
      httpServer.closeAllConnections?.();
    });
    await store.close();
  }

  return {
    base,
    port,
    store,
    chatService,
    httpServer,
    io,
    close,
    client: () => new Client(base),
    /** Register a brand-new user on a brand-new client. */
    async newUser(overrides = {}) {
      const client = new Client(base);
      await client.register(overrides);
      return client;
    },
  };
}

/** Poll until `check()` returns a truthy value or the deadline passes. */
export async function waitFor(check, { timeoutMs = 5000, intervalMs = 50, label = 'condition' } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  for (;;) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    if (Date.now() >= deadline) {
      throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
