import { Env, cleanText, fail, hasValidSession, json, readJson, requireDb } from '../../_shared';

const STATUSES = ['Pending', 'Confirmed', 'Delivered', 'Cancelled'];
const PAYMENT_STATUSES = ['Unpaid', 'Paid', 'Partial', 'Refunded'];

export async function onRequestPatch(
  context: { request: Request; env: Env; params: { id: string } },
): Promise<Response> {
  const db = requireDb(context.env);
  if (!db) return fail('Service unavailable.', 503);
  if (!(await hasValidSession(context.request, context.env))) return fail('Unauthorized.', 401);

  const body = await readJson(context.request);
  if (!body) return fail('Invalid request.', 400);

  const orderId = context.params.id;
  try {
    const order = await db.prepare(
      'SELECT id, status, subtotal, discount_amount, delivery_charge, total, paid_amount, payment_status FROM orders WHERE id = ?',
    ).bind(orderId).first<{
      id: string; status: string; subtotal: number; discount_amount: number;
      delivery_charge: number; total: number; paid_amount: number; payment_status: string;
    }>();
    if (!order) return fail('Order not found.', 404);

    const status = typeof body.status === 'string' ? body.status : order.status;
    if (!STATUSES.includes(status)) return fail('Invalid status.', 400);

    const paymentStatus = typeof body.payment_status === 'string' ? body.payment_status : order.payment_status;
    if (!PAYMENT_STATUSES.includes(paymentStatus)) return fail('Invalid payment status.', 400);

    let deliveryCharge = order.delivery_charge;
    if (body.delivery_charge !== undefined) {
      const value = typeof body.delivery_charge === 'number' ? body.delivery_charge : Number(body.delivery_charge);
      if (!Number.isFinite(value) || value < 0 || value > 100000) return fail('Invalid delivery charge.', 400);
      deliveryCharge = Math.round(value);
    }
    const total = order.subtotal - order.discount_amount + deliveryCharge;

    let paidAmount = order.paid_amount;
    if (body.paid_amount !== undefined) {
      const value = typeof body.paid_amount === 'number' ? body.paid_amount : Number(body.paid_amount);
      if (!Number.isFinite(value) || value < 0 || value > 10000000) return fail('Invalid paid amount.', 400);
      paidAmount = Math.round(value);
    }
    // Convenience: marking Paid without an amount means paid in full.
    if (paymentStatus === 'Paid' && body.paid_amount === undefined) paidAmount = total;
    if (paymentStatus === 'Unpaid' && body.paid_amount === undefined) paidAmount = 0;

    const txnReference = body.txn_reference !== undefined ? cleanText(body.txn_reference, 100) : null;
    const adminNotes = body.admin_notes !== undefined ? cleanText(body.admin_notes, 1000) : null;

    const { results: items } = await db
      .prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?')
      .bind(orderId).all<{ product_id: string; quantity: number }>();
    const qtyByProduct = new Map<string, number>();
    for (const item of items) qtyByProduct.set(item.product_id, (qtyByProduct.get(item.product_id) || 0) + item.quantity);

    const applyFields = async (newStatus: string) => {
      await db.prepare(
        `UPDATE orders SET status = ?, payment_status = ?, paid_amount = ?, delivery_charge = ?, total = ?,
           txn_reference = COALESCE(?, txn_reference), admin_notes = COALESCE(?, admin_notes),
           updated_at = datetime('now') WHERE id = ?`,
      ).bind(newStatus, paymentStatus, paidAmount, deliveryCharge, total, txnReference, adminNotes, orderId).run();
    };

    if (status === 'Cancelled' && order.status !== 'Cancelled') {
      const updated = await db
        .prepare("UPDATE orders SET status = 'Cancelled', updated_at = datetime('now') WHERE id = ? AND status != 'Cancelled'")
        .bind(orderId).run();
      if ((updated.meta.changes ?? 0) === 1 && qtyByProduct.size > 0) {
        await db.batch([...qtyByProduct.entries()].map(([productId, qty]) =>
          db.prepare('UPDATE products SET stock = stock + ?, updated_at = datetime(\'now\') WHERE id = ?').bind(qty, productId)));
      }
      await applyFields('Cancelled');
      return json({ ok: true, status, payment_status: paymentStatus, paid_amount: paidAmount, total });
    }

    if (order.status === 'Cancelled' && status !== 'Cancelled') {
      const updates = [...qtyByProduct.entries()].map(([productId, qty]) =>
        db.prepare('UPDATE products SET stock = stock - ?, updated_at = datetime(\'now\') WHERE id = ? AND stock >= ?')
          .bind(qty, productId, qty));
      const results = updates.length > 0 ? await db.batch(updates) : [];
      const reserved: Array<[string, number]> = [];
      let failed = false;
      [...qtyByProduct.entries()].forEach(([productId, qty], index) => {
        if ((results[index]?.meta?.changes ?? 0) === 1) reserved.push([productId, qty]);
        else failed = true;
      });
      if (failed) {
        if (reserved.length > 0) {
          await db.batch(reserved.map(([productId, qty]) =>
            db.prepare('UPDATE products SET stock = stock + ?, updated_at = datetime(\'now\') WHERE id = ?').bind(qty, productId)));
        }
        return fail('Not enough stock to reactivate this order.', 409);
      }
    }

    await applyFields(status);
    return json({ ok: true, status, payment_status: paymentStatus, paid_amount: paidAmount, total });
  } catch {
    return fail('Service unavailable.', 503);
  }
}
