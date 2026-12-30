export const AUTH_COOKIE = 'nexora_session';

export function cookieOptions({ secure = false } = {}) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

export function requireAuth(chatService) {
  return async (req, res, next) => {
    try {
      const user = await chatService.userFromToken(req.cookies?.[AUTH_COOKIE]);
      if (!user) return res.status(401).json({ error: 'Sign in to continue.' });
      req.user = user;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export function parseCookies(header = '') {
  return Object.fromEntries(
    String(header)
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const index = part.indexOf('=');
        if (index === -1) return [part, ''];
        return [part.slice(0, index), decodeURIComponent(part.slice(index + 1))];
      }),
  );
}
