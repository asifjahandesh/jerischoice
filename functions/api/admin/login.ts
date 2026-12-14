import {
  Env, clientIp, createSessionCookie, fail, json, passwordMatches, readJson, requireDb,
} from '../_shared';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const db = requireDb(context.env);
  if (!db || !context.env.ADMIN_PASSWORD || !context.env.SESSION_SECRET) {
    return fail('Service unavailable.', 503);
  }
  const body = await readJson(context.request);
  const submitted = body && typeof body.password === 'string' ? body.password : '';
  if (!submitted || submitted.length > 200) return fail('Invalid login.', 400);

  const ip = clientIp(context.request);
  const now = Date.now();
  try {
    await db.prepare('DELETE FROM admin_login_attempts WHERE attempted_at < ?').bind(now - 24 * 60 * 60 * 1000).run();
    const recent = await db
      .prepare('SELECT COUNT(*) AS failures FROM admin_login_attempts WHERE ip = ? AND success = 0 AND attempted_at >= ?')
      .bind(ip, now - WINDOW_MS)
      .first<{ failures: number }>();
    if ((recent?.failures ?? 0) >= MAX_FAILURES) {
      return fail('Too many attempts. Please try again later.', 429);
    }

    const ok = await passwordMatches(submitted, context.env.ADMIN_PASSWORD);
    await db.prepare('INSERT INTO admin_login_attempts (ip, success, attempted_at) VALUES (?, ?, ?)')
      .bind(ip, ok ? 1 : 0, now).run();

    if (!ok) return fail('Invalid login.', 401);

    const cookie = await createSessionCookie(context.env.SESSION_SECRET);
    return json({ ok: true }, 200, { 'Set-Cookie': cookie });
  } catch {
    return fail('Service unavailable.', 503);
  }
}
