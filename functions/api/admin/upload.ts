import { Env, fail, hasValidSession, json, requireDb } from '../_shared';

// Direct product image upload. The browser resizes/compresses first, then
// sends a data URL as JSON. Images are stored in D1 (product_images) and
// served publicly from /api/images/<id>. No external storage account needed.
const MAX_BODY_CHARS = 2_300_000; // about 1.7MB of base64 plus JSON overhead
const MAX_IMAGE_BYTES = 1_500_000;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

function magicMatches(mime: string, bytes: Uint8Array): boolean {
  if (mime === 'image/jpeg') return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === 'image/png') {
    return bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  }
  if (mime === 'image/webp') {
    return bytes.length > 12
      && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF'
      && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  }
  return false;
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const db = requireDb(context.env);
  if (!db) return fail('Service unavailable.', 503);
  if (!(await hasValidSession(context.request, context.env))) return fail('Unauthorized.', 401);

  const contentType = context.request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return fail('Please upload an image file.', 400);
  }
  const declaredLength = Number(context.request.headers.get('content-length') || '0');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_CHARS) {
    return fail('Image is too large. Please choose a smaller photo.', 413);
  }
  const text = await context.request.text().catch(() => '');
  if (!text || text.length > MAX_BODY_CHARS) {
    return fail('Image is too large. Please choose a smaller photo.', 413);
  }

  let dataUrl = '';
  try {
    const parsed = JSON.parse(text) as { dataUrl?: unknown };
    dataUrl = typeof parsed.dataUrl === 'string' ? parsed.dataUrl : '';
  } catch {
    return fail('Please upload an image file.', 400);
  }

  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match || !ALLOWED_MIME.has(match[1])) {
    return fail('Only JPG, PNG or WebP images are allowed.', 400);
  }
  const mime = match[1];
  const base64 = match[2];
  if (base64.length % 4 !== 0) return fail('Image file looks damaged. Please try again.', 400);

  let bytes: Uint8Array;
  try {
    const binary = atob(base64);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  } catch {
    return fail('Image file looks damaged. Please try again.', 400);
  }
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) {
    return fail('Image is too large. Please choose a smaller photo.', 413);
  }
  if (!magicMatches(mime, bytes)) {
    return fail('That file is not a valid JPG, PNG or WebP image.', 400);
  }

  const id = crypto.randomUUID();
  try {
    await db.prepare(
      'CREATE TABLE IF NOT EXISTS product_images (id TEXT PRIMARY KEY, mime TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)',
    ).run();
    await db.prepare(
      'INSERT INTO product_images (id, mime, data) VALUES (?, ?, ?)',
    ).bind(id, mime, base64).run();
  } catch {
    return fail('Upload failed. Please try again.', 503);
  }
  return json({ ok: true, id, url: `/api/images/${id}` }, 201);
}
