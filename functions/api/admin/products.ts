import {
  Env, ProductRow, fail, hasValidSession, json, productToApi, readJson, requireDb, validateProductInput,
} from '../_shared';

export async function onRequestGet(context: { request: Request; env: Env }): Promise<Response> {
  const db = requireDb(context.env);
  if (!db) return fail('Service unavailable.', 503);
  if (!(await hasValidSession(context.request, context.env))) return fail('Unauthorized.', 401);
  try {
    const { results } = await db
      .prepare('SELECT id, name, category, price, discount, description, image, stock, sizes, colors, active FROM products ORDER BY rowid ASC')
      .all<ProductRow>();
    return json({ products: results.map(productToApi) });
  } catch {
    return fail('Service unavailable.', 503);
  }
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const db = requireDb(context.env);
  if (!db) return fail('Service unavailable.', 503);
  if (!(await hasValidSession(context.request, context.env))) return fail('Unauthorized.', 401);
  const body = await readJson(context.request);
  const input = body ? validateProductInput(body) : null;
  if (!input) return fail('Please check the product fields.', 400);
  const id = `p-${Date.now().toString(36)}-${[...crypto.getRandomValues(new Uint8Array(3))]
    .map(byte => byte.toString(36).padStart(2, '0')).join('').slice(0, 5)}`;
  try {
    await db.prepare(
      'INSERT INTO products (id, name, category, price, discount, description, image, stock, sizes, colors, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(
      id, input.name, input.category, input.price, input.discount, input.description,
      input.image, input.stock, JSON.stringify(input.sizes), JSON.stringify(input.colors), input.active,
    ).run();
    return json({ ok: true, id }, 201);
  } catch {
    return fail('Service unavailable.', 503);
  }
}
