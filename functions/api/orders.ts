import { Env, ProductRow, cleanText, fail, gatewayEnabled, getSettings, json, normalizeBdPhone, productToApi, readJson, requireDb } from './_shared';

interface RequestedItem {
  productId: string;
  quantity: number;
  size: string;
  color: string;
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const db = requireDb(context.env);
  if (!db) return fail('Service unavailable.', 503);

  const body = await readJson(context.request);
  if (!body) return fail('Invalid request.', 400);

  const name = cleanText(body.name, 80);
  const address = cleanText(body.address, 300);
  const phone = normalizeBdPhone(body.phone);
  const paymentMethod = body.paymentMethod;
  const promoCode = typeof body.promoCode === 'string' ? body.promoCode.trim().toUpperCase() : '';

  if (name.length < 3 || address.length < 10 || !phone) return fail('Please check your name, phone number and address.', 400);
  const PAYMENT_METHODS = ['cod', 'bkash_manual', 'nagad_manual', 'bkash_gateway', 'nagad_gateway', 'card_gateway'];
  if (typeof paymentMethod !== 'string' || !PAYMENT_METHODS.includes(paymentMethod)) return fail('Invalid payment method.', 400);
  const isGateway = paymentMethod.endsWith('_gateway');
  if (isGateway && !gatewayEnabled(context.env)) return fail('Online payment is unavailable right now. Please choose Cash on Delivery or manual payment.', 503);
  const deliveryArea = body.deliveryArea === 'outside_dhaka' ? 'outside_dhaka' : 'inside_dhaka';
  if (promoCode !== '' && promoCode !== 'JERIS10') return fail('Invalid promo code.', 400);
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 30) return fail('Invalid order items.', 400);

  const requested: RequestedItem[] = [];
  for (const raw of body.items) {
    if (!raw || typeof raw !== 'object') return fail('Invalid order items.', 400);
    const item = raw as Record<string, unknown>;
    const productId = cleanText(item.productId, 80);
    const quantity = typeof item.quantity === 'number' ? Math.floor(item.quantity) : NaN;
    const size = cleanText(item.size, 30);
    const color = cleanText(item.color, 30);
    if (!productId || !Number.isFinite(quantity) || quantity < 1 || quantity > 100) return fail('Invalid order items.', 400);
    const existing = requested.find(i => i.productId === productId && i.size === size && i.color === color);
    if (existing) existing.quantity += quantity;
    else requested.push({ productId, quantity, size, color });
  }

  try {
    // Prices, discounts and stock always come from the database, never the client.
    const ids = [...new Set(requested.map(i => i.productId))];
    const placeholders = ids.map(() => '?').join(',');
    const { results } = await db
      .prepare(`SELECT id, name, category, price, discount, description, image, stock, sizes, colors, active FROM products WHERE active = 1 AND id IN (${placeholders})`)
      .bind(...ids)
      .all<ProductRow>();
    const byId = new Map(results.map(row => [row.id, productToApi(row)]));
    if (byId.size !== ids.length) return fail('An item in your cart is no longer available.', 409);

    const qtyByProduct = new Map<string, number>();
    for (const item of requested) {
      const product = byId.get(item.productId)!;
      if (item.size && product.sizes.length > 0 && !product.sizes.includes(item.size)) return fail('Invalid size selected.', 400);
      if (item.color && product.colors.length > 0 && !product.colors.includes(item.color)) return fail('Invalid color selected.', 400);
      if (!item.size) item.size = product.sizes[0] || 'Standard';
      if (!item.color) item.color = product.colors[0] || 'Default';
      qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
    }
    for (const [productId, qty] of qtyByProduct) {
      if (qty > byId.get(productId)!.stock) return fail('Not enough stock for an item in your cart.', 409);
    }

    const lines = requested.map(item => {
      const product = byId.get(item.productId)!;
      const unitPrice = Math.round(product.price - (product.price * product.discount / 100));
      return { ...item, productName: product.name, unitPrice, lineTotal: unitPrice * item.quantity };
    });
    const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
    const discountAmount = promoCode === 'JERIS10' ? Math.round(subtotal * 0.10) : 0;
    const settings = await getSettings(db);
    const deliveryChargeRaw = Number(deliveryArea === 'inside_dhaka'
      ? settings.delivery_charge_inside_dhaka
      : settings.delivery_charge_outside_dhaka);
    const deliveryCharge = Number.isFinite(deliveryChargeRaw) && deliveryChargeRaw > 0 ? Math.round(deliveryChargeRaw) : 0;
    const total = subtotal - discountAmount + deliveryCharge;

    // Reserve stock with conditional updates so concurrent orders cannot oversell.
    const stockUpdates = [...qtyByProduct.entries()].map(([productId, qty]) =>
      db.prepare('UPDATE products SET stock = stock - ?, updated_at = datetime(\'now\') WHERE id = ? AND active = 1 AND stock >= ?')
        .bind(qty, productId, qty));
    const stockResults = await db.batch(stockUpdates);
    const reserved: Array<[string, number]> = [];
    let reservationFailed = false;
    [...qtyByProduct.entries()].forEach(([productId, qty], index) => {
      if ((stockResults[index]?.meta?.changes ?? 0) === 1) reserved.push([productId, qty]);
      else reservationFailed = true;
    });
    const restock = async () => {
      if (reserved.length === 0) return;
      await db.batch(reserved.map(([productId, qty]) =>
        db.prepare('UPDATE products SET stock = stock + ?, updated_at = datetime(\'now\') WHERE id = ?').bind(qty, productId)));
    };
    if (reservationFailed) {
      await restock();
      return fail('Not enough stock for an item in your cart.', 409);
    }

    const random = [...crypto.getRandomValues(new Uint8Array(4))]
      .map(byte => byte.toString(36).padStart(2, '0')).join('').slice(0, 6).toUpperCase();
    const orderId = `JC-${Date.now().toString(36).toUpperCase()}-${random}`;

    try {
      await db.batch([
        db.prepare(
          'INSERT INTO orders (id, customer_name, phone, address, payment_method, delivery_area, delivery_charge, subtotal, discount_amount, total, promo_code, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).bind(orderId, name, phone, address, paymentMethod, deliveryArea, deliveryCharge, subtotal, discountAmount, total, promoCode, 'Pending'),
        ...lines.map(line => db.prepare(
          'INSERT INTO order_items (order_id, product_id, product_name, size, color, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        ).bind(orderId, line.productId, line.productName, line.size, line.color, line.quantity, line.unitPrice, line.lineTotal)),
      ]);
    } catch {
      await restock();
      return fail('Could not place the order. Please try again.', 503);
    }

    return json({ orderId, subtotal, discountAmount, deliveryCharge, total, status: 'Pending', paymentMethod }, 201);
  } catch {
    return fail('Service unavailable.', 503);
  }
}
