import { cleanText, Env, fail, gatewayEnabled, json, readJson, requireDb, sslcommerzBase } from '../../_shared';
import { GATEWAY_METHODS, GatewayOrder } from './_gateway';

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const db = requireDb(context.env);
  if (!db) return fail('Service unavailable.', 503);
  if (!gatewayEnabled(context.env)) {
    return fail('Online payment is unavailable right now. Please choose Cash on Delivery or manual payment.', 503);
  }
  const body = await readJson(context.request);
  const orderId = body ? cleanText(body.orderId, 80) : '';
  if (!orderId) return fail('Invalid order.', 400);

  try {
    const order = await db.prepare(
      'SELECT id, customer_name, phone, address, payment_method, payment_status, total, status, gateway_tran_id FROM orders WHERE id = ?',
    ).bind(orderId).first<GatewayOrder>();
    if (!order) return fail('Order not found.', 404);
    if (!(order.payment_method in GATEWAY_METHODS)) return fail('This order does not use online payment.', 400);
    if (order.payment_status === 'Paid') return fail('This order is already paid.', 409);
    if (order.status === 'Cancelled') return fail('This order was cancelled.', 409);
    if (order.total < 1) return fail('Invalid order amount.', 400);

    const { results: items } = await db
      .prepare('SELECT product_name, quantity FROM order_items WHERE order_id = ? ORDER BY id ASC')
      .bind(orderId).all<{ product_name: string; quantity: number }>();
    const productName = items.map(item => `${item.product_name} x${item.quantity}`).join(', ').slice(0, 200) || "Jeri's Choice order";

    const tranId = `${order.id}-${Date.now().toString(36).toUpperCase()}`;
    const appUrl = context.env.APP_URL!.replace(/\/$/, '');

    const form = new URLSearchParams({
      store_id: context.env.SSLCOMMERZ_STORE_ID!,
      store_passwd: context.env.SSLCOMMERZ_STORE_PASSWD!,
      total_amount: String(order.total),
      currency: 'BDT',
      tran_id: tranId,
      success_url: `${appUrl}/api/payments/sslcommerz/success`,
      fail_url: `${appUrl}/api/payments/sslcommerz/fail`,
      cancel_url: `${appUrl}/api/payments/sslcommerz/cancel`,
      ipn_url: `${appUrl}/api/payments/sslcommerz/ipn`,
      multi_card_name: GATEWAY_METHODS[order.payment_method],
      cus_name: order.customer_name,
      cus_email: 'customer@jerischoice.pages.dev',
      cus_add1: order.address.slice(0, 100),
      cus_city: 'Dhaka',
      cus_postcode: '1000',
      cus_country: 'Bangladesh',
      cus_phone: order.phone,
      shipping_method: 'NO',
      product_name: productName,
      product_category: 'Fashion',
      product_profile: 'general',
      value_a: order.id,
    });

    const res = await fetch(`${sslcommerzBase(context.env)}/gwprocess/v4/api.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: form.toString(),
    });
    const data = await res.json().catch(() => null) as Record<string, unknown> | null;
    const gatewayUrl = data && typeof data.GatewayPageURL === 'string' ? data.GatewayPageURL : '';
    if (!res.ok || !data || data.status !== 'SUCCESS' || !gatewayUrl.startsWith('https://')) {
      await db.prepare("UPDATE orders SET gateway = 'sslcommerz', gateway_status = 'INIT_FAILED', updated_at = datetime('now') WHERE id = ?")
        .bind(order.id).run();
      return fail('Could not start online payment. Please try Cash on Delivery or manual payment.', 502);
    }

    const sessionKey = typeof data.sessionkey === 'string' ? data.sessionkey.slice(0, 200) : '';
    await db.prepare(
      "UPDATE orders SET gateway = 'sslcommerz', gateway_tran_id = ?, gateway_session = ?, gateway_status = 'INITIATED', updated_at = datetime('now') WHERE id = ?",
    ).bind(tranId, sessionKey, order.id).run();

    return json({ gatewayUrl, tranId });
  } catch {
    return fail('Service unavailable.', 503);
  }
}
