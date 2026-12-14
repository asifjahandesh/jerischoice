-- Jeri's Choice Cloudflare D1 schema.
-- Apply with: wrangler d1 migrations apply jerischoice-db --remote

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 0),
  discount INTEGER NOT NULL DEFAULT 0 CHECK (discount BETWEEN 0 AND 100),
  description TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  sizes TEXT NOT NULL DEFAULT '[]',
  colors TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cod', 'bkash_manual', 'nagad_manual', 'bkash_gateway', 'nagad_gateway', 'card_gateway')),
  payment_status TEXT NOT NULL DEFAULT 'Unpaid'
    CHECK (payment_status IN ('Unpaid', 'Paid', 'Partial', 'Refunded')),
  paid_amount INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  txn_reference TEXT NOT NULL DEFAULT '',
  gateway TEXT NOT NULL DEFAULT '',
  gateway_tran_id TEXT NOT NULL DEFAULT '',
  gateway_val_id TEXT NOT NULL DEFAULT '',
  gateway_session TEXT NOT NULL DEFAULT '',
  gateway_status TEXT NOT NULL DEFAULT '',
  delivery_area TEXT NOT NULL DEFAULT 'inside_dhaka'
    CHECK (delivery_area IN ('inside_dhaka', 'outside_dhaka')),
  delivery_charge INTEGER NOT NULL DEFAULT 0 CHECK (delivery_charge >= 0),
  admin_notes TEXT NOT NULL DEFAULT '',
  subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
  discount_amount INTEGER NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  total INTEGER NOT NULL CHECK (total >= 0),
  promo_code TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Confirmed', 'Delivered', 'Cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  size TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  line_total INTEGER NOT NULL CHECK (line_total >= 0)
);

CREATE TABLE IF NOT EXISTS admin_login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL,
  success INTEGER NOT NULL CHECK (success IN (0, 1)),
  attempted_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('whatsapp_number', '01748460707'),
  ('bkash_number', '01748460707'),
  ('nagad_number', '01748460707'),
  ('delivery_charge_inside_dhaka', '0'),
  ('delivery_charge_outside_dhaka', '0'),
  ('shop_address', 'Savar, Dhaka, Bangladesh');

CREATE INDEX IF NOT EXISTS idx_products_active ON products(active);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_admin_attempts_ip_time ON admin_login_attempts(ip, attempted_at DESC);

-- Seed catalog (same products previously bundled in src/data.ts).
INSERT OR IGNORE INTO products (id, name, category, price, discount, description, image, stock, sizes, colors) VALUES
  ('p1', 'Premium Oxford Cotton Shirt', 'Shirts', 1850, 15, 'Crisp, high-quality Oxford cotton shirt suitable for office wear and smart-casual outings. Crafted in Bangladesh with finest export-grade fabrics.', '/images/cotton-shirt.jpg', 25, '["M","L","XL","XXL"]', '["Navy Blue","White","Black"]'),
  ('p2', 'Classic Black Panjabi with Embroidery', 'Panjabi & Ethnic', 2450, 10, 'Elegant modern fit panjabi crafted from premium soft blended cotton. Features subtle thread-work embroidery perfect for festive and casual traditional occasions.', '/images/panjabi.jpg', 40, '["40","42","44"]', '["Black"]'),
  ('p3', 'Slim Fit Denim Jeans', 'Pants & Trousers', 2100, 0, 'Stretchable slim fit denim jeans in medium blue wash. Highly durable, comfortable waist line, perfect for daily wear.', 'https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&q=80&w=600', 30, '["30","32","34","36"]', '["Blue Wash","Dark Indigo"]'),
  ('p4', 'Cotton Casual Summer T-Shirt', 'T-Shirts', 650, 20, '100% pure combed cotton round neck T-shirt. Soft, breathable, and pre-shrunk for maximum comfort during hot and humid days.', 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&q=80&w=600', 60, '["S","M","L","XL"]', '["Olive Green","Maroon","Charcoal"]'),
  ('p5', 'Formal Pleated Trousers', 'Pants & Trousers', 1950, 5, 'Tailored fit pleated trousers made from premium twill fabric. Excellent drape, suitable for corporate workwear or formal evenings.', 'https://images.unsplash.com/photo-1594938298603-c8148c4dae35?auto=format&fit=crop&q=80&w=600', 15, '["30","32","34","36"]', '["Charcoal Grey","Navy","Tan"]'),
  ('p6', 'Kids Graphic Printed T-Shirt', 'Kids Wear', 450, 0, 'Playful cartoon and pattern graphic printed tees for kids. Premium soft knit cotton perfect for delicate skin.', 'https://images.unsplash.com/photo-1519457431-44ccd64a579b?auto=format&fit=crop&q=80&w=600', 20, '["2-4Y","4-6Y","6-8Y"]', '["Yellow","Red","Sky Blue"]');
