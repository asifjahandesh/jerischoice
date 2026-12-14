import {
  Env, fail, hasValidSession, json, readJson, requireDb, validateProductInput,
} from '../../_shared';

export async function onRequestPut(
  context: { request: Request; env: Env; params: { id: string } },
): Promise<Response> {
  const db = requireDb(context.env);
  if (!db) return fail('Service unavailable.', 503);
  if (!(await hasValidSession(context.request, context.env))) return fail('Unauthorized.', 401);
  const body = await readJson(context.request);
  const input = body ? validateProductInput(body) : null;
  if (!input) return fail('Please check the product fields.', 400);
  try {
    const result = await db.prepare(
      "UPDATE products SET name = ?, category = ?, price = ?, discount = ?, description = ?, image = ?, stock = ?, sizes = ?, colors = ?, active = ?, updated_at = datetime('now') WHERE id = ?",
    ).bind(
      input.name, input.category, input.price, input.discount, input.description,
      input.image, input.stock, JSON.stringify(input.sizes), JSON.stringify(input.colors),
      input.active, context.params.id,
    ).run();
    if ((result.meta.changes ?? 0) !== 1) return fail('Product not found.', 404);
    return json({ ok: true });
  } catch {
    return fail('Service unavailable.', 503);
  }
}

export async function onRequestDelete(
  context: { request: Request; env: Env; params: { id: string } },
): Promise<Response> {
  const db = requireDb(context.env);
  if (!db) return fail('Service unavailable.', 503);
  if (!(await hasValidSession(context.request, context.env))) return fail('Unauthorized.', 401);
  try {
    // Soft delete keeps order history intact.
    const result = await db.prepare("UPDATE products SET active = 0, updated_at = datetime('now') WHERE id = ?")
      .bind(context.params.id).run();
    if ((result.meta.changes ?? 0) !== 1) return fail('Product not found.', 404);
    return json({ ok: true });
  } catch {
    return fail('Service unavailable.', 503);
  }
}
