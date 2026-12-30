// API/static security headers and per-process rate guards. A scaled
// production deployment should also enforce limits at the platform edge.
export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.path.startsWith('/api')) {
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    res.setHeader('Cache-Control', 'no-store');
  } else {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
  }
  next();
}

export function rateLimit({
  windowMs = 10 * 60 * 1000,
  max = 300,
  key = null,
  message = 'Too many requests. Please wait a few minutes and try again.',
} = {}) {
  const hits = new Map();
  return (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
    const now = Date.now();
    const bucket = key ? key(req) : req.ip || req.socket?.remoteAddress || 'unknown';
    const recent = (hits.get(bucket) || []).filter((time) => now - time < windowMs);
    if (recent.length >= max) return res.status(429).json({ error: message });
    recent.push(now);
    hits.set(bucket, recent);
    return next();
  };
}

export function writeRateLimit(options = {}) {
  return rateLimit(options);
}

export function authRateLimit() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    key: (req) => `${req.ip || 'unknown'}:${String(req.body?.email || '').toLowerCase()}`,
    message: 'Too many sign-in attempts. Please wait 15 minutes and try again.',
  });
}

export function uploadRateLimit() {
  return rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 60,
    key: (req) => req.user?.id || req.ip || 'unknown',
    message: 'Too many uploads. Please wait a few minutes and try again.',
  });
}

export function csrfOriginCheck(clientOrigins) {
  const allowed = new Set(clientOrigins);
  return (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (!origin) return next();
    const host = req.get('host');
    const sameOrigin = host && origin === `${req.protocol}://${host}`;
    if (sameOrigin || allowed.has(origin)) return next();
    return res.status(403).json({ error: 'Request origin is not allowed.' });
  };
}
