import { Env, fail, hasValidSession, json, requireDb } from '../_shared';

export async function onRequestGet(context: { request: Request; env: Env }): Promise<Response> {
  const db = requireDb(context.env);
  if (!db) return fail('Service unavailable.', 503);
  if (!(await hasValidSession(context.request, context.env))) return fail('Unauthorized.', 401);
  try {
    const totals = await db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN total ELSE 0 END), 0) AS total_sales,
        COALESCE(SUM(CASE WHEN status != 'Cancelled' AND date(created_at) = date('now') THEN total ELSE 0 END), 0) AS today_sales,
        COALESCE(SUM(CASE WHEN status != 'Cancelled' AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now') THEN total ELSE 0 END), 0) AS month_sales,
        COUNT(*) AS total_orders,
        COALESCE(SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END), 0) AS pending_orders,
        COALESCE(SUM(CASE WHEN status = 'Confirmed' THEN 1 ELSE 0 END), 0) AS confirmed_orders,
        COALESCE(SUM(CASE WHEN status = 'Delivered' THEN 1 ELSE 0 END), 0) AS delivered_orders,
        COALESCE(SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_orders,
        COALESCE(SUM(paid_amount), 0) AS collected,
        COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN MAX(total - paid_amount, 0) ELSE 0 END), 0) AS pending_amount
      FROM orders
    `).first<Record<string, number>>();

    const { results: byPaymentMethod } = await db.prepare(`
      SELECT payment_method,
        COUNT(*) AS orders,
        COALESCE(SUM(paid_amount), 0) AS collected,
        COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN MAX(total - paid_amount, 0) ELSE 0 END), 0) AS pending_amount,
        COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN total ELSE 0 END), 0) AS total
      FROM orders GROUP BY payment_method ORDER BY payment_method ASC
    `).all<Record<string, unknown>>();

    const productStats = await db.prepare(`
      SELECT COUNT(*) AS total_products,
        COALESCE(SUM(CASE WHEN active = 1 AND stock <= 5 THEN 1 ELSE 0 END), 0) AS low_stock_count
      FROM products
    `).first<Record<string, number>>();

    const { results: lowStock } = await db.prepare(
      'SELECT id, name, stock, image FROM products WHERE active = 1 AND stock <= 5 ORDER BY stock ASC, name ASC LIMIT 20',
    ).all<Record<string, unknown>>();

    const { results: dailyRows } = await db.prepare(`
      SELECT date(created_at) AS day,
        COALESCE(SUM(total), 0) AS sales,
        COUNT(*) AS orders
      FROM orders
      WHERE status != 'Cancelled' AND date(created_at) >= date('now', '-13 days')
      GROUP BY date(created_at)
    `).all<{ day: string; sales: number; orders: number }>();
    const byDay = new Map(dailyRows.map(row => [row.day, row]));
    const dailySales: Array<{ date: string; sales: number; orders: number }> = [];
    for (let offset = 13; offset >= 0; offset--) {
      const date = new Date(Date.now() - offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const row = byDay.get(date);
      dailySales.push({ date, sales: row?.sales ?? 0, orders: row?.orders ?? 0 });
    }

    const { results: recentOrders } = await db.prepare(
      'SELECT id, customer_name, phone, payment_method, payment_status, total, paid_amount, status, created_at FROM orders ORDER BY created_at DESC LIMIT 10',
    ).all<Record<string, unknown>>();

    const { results: topProducts } = await db.prepare(`
      SELECT oi.product_name AS name, SUM(oi.quantity) AS quantity, SUM(oi.line_total) AS revenue
      FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.status != 'Cancelled'
      GROUP BY oi.product_id, oi.product_name
      ORDER BY quantity DESC LIMIT 5
    `).all<Record<string, unknown>>();

    return json({
      totals: totals ?? {},
      byPaymentMethod,
      productStats: productStats ?? {},
      lowStock,
      recentOrders,
      topProducts,
      dailySales,
    });
  } catch {
    return fail('Service unavailable.', 503);
  }
}
