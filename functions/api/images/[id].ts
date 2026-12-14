import { Env, requireDb } from '../_shared';

// Public serving of uploaded product images stored in D1.
export async function onRequestGet(context: {
  request: Request;
  env: Env;
  params: { id?: string | string[] };
}): Promise<Response> {
  const db = requireDb(context.env);
  const id = Array.isArray(context.params.id) ? context.params.id[0] : context.params.id;
  if (!db || !id || !/^[A-Za-z0-9-]{8,64}$/.test(id)) {
    return new Response('Not found', { status: 404, headers: { 'X-Content-Type-Options': 'nosniff' } });
  }
  try {
    await db.prepare(
      'CREATE TABLE IF NOT EXISTS product_images (id TEXT PRIMARY KEY, mime TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)',
    ).run();
    const row = await db.prepare(
      'SELECT mime, data FROM product_images WHERE id = ?',
    ).bind(id).first<{ mime: string; data: string }>();
    if (!row || !['image/jpeg', 'image/png', 'image/webp'].includes(row.mime)) {
      return new Response('Not found', { status: 404, headers: { 'X-Content-Type-Options': 'nosniff' } });
    }
    const binary = atob(row.data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Response(bytes, {
      status: 200,
      headers: {
        'Content-Type': row.mime,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
      },
    });
  } catch {
    return new Response('Not found', { status: 404, headers: { 'X-Content-Type-Options': 'nosniff' } });
  }
}
