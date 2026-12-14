import {
  DEFAULT_SETTINGS, Env, SETTING_KEYS, clientIp, fail, hasValidSession, json,
  passwordMatches, readJson, requireDb,
} from '../_shared';

// Destructive reset, admin only. Requires a valid session AND the admin
// password re-entered in the body, plus confirm: "RESET" exactly.
// Scopes:
//  - "orders": delete all orders and order items only.
//  - "all": also delete all products, uploaded product photos, and reset
//    settings to defaults. Admin password/session are Cloudflare secrets
//    and are never touched here.
// Failed password attempts count toward the same login lockout.

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const db = requireDb(context.env);
  if (!db || !context.env.ADMIN_PASSWORD) return fail('Service unavailable.', 503);
  if (!(await hasValidSession(context.request, context.env))) return fail('Unauthorized.', 401);

  const body = await readJson(context.request);
  const scope = body && typeof body.scope === 'string' ? body.scope : '';
  const confirm = body && typeof body.confirm === 'string' ? body.confirm : '';
  const password = body && typeof body.password === 'string' ? body.password : '';
  if (scope !== 'orders' && scope !== 'all') return fail('Invalid reset scope.', 400);
  if (confirm !== 'RESET') return fail('Please type RESET to confirm.', 400);
  if (!password || password.length > 200) return fail('Please enter the admin password.', 400);

  const ip = clientIp(context.request);
  const now = Date.now();
  try {
    const recent = await db
      .prepare('SELECT COUNT(*) AS failures FROM admin_login_attempts WHERE ip = ? AND success = 0 AND attempted_at >= ?')
      .bind(ip, now - WINDOW_MS)
      .first<{ failures: number }>();
    if ((recent?.failures ?? 0) >= MAX_FAILURES) {
      return fail('Too many attempts. Please try again later.', 429);
    }

    const ok = await passwordMatches(password, context.env.ADMIN_PASSWORD);
    if (!ok) {
      await db.prepare('INSERT INTO admin_login_attempts (ip, success, attempted_at) VALUES (?, 0, ?)')
        .bind(ip, now).run();
      return fail('Wrong admin password. Nothing was deleted.', 401);
    }

    // Make sure the uploaded-photos table exists so counts/deletes never error.
    await db.prepare(
      'CREATE TABLE IF NOT EXISTS product_images (id TEXT PRIMARY KEY, mime TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)',
    ).run();

    const count = async (table: string): Promise<number> => {
      const row = await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>();
      return row?.n ?? 0;
    };
    const deleted = {
      orders: await count('orders'),
      orderItems: await count('order_items'),
      products: scope === 'all' ? await count('products') : 0,
      productImages: scope === 'all' ? await count('product_images') : 0,
    };

    const statements = [
      db.prepare('DELETE FROM order_items'),
      db.prepare('DELETE FROM orders'),
    ];
    if (scope === 'all') {
      statements.push(
        db.prepare('DELETE FROM products'),
        db.prepare('DELETE FROM product_images'),
        db.prepare('DELETE FROM settings'),
        ...SETTING_KEYS.map(key => db.prepare(
          "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))",
        ).bind(key, DEFAULT_SETTINGS[key])),
      );
    }
    statements.push(db.prepare('DELETE FROM admin_login_attempts'));
    await db.batch(statements);

    return json({ ok: true, scope, deleted, settingsReset: scope === 'all' });
  } catch {
    return fail('Reset failed. Please try again.', 503);
  }
}
