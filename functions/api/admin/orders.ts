import { Env, fail, hasValidSession, json, requireDb } from '../_shared';

export async function onRequestGet(context: { request: Request; env: Env }): Promise<Response> {
  const db = requireDb(context.env);
  if (!db) return fail('Service unavailable.', 503);
  if (!(await hasValidSession(context.request, context.env))) return fail('Unauthorized.', 401);
  try {
    const { results: orders } = await db
      .prepare('SELECT id, customer_name, phone, address, payment_method, payment_status, paid_amount, txn_reference, gateway, gateway_tran_id, gateway_val_id, gateway_status, delivery_area, delivery_charge, admin_notes, subtotal, discount_amount, total, promo_code, status, created_at, updated_at FROM orders ORDER BY created_at DESC LIMIT 200')
      .all<Record<string, unknown>>();
    const { results: items } = await db
      .prepare('SELECT order_id, product_id, product_name, size, color, quantity, unit_price, line_total FROM order_items ORDER BY id ASC')
      .all<Record<string, unknown>>();
    const itemsByOrder = new Map<string, Record<string, unknown>[]>();
    for (const item of items) {
      const key = String(item.order_id);
      const list = itemsByOrder.get(key) || [];
      list.push(item);
      itemsByOrder.set(key, list);
    }
    return json({ orders: orders.map(order => ({ ...order, items: itemsByOrder.get(String(order.id)) || [] })) });
  } catch {
    return fail('Service unavailable.', 503);
  }
}
