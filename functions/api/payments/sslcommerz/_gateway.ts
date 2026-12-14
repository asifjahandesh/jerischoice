import { Env, fail, gatewayEnabled, json, requireDb, sslcommerzBase } from '../../_shared';

// SSLCommerz hosted checkout helpers. Store credentials live only in
// Cloudflare secrets. Card/wallet details never touch this site.

export interface GatewayOrder {
  id: string;
  customer_name: string;
  phone: string;
  address: string;
  payment_method: string;
  payment_status: string;
  total: number;
  status: string;
  gateway_tran_id: string;
}

export const GATEWAY_METHODS: Record<string, string> = {
  bkash_gateway: 'bkash',
  nagad_gateway: 'nagad',
  card_gateway: 'visa,mastercard,amex,internetbanking',
};

export async function parseCallback(request: Request): Promise<Record<string, string>> {
  const fields: Record<string, string> = {};
  const contentType = request.headers.get('content-type') || '';
  try {
    if (contentType.includes('application/x-www-form-urlencoded') || contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      form.forEach((value, key) => { if (typeof value === 'string') fields[key] = value.slice(0, 500); });
    } else if (contentType.includes('application/json')) {
      const data = await request.json() as Record<string, unknown>;
      for (const [key, value] of Object.entries(data)) {
        if (typeof value === 'string' || typeof value === 'number') fields[key] = String(value).slice(0, 500);
      }
    }
  } catch { /* empty fields handled by caller */ }
  return fields;
}

async function md5Hex(text: string): Promise<string | null> {
  try {
    // Cloudflare Workers WebCrypto supports MD5 digest.
    const digest = await crypto.subtle.digest('MD5' as AlgorithmIdentifier, new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

// Verify SSLCommerz verify_sign when present. Returns true/false, or null
// when verification is not possible (validation API remains authoritative).
export async function verifySignature(fields: Record<string, string>, storePasswd: string): Promise<boolean | null> {
  const verifySign = fields.verify_sign;
  const verifyKey = fields.verify_key;
  if (!verifySign || !verifyKey) return null;
  const keys = verifyKey.split(',').map(key => key.trim()).filter(Boolean).sort();
  const passwdHash = await md5Hex(storePasswd);
  if (!passwdHash) return null;
  const parts = keys.map(key => `${key}=${fields[key] ?? ''}`);
  parts.push(`store_passwd=${passwdHash}`);
  const expected = await md5Hex(parts.join('&'));
  if (!expected) return null;
  return expected.toLowerCase() === verifySign.toLowerCase();
}

export async function validateWithGateway(
  env: Env,
  valId: string,
): Promise<Record<string, unknown> | null> {
  if (!valId || !env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWD) return null;
  const url = new URL(`${sslcommerzBase(env)}/validator/api/validationserverAPI.php`);
  url.searchParams.set('val_id', valId);
  url.searchParams.set('store_id', env.SSLCOMMERZ_STORE_ID);
  url.searchParams.set('store_passwd', env.SSLCOMMERZ_STORE_PASSWD);
  url.searchParams.set('format', 'json');
  try {
    const res = await fetch(url.toString(), { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = await res.json() as Record<string, unknown>;
    return data;
  } catch {
    return null;
  }
}

// Shared callback handler. Browser callback/IPN alone is never proof of
// payment: the Order Validation API must confirm amount, currency and
// transaction id against the D1 order before it is marked Paid.
export async function handleCallback(
  context: { request: Request; env: Env },
  kind: 'success' | 'fail' | 'cancel' | 'ipn',
): Promise<Response> {
  const db = requireDb(context.env);
  const appUrl = (context.env.APP_URL || '').replace(/\/$/, '');
  const redirect = (result: string, orderId = '') => new Response(null, {
    status: 303,
    headers: { Location: `${appUrl || ''}/?payment=${result}${orderId ? `&order=${encodeURIComponent(orderId)}` : ''}` },
  });

  if (!db || !gatewayEnabled(context.env)) {
    return kind === 'ipn' ? fail('Service unavailable.', 503) : redirect('unavailable');
  }

  const fields = await parseCallback(context.request);
  const tranId = fields.tran_id || '';
  const valId = fields.val_id || '';
  if (!tranId) return kind === 'ipn' ? fail('Invalid callback.', 400) : redirect('failed');

  try {
    const order = await db.prepare(
      'SELECT id, customer_name, phone, address, payment_method, payment_status, total, status, gateway_tran_id FROM orders WHERE gateway_tran_id = ?',
    ).bind(tranId).first<GatewayOrder>();
    if (!order) return kind === 'ipn' ? fail('Unknown transaction.', 404) : redirect('failed');

    if (kind === 'fail' || kind === 'cancel') {
      await db.prepare("UPDATE orders SET gateway_status = ?, updated_at = datetime('now') WHERE id = ? AND payment_status != 'Paid'")
        .bind(kind === 'fail' ? 'FAILED' : 'CANCELLED', order.id).run();
      return redirect(kind === 'fail' ? 'failed' : 'cancelled', order.id);
    }

    // success / ipn: verify signature if present, then validate server-side.
    const signatureOk = await verifySignature(fields, context.env.SSLCOMMERZ_STORE_PASSWD!);
    if (signatureOk === false) {
      await db.prepare("UPDATE orders SET gateway_status = 'SIGNATURE_MISMATCH', updated_at = datetime('now') WHERE id = ?")
        .bind(order.id).run();
      return kind === 'ipn' ? fail('Verification failed.', 400) : redirect('failed', order.id);
    }

    if (order.payment_status === 'Paid') {
      return kind === 'ipn' ? json({ ok: true }) : redirect('success', order.id);
    }

    const validation = await validateWithGateway(context.env, valId);
    const status = validation && typeof validation.status === 'string' ? validation.status : '';
    const amount = validation ? Number(validation.amount) : NaN;
    const currency = validation && typeof validation.currency === 'string' ? validation.currency : '';
    const validatedTranId = validation && typeof validation.tran_id === 'string' ? validation.tran_id : '';

    const isValid = (status === 'VALID' || status === 'VALIDATED')
      && validatedTranId === order.gateway_tran_id
      && currency === 'BDT'
      && Number.isFinite(amount)
      && Math.round(amount) === order.total;

    if (!isValid) {
      await db.prepare("UPDATE orders SET gateway_status = ?, gateway_val_id = ?, updated_at = datetime('now') WHERE id = ? AND payment_status != 'Paid'")
        .bind(status || 'VALIDATION_FAILED', valId, order.id).run();
      return kind === 'ipn' ? fail('Validation failed.', 400) : redirect('failed', order.id);
    }

    await db.prepare(
      `UPDATE orders SET payment_status = 'Paid', paid_amount = total, gateway = 'sslcommerz',
         gateway_val_id = ?, gateway_status = ?, txn_reference = ?,
         status = CASE WHEN status = 'Pending' THEN 'Confirmed' ELSE status END,
         updated_at = datetime('now')
       WHERE id = ?`,
    ).bind(valId, status, tranId, order.id).run();

    return kind === 'ipn' ? json({ ok: true }) : redirect('success', order.id);
  } catch {
    return kind === 'ipn' ? fail('Service unavailable.', 503) : redirect('failed');
  }
}
