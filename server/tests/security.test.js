// Security behaviour: response headers, CORS allow-list, CSRF origin
// check, and rate limiting (middleware units + live HTTP where practical).
//
// The auth limiter allows 30 attempts per IP+email per 15 minutes; proving
// the 31st over HTTP would need 31 bcrypt comparisons, so that boundary is
// asserted directly against the middleware, which is the exact code the
// router mounts. The write limiter (600) is likewise unit-asserted.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  authRateLimit,
  csrfOriginCheck,
  rateLimit,
  securityHeaders,
  uploadRateLimit,
  writeRateLimit,
} from '../src/middleware/security.js';
import { cookieOptions, parseCookies } from '../src/middleware/auth.js';
import { startTestServer, TEST_ORIGIN } from './helpers/harness.js';

function fakeRes() {
  return {
    headers: {},
    statusCode: 200,
    body: null,
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function run(middleware, req) {
  const res = fakeRes();
  let passed = false;
  middleware(req, res, () => {
    passed = true;
  });
  return { res, passed };
}

test('securityHeaders: API responses are no-store with a locked-down CSP', () => {
  const { res, passed } = run(securityHeaders, { path: '/api/health' });
  assert.equal(passed, true);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['x-frame-options'], 'DENY');
  assert.equal(res.headers['referrer-policy'], 'no-referrer');
  assert.match(res.headers['permissions-policy'], /camera=\(\)/);
  assert.equal(res.headers['content-security-policy'], "default-src 'none'; frame-ancestors 'none'");
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('securityHeaders: page responses allow only same-origin assets', () => {
  const { res } = run(securityHeaders, { path: '/' });
  const csp = res.headers['content-security-policy'];
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(res.headers['cache-control'], undefined);
});

test('writeRateLimit lets reads through and 429s excess writes per IP', () => {
  const mw = writeRateLimit({ max: 2 });
  const req = (method, ip = '127.0.0.1') => ({ method, ip });
  assert.equal(run(mw, req('GET')).passed, true);
  assert.equal(run(mw, req('HEAD')).passed, true);
  assert.equal(run(mw, req('POST')).passed, true);
  assert.equal(run(mw, req('POST')).passed, true);
  const blocked = run(mw, req('POST'));
  assert.equal(blocked.passed, false);
  assert.equal(blocked.res.statusCode, 429);
  assert.match(blocked.res.body.error, /Too many requests/);
  // A different client IP has its own bucket; reads still pass.
  assert.equal(run(mw, req('POST', '127.0.0.2')).passed, true);
  assert.equal(run(mw, req('GET')).passed, true);
});

test('authRateLimit caps at 30 attempts per IP+email, other emails unaffected', () => {
  const mw = authRateLimit();
  const attempt = (email) => run(mw, { method: 'POST', ip: '127.0.0.1', body: { email } });
  for (let i = 0; i < 30; i += 1) {
    assert.equal(attempt('victim@example.test').passed, true, `attempt ${i + 1}`);
  }
  const blocked = attempt('Victim@Example.Test'); // case-insensitive bucket
  assert.equal(blocked.passed, false);
  assert.equal(blocked.res.statusCode, 429);
  assert.match(blocked.res.body.error, /Too many sign-in attempts/);
  assert.equal(attempt('someone-else@example.test').passed, true);
});

test('uploadRateLimit caps at 60 uploads per user', () => {
  const mw = uploadRateLimit();
  const attempt = (id) => run(mw, { method: 'POST', ip: '127.0.0.1', user: { id } });
  for (let i = 0; i < 60; i += 1) assert.equal(attempt('user-1').passed, true);
  const blocked = attempt('user-1');
  assert.equal(blocked.passed, false);
  assert.equal(blocked.res.statusCode, 429);
  assert.equal(attempt('user-2').passed, true);
});

test('rateLimit window expires old hits', async () => {
  const mw = rateLimit({ windowMs: 30, max: 1 });
  const req = { method: 'POST', ip: '127.0.0.1' };
  assert.equal(run(mw, req).passed, true);
  assert.equal(run(mw, req).passed, false);
  await new Promise((resolve) => setTimeout(resolve, 45));
  assert.equal(run(mw, req).passed, true);
});

test('csrfOriginCheck blocks foreign origins, allows same/allowed/absent', () => {
  const mw = csrfOriginCheck([TEST_ORIGIN]);
  const req = (origin, method = 'POST') => ({
    method,
    protocol: 'http',
    get: (name) => (name === 'origin' ? origin : name === 'host' ? '127.0.0.1:4000' : undefined),
  });
  assert.equal(run(mw, req('https://evil.example')).passed, false);
  assert.equal(run(mw, req('https://evil.example')).res.statusCode, 403);
  assert.equal(run(mw, req(TEST_ORIGIN)).passed, true);
  assert.equal(run(mw, req('http://127.0.0.1:4000')).passed, true, 'same origin');
  assert.equal(run(mw, req(undefined)).passed, true, 'non-browser clients send no Origin');
  assert.equal(run(mw, req('https://evil.example', 'GET')).passed, true, 'safe methods exempt');
});

test('cookie helpers: httpOnly session options and cookie parsing', () => {
  const options = cookieOptions({ secure: true });
  assert.equal(options.httpOnly, true);
  assert.equal(options.sameSite, 'lax');
  assert.equal(options.secure, true);
  assert.equal(options.path, '/');
  assert.deepEqual(parseCookies('a=1; nexora_session=abc%20def; empty='), {
    a: '1',
    nexora_session: 'abc def',
    empty: '',
  });
  assert.deepEqual(parseCookies(''), {});
  assert.deepEqual(parseCookies(undefined), {});
});

let server;
let user;

before(async () => {
  server = await startTestServer();
  user = await server.newUser({ displayName: 'Sec User' });
});

after(() => server.close());

test('live API responses carry the security headers and no x-powered-by', async () => {
  const { status, headers } = await server.client().get('/api/health');
  assert.equal(status, 200);
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.equal(headers.get('x-frame-options'), 'DENY');
  assert.equal(headers.get('cache-control'), 'no-store');
  assert.match(headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(headers.get('x-powered-by'), null);
});

test('CORS reflects only allow-listed origins, with credentials', async () => {
  const allowed = await server.client().get('/api/health', { headers: { origin: TEST_ORIGIN } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), TEST_ORIGIN);
  assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');
  const foreign = await server.client().get('/api/health', { headers: { origin: 'https://evil.example' } });
  assert.notEqual(foreign.headers.get('access-control-allow-origin'), 'https://evil.example');
});

test('live CSRF check: foreign Origin on a write is 403, same origin passes', async () => {
  const foreign = await user.post('/api/rooms', { name: 'CSRF Room' }, { headers: { origin: 'https://evil.example' } });
  assert.equal(foreign.status, 403);
  assert.match(foreign.body.error, /origin is not allowed/);
  const sameOrigin = await user.post('/api/rooms', { name: 'CSRF Room' }, { headers: { origin: server.base } });
  assert.equal(sameOrigin.status, 201);
  const allowedOrigin = await user.post(
    '/api/rooms',
    { name: 'Allowed Origin Room' },
    { headers: { origin: TEST_ORIGIN } },
  );
  assert.equal(allowedOrigin.status, 201);
});

test('malformed JSON and oversized JSON bodies are honest 400/413s', async () => {
  const malformed = await user.request('/api/rooms', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    rawBody: '{not json',
  });
  assert.equal(malformed.status, 400);
  assert.match(malformed.body.error, /valid JSON/);
});

test('oversized JSON body is a 413', async () => {
  const oversized = await user.post('/api/rooms', { name: 'Big Room', topic: 't'.repeat(70 * 1024) });
  assert.equal(oversized.status, 413);
});

test('unknown API routes are JSON 404s, not HTML stack pages', async () => {
  const { status, body, headers } = await user.get('/api/definitely-not-a-route');
  assert.equal(status, 404);
  assert.equal(body.error, 'Not found.');
  assert.match(headers.get('content-type'), /application\/json/);
});
