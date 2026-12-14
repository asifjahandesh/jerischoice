import {
  Env, SETTING_KEYS, cleanText, fail, getSettings, hasValidSession, json, normalizeBdPhone, readJson, requireDb,
} from '../_shared';

export async function onRequestGet(context: { request: Request; env: Env }): Promise<Response> {
  const db = requireDb(context.env);
  if (!db) return fail('Service unavailable.', 503);
  if (!(await hasValidSession(context.request, context.env))) return fail('Unauthorized.', 401);
  return json({ settings: await getSettings(db) });
}

export async function onRequestPut(context: { request: Request; env: Env }): Promise<Response> {
  const db = requireDb(context.env);
  if (!db) return fail('Service unavailable.', 503);
  if (!(await hasValidSession(context.request, context.env))) return fail('Unauthorized.', 401);
  const body = await readJson(context.request);
  if (!body || !body.settings || typeof body.settings !== 'object') return fail('Invalid settings.', 400);
  const incoming = body.settings as Record<string, unknown>;
  const updates: Array<[string, string]> = [];

  for (const key of SETTING_KEYS) {
    if (!(key in incoming)) continue;
    const raw = incoming[key];
    if (key === 'whatsapp_number' || key === 'bkash_number' || key === 'nagad_number') {
      const phone = normalizeBdPhone(raw);
      if (!phone) return fail('Please enter valid Bangladeshi mobile numbers.', 400);
      updates.push([key, phone]);
    } else if (key.startsWith('delivery_charge_')) {
      const amount = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isFinite(amount) || amount < 0 || amount > 100000) return fail('Delivery charge must be a valid amount.', 400);
      updates.push([key, String(Math.round(amount))]);
    } else if (key === 'shop_address') {
      const address = cleanText(raw, 200);
      if (address.length < 5) return fail('Please enter the shop address.', 400);
      updates.push([key, address]);
    }
  }
  if (updates.length === 0) return fail('No settings to update.', 400);

  try {
    await db.batch(updates.map(([key, value]) => db.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')",
    ).bind(key, value)));
    return json({ ok: true, settings: await getSettings(db) });
  } catch {
    return fail('Service unavailable.', 503);
  }
}
