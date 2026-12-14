// Shared helpers for Jeri's Choice Pages Functions.
// Secrets come only from Cloudflare environment secrets (ADMIN_PASSWORD,
// SESSION_SECRET). Never commit secret values to this repository.

export interface Env {
  DB?: D1Database;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  SSLCOMMERZ_STORE_ID?: string;
  SSLCOMMERZ_STORE_PASSWD?: string;
  SSLCOMMERZ_SANDBOX?: string;
  APP_URL?: string;
  PAYMENT_GATEWAY_ENABLED?: string;
}

// Minimal D1 typings so this compiles without @cloudflare/workers-types.
export interface D1Result {
  success: boolean;
  meta: { changes?: number; last_row_id?: number };
  results?: unknown[];
}
export interface D1Prepared {
  bind(...values: unknown[]): D1Prepared;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<D1Result>;
}
export interface D1Database {
  prepare(query: string): D1Prepared;
  batch(statements: D1Prepared[]): Promise<D1Result[]>;
}

export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' https://images.unsplash.com data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self' data:; base-uri 'self'; form-action 'self' https://sandbox.sslcommerz.com https://securepay.sslcommerz.com; frame-ancestors 'none'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'X-Frame-Options': 'DENY',
  'Cache-Control': 'no-store',
};

export function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS, ...extraHeaders },
  });
}

export function fail(message: string, status: number): Response {
  return json({ error: message }, status);
}

export function requireDb(env: Env): D1Database | null {
  return env.DB ?? null;
}

const MAX_BODY_BYTES = 16384;

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) return null;
  const length = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) return null;
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return null;
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function normalizeBdPhone(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const digits = input.replace(/[\s()-]/g, '');
  const match = digits.match(/^(?:\+880|880|0)(1[3-9]\d{8})$/);
  return match ? `0${match[1]}` : null;
}

export function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

async function sha256(text: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return new Uint8Array(digest);
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function passwordMatches(submitted: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([sha256(submitted), sha256(expected)]);
  return constantTimeEqual(a, b);
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(text: string): Uint8Array | null {
  try {
    const padded = text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

async function hmac(secret: string, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return new Uint8Array(signature);
}

const SESSION_COOKIE = 'jc_admin';
const SESSION_TTL_SECONDS = 8 * 60 * 60;

export async function createSessionCookie(secret: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const nonce = base64UrlEncode(crypto.getRandomValues(new Uint8Array(16)));
  const payload = base64UrlEncode(new TextEncoder().encode(JSON.stringify({ iat: now, exp: now + SESSION_TTL_SECONDS, nonce })));
  const signature = base64UrlEncode(await hmac(secret, payload));
  return `${SESSION_COOKIE}=${payload}.${signature}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}

export async function hasValidSession(request: Request, env: Env): Promise<boolean> {
  if (!env.SESSION_SECRET) return false;
  const cookieHeader = request.headers.get('cookie') || '';
  const match = cookieHeader.split(';').map(part => part.trim()).find(part => part.startsWith(`${SESSION_COOKIE}=`));
  if (!match) return false;
  const value = match.slice(SESSION_COOKIE.length + 1);
  const [payload, signature] = value.split('.');
  if (!payload || !signature) return false;
  const expected = await hmac(env.SESSION_SECRET, payload);
  const provided = base64UrlDecode(signature);
  if (!provided || !constantTimeEqual(expected, provided)) return false;
  const payloadBytes = base64UrlDecode(payload);
  if (!payloadBytes) return false;
  try {
    const data = JSON.parse(new TextDecoder().decode(payloadBytes)) as { exp?: number };
    return typeof data.exp === 'number' && data.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function clientIp(request: Request): string {
  return request.headers.get('cf-connecting-ip')
    || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim()
    || 'unknown';
}

export interface ProductRow {
  id: string;
  name: string;
  category: string;
  price: number;
  discount: number;
  description: string;
  image: string;
  stock: number;
  sizes: string;
  colors: string;
  active: number;
}

export function productToApi(row: ProductRow) {
  const parseList = (value: string): string[] => {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  };
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    price: row.price,
    discount: row.discount,
    description: row.description,
    image: row.image,
    stock: row.stock,
    sizes: parseList(row.sizes),
    colors: parseList(row.colors),
    active: row.active === 1,
  };
}

export function validateProductInput(body: Record<string, unknown>) {
  const name = cleanText(body.name, 120);
  const category = cleanText(body.category, 60);
  const description = cleanText(body.description, 1000);
  const image = cleanText(body.image, 500);
  const price = typeof body.price === 'number' ? Math.round(body.price) : NaN;
  const discount = typeof body.discount === 'number' ? Math.round(body.discount) : 0;
  const stock = typeof body.stock === 'number' ? Math.floor(body.stock) : NaN;
  const list = (value: unknown): string[] => Array.isArray(value)
    ? value.filter((x): x is string => typeof x === 'string').map(x => x.trim().slice(0, 30)).filter(Boolean).slice(0, 20)
    : [];
  const sizes = list(body.sizes);
  const colors = list(body.colors);
  const active = body.active === false ? 0 : 1;
  if (name.length < 2 || category.length < 2) return null;
  if (!Number.isFinite(price) || price < 0 || price > 10000000) return null;
  if (!Number.isFinite(discount) || discount < 0 || discount > 90) return null;
  if (!Number.isFinite(stock) || stock < 0 || stock > 1000000) return null;
  if (image && !image.startsWith('/images/')
    && !/^\/api\/images\/[A-Za-z0-9-]{8,64}$/.test(image)
    && !image.startsWith('https://images.unsplash.com/')) return null;
  if (sizes.length === 0 || colors.length === 0) return null;
  return { name, category, description, image, price, discount, stock, sizes, colors, active };
}


export const SETTING_KEYS = [
  'whatsapp_number',
  'bkash_number',
  'nagad_number',
  'delivery_charge_inside_dhaka',
  'delivery_charge_outside_dhaka',
  'shop_address',
] as const;

export const DEFAULT_SETTINGS: Record<string, string> = {
  whatsapp_number: '01748460707',
  bkash_number: '01748460707',
  nagad_number: '01748460707',
  delivery_charge_inside_dhaka: '0',
  delivery_charge_outside_dhaka: '0',
  shop_address: 'Savar, Dhaka, Bangladesh',
};

export async function getSettings(db: D1Database): Promise<Record<string, string>> {
  const settings = { ...DEFAULT_SETTINGS };
  try {
    const { results } = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
    for (const row of results) {
      if ((SETTING_KEYS as readonly string[]).includes(row.key)) settings[row.key] = row.value;
    }
  } catch { /* defaults */ }
  return settings;
}

export function gatewayEnabled(env: Env): boolean {
  return env.PAYMENT_GATEWAY_ENABLED === 'true'
    && Boolean(env.SSLCOMMERZ_STORE_ID)
    && Boolean(env.SSLCOMMERZ_STORE_PASSWD)
    && Boolean(env.APP_URL);
}

export function sslcommerzBase(env: Env): string {
  return env.SSLCOMMERZ_SANDBOX === 'false'
    ? 'https://securepay.sslcommerz.com'
    : 'https://sandbox.sslcommerz.com';
}
