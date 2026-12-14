import { clearSessionCookie, json } from '../_shared';

export async function onRequestPost(): Promise<Response> {
  return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie() });
}
