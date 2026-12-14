import { Env, ProductRow, fail, json, productToApi, requireDb } from './_shared';

export async function onRequestGet(context: { env: Env }): Promise<Response> {
  const db = requireDb(context.env);
  if (!db) return fail('Service unavailable.', 503);
  try {
    const { results } = await db
      .prepare('SELECT id, name, category, price, discount, description, image, stock, sizes, colors, active FROM products WHERE active = 1 ORDER BY rowid ASC')
      .all<ProductRow>();
    return json({ products: results.map(productToApi) });
  } catch {
    return fail('Service unavailable.', 503);
  }
}
