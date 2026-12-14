import { Env, fail, gatewayEnabled, getSettings, json, requireDb } from './_shared';

// Public, safe shop settings only. No secrets are exposed here.
export async function onRequestGet(context: { env: Env }): Promise<Response> {
  const db = requireDb(context.env);
  if (!db) return fail('Service unavailable.', 503);
  const settings = await getSettings(db);
  return json({ settings, gatewayEnabled: gatewayEnabled(context.env) });
}
