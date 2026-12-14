import React, { useState, useEffect } from 'react';
import {
  ShoppingBag,
  Search,
  Heart,
  Menu,
  X,
  Minus,
  Plus,
  Trash2,
  Sparkles,
  Phone,
  MapPin,
  Mail,
  ShieldCheck,
  Truck,
  ArrowRight,
  Sun,
  Moon,
  ExternalLink,
  AlertCircle
} from 'lucide-react';
import { initialProducts, paymentGateways, Product } from './data';

type CartItem = { product: Product; quantity: number; selectedSize: string; selectedColor: string };
type LastOrder = { id: string; totalPrice: number; paymentMethod: string; whatsappUrl: string; savedOnline: boolean };
type AdminOrderItem = { product_name: string; size: string; color: string; quantity: number; unit_price: number; line_total: number };
type AdminOrder = {
  id: string; customer_name: string; phone: string; address: string;
  payment_method: string; payment_status: string; paid_amount: number; txn_reference: string;
  gateway: string; gateway_tran_id: string; gateway_val_id: string; gateway_status: string;
  delivery_area: string; delivery_charge: number; admin_notes: string;
  subtotal: number; discount_amount: number; total: number; promo_code: string;
  status: string; created_at: string; items: AdminOrderItem[];
};
type ShopSettings = {
  whatsapp_number: string; bkash_number: string; nagad_number: string;
  delivery_charge_inside_dhaka: string; delivery_charge_outside_dhaka: string; shop_address: string;
};
type DashboardData = {
  totals: Record<string, number>;
  byPaymentMethod: Array<{ payment_method: string; orders: number; collected: number; pending_amount: number; total: number }>;
  productStats: Record<string, number>;
  lowStock: Array<{ id: string; name: string; stock: number }>;
  recentOrders: Array<{ id: string; customer_name: string; phone: string; payment_method: string; payment_status: string; total: number; paid_amount: number; status: string; created_at: string }>;
  topProducts: Array<{ name: string; quantity: number; revenue: number }>;
};
const PAYMENT_LABELS: Record<string, string> = {
  cod: 'Cash on Delivery',
  bkash_gateway: 'bKash (Gateway)',
  nagad_gateway: 'Nagad (Gateway)',
  card_gateway: 'Card / Online Banking',
  bkash_manual: 'Manual bKash (Send Money)',
  nagad_manual: 'Manual Nagad (Send Money)',
};

function finalPrice(product: Product): number {
  return Math.round(product.price - (product.price * (product.discount / 100)));
}

function safeParse(value: string | null): unknown {
  if (!value) return null;
  try { return JSON.parse(value); } catch { return null; }
}

function rehydrateCart(): CartItem[] {
  const parsed = safeParse(localStorage.getItem('jeris_cart'));
  if (!Array.isArray(parsed)) return [];
  const items: CartItem[] = [];
  for (const raw of parsed.slice(0, 50)) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as Record<string, unknown>;
    const storedProduct = entry.product as Record<string, unknown> | undefined;
    const id = typeof entry.productId === 'string' ? entry.productId : (storedProduct && typeof storedProduct.id === 'string' ? storedProduct.id : '');
    const product = initialProducts.find(p => p.id === id);
    if (!product || product.stock < 1) continue;
    const qtyRaw = typeof entry.quantity === 'number' ? Math.floor(entry.quantity) : 1;
    const quantity = Math.min(Math.max(qtyRaw, 1), product.stock);
    const selectedSize = typeof entry.selectedSize === 'string' && product.sizes.includes(entry.selectedSize) ? entry.selectedSize : (product.sizes[0] || 'Standard');
    const selectedColor = typeof entry.selectedColor === 'string' && product.colors.includes(entry.selectedColor) ? entry.selectedColor : (product.colors[0] || 'Default');
    const existing = items.find(i => i.product.id === product.id && i.selectedSize === selectedSize && i.selectedColor === selectedColor);
    if (existing) existing.quantity = Math.min(existing.quantity + quantity, product.stock);
    else items.push({ product, quantity, selectedSize, selectedColor });
  }
  return items;
}

function rehydrateWishlist(): string[] {
  const parsed = safeParse(localStorage.getItem('jeris_wishlist'));
  if (!Array.isArray(parsed)) return [];
  return [...new Set(parsed.filter((id): id is string => typeof id === 'string' && initialProducts.some(p => p.id === id)))].slice(0, 100);
}

function normalizeBdPhone(input: string): string | null {
  const digits = input.replace(/[\s()-]/g, '');
  const match = digits.match(/^(?:\+880|880|0)(1[3-9]\d{8})$/);
  return match ? `0${match[1]}` : null;
}

function isValidProduct(value: unknown): value is Product {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return typeof p.id === 'string' && typeof p.name === 'string' && typeof p.category === 'string'
    && typeof p.price === 'number' && Number.isFinite(p.price) && p.price >= 0
    && typeof p.discount === 'number' && p.discount >= 0 && p.discount <= 100
    && typeof p.description === 'string' && typeof p.image === 'string'
    && typeof p.stock === 'number' && Number.isFinite(p.stock)
    && Array.isArray(p.sizes) && p.sizes.every(x => typeof x === 'string')
    && Array.isArray(p.colors) && p.colors.every(x => typeof x === 'string');
}

export default function App() {
  const [currentTab, setCurrentTab] = useState<'home' | 'shop' | 'details' | 'cart' | 'checkout' | 'contact' | 'admin'>(
    () => window.location.hash === '#admin' ? 'admin' : 'home'
  );
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [settings, setSettings] = useState<ShopSettings>({
    whatsapp_number: '01748460707', bkash_number: '01748460707', nagad_number: '01748460707',
    delivery_charge_inside_dhaka: '0', delivery_charge_outside_dhaka: '0', shop_address: 'Savar, Dhaka, Bangladesh',
  });
  const [gatewayEnabled, setGatewayEnabled] = useState(false);
  const [paymentResult, setPaymentResult] = useState('');

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('theme');
    return saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches);
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [priceRange, setPriceRange] = useState<number>(5000);
  const [cart, setCart] = useState<CartItem[]>(rehydrateCart);
  const [wishlist, setWishlist] = useState<string[]>(rehydrateWishlist);
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [selectedColor, setSelectedColor] = useState<string>('');
  const [promoCode, setPromoCode] = useState('');
  const [promoApplied, setPromoApplied] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [checkoutData, setCheckoutData] = useState({ name: '', phone: '', address: '', paymentMethod: 'cod', deliveryArea: 'inside_dhaka' });

  // Admin (server-side auth via /api/admin/*, session cookie only, nothing in localStorage)
  const [adminAuthed, setAdminAuthed] = useState<boolean | null>(null);
  const [adminPassword, setAdminPassword] = useState('');
  const [adminMessage, setAdminMessage] = useState('');
  const [adminOrders, setAdminOrders] = useState<AdminOrder[]>([]);
  const [adminBusy, setAdminBusy] = useState(false);
  const emptyProductForm = { id: '', name: '', category: 'Shirts', price: '', discount: '0', stock: '0', image: '', description: '', sizes: 'S,M,L,XL', colors: 'Black,White', active: true };
  const [productForm, setProductForm] = useState(emptyProductForm);
  const [adminTab, setAdminTab] = useState<'dashboard' | 'orders' | 'products' | 'payments' | 'settings'>('dashboard');
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [adminProducts, setAdminProducts] = useState<Array<Product & { active?: boolean }>>([]);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('All');
  const [orderPaymentFilter, setOrderPaymentFilter] = useState('All');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [orderEdit, setOrderEdit] = useState({ status: 'Pending', payment_status: 'Unpaid', paid_amount: '0', txn_reference: '', delivery_charge: '0', admin_notes: '' });
  const [adminProductSearch, setAdminProductSearch] = useState('');
  const [settingsForm, setSettingsForm] = useState<ShopSettings | null>(null);

  useEffect(() => {
    const onHash = () => { if (window.location.hash === '#admin') setCurrentTab('admin'); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/products', { headers: { Accept: 'application/json' } })
      .then(async res => { if (!res.ok) throw new Error('unavailable'); return res.json(); })
      .then(data => {
        if (cancelled || !data || !Array.isArray(data.products)) return;
        const valid = data.products.filter(isValidProduct);
        if (valid.length > 0) setProducts(valid);
      })
      .catch(() => { /* keep bundled catalog fallback */ });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    fetch('/api/settings', { headers: { Accept: 'application/json' } })
      .then(async res => { if (!res.ok) throw new Error('unavailable'); return res.json(); })
      .then(data => {
        if (data && data.settings) setSettings(prev => ({ ...prev, ...data.settings }));
        setGatewayEnabled(Boolean(data && data.gatewayEnabled));
      })
      .catch(() => { /* defaults stay */ });
    const params = new URLSearchParams(window.location.search);
    const payment = params.get('payment');
    if (payment) {
      const orderRef = params.get('order') || '';
      setPaymentResult(
        payment === 'success' ? `Payment successful${orderRef ? ` for order ${orderRef}` : ''}. Thank you! We will confirm delivery on WhatsApp.`
        : payment === 'cancelled' ? 'Payment was cancelled. Your order is saved as unpaid; you can pay by Cash on Delivery or manual bKash/Nagad.'
        : 'Online payment did not complete. Your order is saved as unpaid; you can pay by Cash on Delivery or manual bKash/Nagad.'
      );
      window.history.replaceState({}, '', window.location.pathname + window.location.hash);
    }
  }, []);

  useEffect(() => {
    const stored = cart.map(item => ({ productId: item.product.id, quantity: item.quantity, selectedSize: item.selectedSize, selectedColor: item.selectedColor }));
    localStorage.setItem('jeris_cart', JSON.stringify(stored));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem('jeris_wishlist', JSON.stringify(wishlist));
  }, [wishlist]);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [darkMode]);

  const categories = ['All', ...new Set(products.map(p => p.category))];

  const filteredProducts = products.filter(product => {
    const matchesCategory = selectedCategory === 'All' || product.category === selectedCategory;
    const matchesSearch = product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          product.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch && finalPrice(product) <= priceRange;
  });

  const cartSubtotal = cart.reduce((sum, item) => sum + finalPrice(item.product) * item.quantity, 0);
  const discountAmount = promoApplied ? Math.round(cartSubtotal * 0.10) : 0;
  const cartTotal = cartSubtotal - discountAmount;
  const deliveryCharge = Math.max(0, Math.round(Number(
    checkoutData.deliveryArea === 'inside_dhaka' ? settings.delivery_charge_inside_dhaka : settings.delivery_charge_outside_dhaka
  ) || 0));
  const checkoutTotal = cartTotal + deliveryCharge;

  const toggleWishlist = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setWishlist(prev => prev.includes(id) ? prev.filter(itemId => itemId !== id) : [...prev, id]);
  };

  const handleAddToCart = (product: Product) => {
    if (!product.stock) {
      alert("Sorry, this item is out of stock!");
      return;
    }
    const targetSize = selectedSize && product.sizes.includes(selectedSize) ? selectedSize : (product.sizes[0] || 'Standard');
    const targetColor = selectedColor && product.colors.includes(selectedColor) ? selectedColor : (product.colors[0] || 'Default');
    const inCartForProduct = cart.filter(i => i.product.id === product.id).reduce((sum, i) => sum + i.quantity, 0);
    if (inCartForProduct >= product.stock) {
      alert('Maximum available stock is already in your cart.');
      return;
    }
    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id && item.selectedSize === targetSize && item.selectedColor === targetColor);
      if (existing) {
        return prev.map(item => item === existing ? { ...item, quantity: Math.min(item.quantity + 1, product.stock) } : item);
      }
      return [...prev, { product, quantity: 1, selectedSize: targetSize, selectedColor: targetColor }];
    });
    alert('Added to cart successfully!');
  };

  const updateCartQuantity = (id: string, size: string, color: string, delta: number) => {
    setCart(prev => prev
      .map(item => {
        if (item.product.id !== id || item.selectedSize !== size || item.selectedColor !== color) return item;
        const othersQty = prev.filter(i => i !== item && i.product.id === id).reduce((sum, i) => sum + i.quantity, 0);
        const maxQty = Math.max(0, item.product.stock - othersQty);
        return { ...item, quantity: Math.min(Math.max(item.quantity + delta, 0), maxQty) };
      })
      .filter(item => item.quantity > 0));
  };

  const applyPromoCode = () => {
    if (promoCode.trim().toUpperCase() === 'JERIS10') {
      setPromoApplied(true);
      alert('10% Discount Applied Successfully!');
    } else {
      setPromoApplied(false);
      alert('Invalid promo code');
    }
  };

  const handleWhatsAppOrder = (productName: string) => {
    const text = encodeURIComponent(`Hello JERI'S CHOICE! I am interested in buying: ${productName}. Could you please share the details?`);
    window.open(`https://wa.me/880${settings.whatsapp_number.replace(/^0/, '')}?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [showOrderSuccess, setShowOrderSuccess] = useState(false);
  const [lastOrder, setLastOrder] = useState<LastOrder | null>(null);

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = checkoutData.name.trim().slice(0, 80);
    const address = checkoutData.address.trim().slice(0, 300);
    const phone = normalizeBdPhone(checkoutData.phone.trim());
    if (name.length < 3) { alert('Please enter your full name.'); return; }
    if (!phone) { alert('Please enter a valid Bangladeshi mobile number, starting with 01 and 11 digits in total.'); return; }
    if (address.length < 10) { alert('Please enter your full delivery address.'); return; }
    if (cart.length === 0) { alert('Your cart is empty.'); return; }
    if (!['cod', 'bkash_manual', 'nagad_manual', 'bkash_gateway', 'nagad_gateway', 'card_gateway'].includes(checkoutData.paymentMethod)) { alert('Please choose a payment method.'); return; }
    if (checkoutData.paymentMethod.endsWith('_gateway') && !gatewayEnabled) { alert('Online payment is unavailable right now. Please choose Cash on Delivery or manual bKash/Nagad.'); return; }

    setCheckoutBusy(true);
    let orderId = `JC-${Date.now().toString(36).toUpperCase()}`;
    let savedOnline = false;
    let serverTotal = checkoutTotal;
    let serverDelivery = deliveryCharge;
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name, phone, address,
          paymentMethod: checkoutData.paymentMethod,
          deliveryArea: checkoutData.deliveryArea,
          promoCode: promoApplied ? 'JERIS10' : '',
          items: cart.map(item => ({ productId: item.product.id, quantity: item.quantity, size: item.selectedSize, color: item.selectedColor })),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data && typeof data.orderId === 'string') {
        orderId = data.orderId;
        savedOnline = true;
        if (typeof data.total === 'number') serverTotal = data.total;
        if (typeof data.deliveryCharge === 'number') serverDelivery = data.deliveryCharge;
      } else if (res.status === 409) {
        alert('Sorry, stock changed for an item in your cart. Please review your cart and try again.');
        setCheckoutBusy(false);
        return;
      }
    } catch { /* fall through to WhatsApp-only order */ }
    setCheckoutBusy(false);

    if (checkoutData.paymentMethod.endsWith('_gateway') && savedOnline) {
      try {
        const initRes = await fetch('/api/payments/sslcommerz/initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId }),
        });
        const initData = await initRes.json().catch(() => null);
        if (initRes.ok && initData && typeof initData.gatewayUrl === 'string' && initData.gatewayUrl.startsWith('https://')) {
          setCart([]);
          setPromoApplied(false);
          window.location.href = initData.gatewayUrl;
          return;
        }
      } catch { /* fall through to WhatsApp/manual fallback */ }
      alert('Online payment could not be started. Your order is saved as unpaid; please confirm on WhatsApp and pay by Cash on Delivery or manual bKash/Nagad.');
    }

    const lines = [
      `Hello JERI'S CHOICE! New order ${orderId}`,
      '',
      ...cart.map(item => `- ${item.product.name} (${item.selectedSize} / ${item.selectedColor}) x ${item.quantity} = Tk ${finalPrice(item.product) * item.quantity}`),
      '',
      `Subtotal: Tk ${cartSubtotal}`,
      ...(discountAmount > 0 ? [`Discount (JERIS10): -Tk ${discountAmount}`] : []),
      `Delivery (${checkoutData.deliveryArea === 'inside_dhaka' ? 'Inside Dhaka' : 'Outside Dhaka'}): Tk ${serverDelivery}${serverDelivery === 0 ? ' (to be confirmed)' : ''}`,
      `Total: Tk ${serverTotal}`,
      `Payment: ${PAYMENT_LABELS[checkoutData.paymentMethod] || checkoutData.paymentMethod}`,
      '',
      `Name: ${name}`,
      `Phone: ${phone}`,
      `Address: ${address}`,
      '',
      savedOnline
        ? 'Please confirm stock, delivery charge and final total before I send any payment.'
        : 'Note: this order was not saved online, please confirm it here. Please confirm stock, delivery charge and final total before I send any payment.',
    ];
    const whatsappUrl = `https://wa.me/880${settings.whatsapp_number.replace(/^0/, '')}?text=${encodeURIComponent(lines.join('\n'))}`;
    setLastOrder({ id: orderId, totalPrice: serverTotal, paymentMethod: checkoutData.paymentMethod, whatsappUrl, savedOnline });
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
    setCart([]);
    setPromoApplied(false);
    setPromoCode('');
    setShowOrderSuccess(true);
  };

  // --- Admin API ---
  const loadAdminOrders = async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } });
      if (!res.ok) { setAdminAuthed(false); return false; }
      const data = await res.json();
      setAdminOrders(Array.isArray(data.orders) ? data.orders : []);
      setAdminAuthed(true);
      const [dashRes, prodRes, setRes] = await Promise.all([
        fetch('/api/admin/dashboard').catch(() => null),
        fetch('/api/admin/products').catch(() => null),
        fetch('/api/admin/settings').catch(() => null),
      ]);
      if (dashRes && dashRes.ok) setDashboard(await dashRes.json());
      if (prodRes && prodRes.ok) {
        const prodData = await prodRes.json();
        if (Array.isArray(prodData.products)) setAdminProducts(prodData.products);
      }
      if (setRes && setRes.ok) {
        const setData = await setRes.json();
        if (setData.settings) { setSettingsForm(setData.settings); setSettings(prev => ({ ...prev, ...setData.settings })); }
      }
      return true;
    } catch {
      setAdminAuthed(false);
      return false;
    }
  };

  useEffect(() => {
    if (currentTab === 'admin' && adminAuthed === null) { void loadAdminOrders(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTab]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminBusy(true);
    setAdminMessage('');
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword }),
      });
      setAdminPassword('');
      if (!res.ok) {
        setAdminMessage(res.status === 429 ? 'Too many attempts. Please try again later.' : 'Login failed. Please check the password.');
        setAdminAuthed(false);
        return;
      }
      await loadAdminOrders();
    } catch {
      setAdminPassword('');
      setAdminMessage('Admin service is unavailable right now.');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleAdminLogout = async () => {
    await fetch('/api/admin/logout', { method: 'POST' }).catch(() => null);
    setAdminAuthed(false);
    setAdminOrders([]);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: productForm.name.trim(),
      category: productForm.category.trim(),
      price: Number(productForm.price),
      discount: Number(productForm.discount) || 0,
      stock: Number(productForm.stock) || 0,
      image: productForm.image.trim(),
      description: productForm.description.trim(),
      sizes: productForm.sizes.split(',').map(x => x.trim()).filter(Boolean),
      colors: productForm.colors.split(',').map(x => x.trim()).filter(Boolean),
      active: productForm.active,
    };
    const url = productForm.id ? `/api/admin/products/${encodeURIComponent(productForm.id)}` : '/api/admin/products';
    const res = await fetch(url, {
      method: productForm.id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => null);
    if (res && res.ok) {
      setProductForm(emptyProductForm);
      setAdminMessage('Product saved.');
      const refreshed = await fetch('/api/products').then(r => r.json()).catch(() => null);
      if (refreshed && Array.isArray(refreshed.products)) {
        const valid = refreshed.products.filter(isValidProduct);
        if (valid.length > 0) setProducts(valid);
      }
    } else {
      setAdminMessage('Could not save product. Check all fields.');
    }
  };

  const handleDeleteProduct = async (id: string) => {
    if (!window.confirm('Remove this product from the shop?')) return;
    const res = await fetch(`/api/admin/products/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => null);
    if (res && res.ok) {
      setProducts(prev => prev.filter(p => p.id !== id));
      setAdminMessage('Product removed.');
    } else setAdminMessage('Could not remove product.');
  };

  const refreshAdmin = async () => { await loadAdminOrders(); };

  const selectOrder = (order: AdminOrder) => {
    setSelectedOrderId(order.id);
    setOrderEdit({
      status: order.status,
      payment_status: order.payment_status,
      paid_amount: String(order.paid_amount),
      txn_reference: order.txn_reference || '',
      delivery_charge: String(order.delivery_charge),
      admin_notes: order.admin_notes || '',
    });
  };

  const saveOrderEdit = async () => {
    if (!selectedOrderId) return;
    const res = await fetch(`/api/admin/orders/${encodeURIComponent(selectedOrderId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: orderEdit.status,
        payment_status: orderEdit.payment_status,
        paid_amount: Number(orderEdit.paid_amount) || 0,
        txn_reference: orderEdit.txn_reference,
        delivery_charge: Number(orderEdit.delivery_charge) || 0,
        admin_notes: orderEdit.admin_notes,
      }),
    }).catch(() => null);
    if (res && res.ok) {
      setAdminMessage('Order updated.');
      await refreshAdmin();
    } else setAdminMessage('Could not update order. Check the values.');
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsForm) return;
    const res = await fetch('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        settings: {
          ...settingsForm,
          delivery_charge_inside_dhaka: Number(settingsForm.delivery_charge_inside_dhaka) || 0,
          delivery_charge_outside_dhaka: Number(settingsForm.delivery_charge_outside_dhaka) || 0,
        },
      }),
    }).catch(() => null);
    if (res && res.ok) {
      const data = await res.json();
      if (data.settings) { setSettingsForm(data.settings); setSettings(prev => ({ ...prev, ...data.settings })); }
      setAdminMessage('Settings saved.');
    } else setAdminMessage('Could not save settings. Check phone numbers and charges.');
  };

  const updateAdminProduct = async (product: Product & { active?: boolean }, changes: Partial<Product> & { active?: boolean }) => {
    const merged = { ...product, ...changes };
    const res = await fetch(`/api/admin/products/${encodeURIComponent(product.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: merged.name, category: merged.category, price: merged.price,
        discount: merged.discount, stock: merged.stock, image: merged.image,
        description: merged.description, sizes: merged.sizes, colors: merged.colors,
        active: merged.active !== false,
      }),
    }).catch(() => null);
    if (res && res.ok) {
      setAdminMessage('Product updated.');
      await refreshAdmin();
      const refreshed = await fetch('/api/products').then(r => r.json()).catch(() => null);
      if (refreshed && Array.isArray(refreshed.products)) {
        const valid = refreshed.products.filter(isValidProduct);
        if (valid.length > 0) setProducts(valid);
      }
    } else setAdminMessage('Could not update product.');
  };

  const filteredAdminOrders = adminOrders.filter(order => {
    const query = orderSearch.trim().toLowerCase();
    const matchesSearch = !query
      || order.id.toLowerCase().includes(query)
      || order.customer_name.toLowerCase().includes(query)
      || order.phone.includes(query);
    const matchesStatus = orderStatusFilter === 'All' || order.status === orderStatusFilter;
    const matchesPayment = orderPaymentFilter === 'All' || order.payment_status === orderPaymentFilter;
    return matchesSearch && matchesStatus && matchesPayment;
  });

  const selectedOrder = adminOrders.find(order => order.id === selectedOrderId) || null;

  return (
    <div className={`min-h-screen transition-colors duration-300 ${darkMode ? 'bg-zinc-950 text-white' : 'bg-zinc-50 text-zinc-900'}`}>

      {/* ORDER SUCCESS MODAL */}
      {showOrderSuccess && lastOrder && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-6 animate-fade-in">
          <div className={`max-w-md w-full rounded-2xl shadow-2xl overflow-hidden ${darkMode ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-900'} p-8 relative border border-zinc-200/20`}>
            <div className="flex flex-col items-center text-center">
              <div className="w-16 h-16 rounded-full bg-emerald-500/10 flex items-center justify-center mb-6">
                <ShieldCheck size={36} className="text-emerald-500 animate-bounce" />
              </div>
              <h3 className="text-2xl font-serif font-bold mb-2">Order Ready to Confirm!</h3>
              <p className="text-sm text-zinc-500 mb-6">
                {lastOrder.savedOnline
                  ? 'Your order is saved. Please confirm it on WhatsApp so we can verify stock and delivery charge.'
                  : 'Your order was not saved online. Please send it on WhatsApp to confirm.'}
              </p>
            </div>
            <div className="bg-zinc-50 dark:bg-zinc-800/50 rounded-xl p-4 mb-6 text-sm space-y-2 border border-zinc-100 dark:border-zinc-800">
              <div className="flex justify-between font-medium">
                <span className="text-zinc-500">Order ID:</span>
                <span>{lastOrder.id}</span>
              </div>
              <div className="flex justify-between font-medium">
                <span className="text-zinc-500">Total BDT:</span>
                <span className="text-amber-600 font-bold">Tk {lastOrder.totalPrice}</span>
              </div>
              <div className="flex justify-between font-medium">
                <span className="text-zinc-500">Payment:</span>
                <span className="capitalize">{PAYMENT_LABELS[lastOrder.paymentMethod] || lastOrder.paymentMethod}</span>
              </div>
            </div>
            <div className="flex flex-col gap-3">
              <a
                href={lastOrder.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full bg-emerald-600 text-white text-center py-3 font-bold rounded-xl hover:bg-emerald-700 transition shadow-lg flex justify-center items-center gap-2"
              >
                <Phone size={18} /> Confirm on WhatsApp
              </a>
              <button
                onClick={() => { setShowOrderSuccess(false); setCurrentTab('home'); }}
                className="w-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 font-bold py-3 rounded-xl hover:opacity-90 transition text-sm uppercase tracking-wider"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        </div>
      )}

      {paymentResult && (
        <div className="bg-emerald-700 text-white text-center py-3 px-4 text-sm font-semibold">
          {paymentResult}
          <button onClick={() => setPaymentResult('')} className="ml-4 underline">Close</button>
        </div>
      )}

      {/* Top Promotional Banner */}
      <div className="bg-black text-white text-center py-2 text-xs md:text-sm tracking-widest font-light flex justify-center items-center gap-2">
        <Sparkles size={14} className="text-amber-300" />
        EID & NEW SEASON ARRIVALS! FLAT 10% OFF SELECTED ITEMS WITH CODE: <span className="font-bold text-amber-300">JERIS10</span>
      </div>

      {/* Main Navbar */}
      <nav className={`sticky top-0 z-50 transition-colors backdrop-blur-md border-b ${darkMode ? 'bg-zinc-950/80 border-zinc-800' : 'bg-white/80 border-zinc-200'}`}>
        <div className="max-w-7xl mx-auto px-4 lg:px-8">
          <div className="flex justify-between items-center h-20">
            {/* Left side: Logo & Brands */}
            <div className="flex items-center gap-2 cursor-pointer" onClick={() => setCurrentTab('home')}>
              <img src="/logo.svg" alt="Jeri's Choice logo" className="h-12 w-12 shrink-0" width="48" height="48" />
              <div className="flex flex-col">
                <span className="font-serif font-extrabold text-xl tracking-wide leading-none">JERI'S CHOICE</span>
                <span className="text-[10px] tracking-widest text-zinc-400 font-sans uppercase">Premium Fashion Bangladesh</span>
              </div>
            </div>

            {/* Middle: Desktop Menu */}
            <div className="hidden md:flex items-center space-x-8 font-medium text-sm uppercase tracking-wider">
              <button onClick={() => setCurrentTab('home')} className={`${currentTab === 'home' ? 'text-amber-500 font-bold' : ''}`}>Home</button>
              <button onClick={() => setCurrentTab('shop')} className={`${currentTab === 'shop' ? 'text-amber-500 font-bold' : ''}`}>Shop / Products</button>
              <button onClick={() => setCurrentTab('contact')} className={`${currentTab === 'contact' ? 'text-amber-500 font-bold' : ''}`}>Contact</button>
            </div>

            {/* Right: Actions (Dark Mode, Wishlist, Cart) */}
            <div className="flex items-center gap-6">
              <button onClick={() => setDarkMode(!darkMode)} className="hover:text-amber-500 transition">
                {darkMode ? <Sun size={20} /> : <Moon size={20} />}
              </button>

              <button onClick={() => { setCurrentTab('shop'); setSelectedCategory('All'); }} className="hover:text-amber-500 transition">
                <Search size={20} />
              </button>

              <button onClick={() => setCurrentTab('shop')} className="relative hover:text-amber-500 transition">
                <Heart size={20} />
                {wishlist.length > 0 && (
                  <span className="absolute -top-2 -right-2 bg-amber-500 text-white text-xs w-4 h-4 flex items-center justify-center rounded-full font-bold">
                    {wishlist.length}
                  </span>
                )}
              </button>

              <button onClick={() => setCurrentTab('cart')} className="relative hover:text-amber-500 transition">
                <ShoppingBag size={20} />
                {cart.length > 0 && (
                  <span className="absolute -top-2 -right-2 bg-amber-500 text-white text-xs w-4 h-4 flex items-center justify-center rounded-full font-bold">
                    {cart.reduce((sum, item) => sum + item.quantity, 0)}
                  </span>
                )}
              </button>

              {/* Mobile Menu Toggle */}
              <button className="md:hidden" onClick={() => setMobileMenuOpen(!mobileMenuOpen)}>
                {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Navigation Dropdown */}
        {mobileMenuOpen && (
          <div className={`md:hidden px-6 py-4 space-y-4 border-b font-medium text-sm tracking-wide ${darkMode ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-zinc-200'}`}>
            <button onClick={() => { setCurrentTab('home'); setMobileMenuOpen(false); }} className="block w-full text-left py-2">HOME</button>
            <button onClick={() => { setCurrentTab('shop'); setMobileMenuOpen(false); }} className="block w-full text-left py-2">SHOP ALL</button>
            <button onClick={() => { setCurrentTab('contact'); setMobileMenuOpen(false); }} className="block w-full text-left py-2">CONTACT</button>
          </div>
        )}
      </nav>

      {/* ======================================= */}
      {/* VIEWPORT ROUTING / PAGE RENDERING       */}
      {/* ======================================= */}

      {/* 1. HOME PAGE */}
      {currentTab === 'home' && (
        <div>
          {/* Hero Section */}
          <div className="relative h-[650px] md:h-[750px] overflow-hidden">
            <img 
              src="/images/hero-banner.jpg" 
              alt="Jeri's Choice Premium Fall Winter Fashion" 
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
            {/* Elegant overlay gradient */}
            <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/50 to-transparent"></div>
            
            {/* Hero Text Content */}
            <div className="relative h-full max-w-7xl mx-auto px-6 flex flex-col justify-center items-start text-white">
              <span className="bg-amber-500/20 text-amber-300 border border-amber-400/30 px-4 py-1 text-xs tracking-widest font-medium rounded-full mb-4">
                MADE IN BANGLADESH • PREMIUM WEAR
              </span>
              <h1 className="text-5xl md:text-7xl font-serif font-bold tracking-tight max-w-2xl leading-none">
                Elevate Your Everyday Aesthetic.
              </h1>
              <p className="mt-6 text-lg md:text-xl text-zinc-300 max-w-xl font-light">
                Discover modern fashion engineered from export-grade premium cotton and fabric. The finest shirts, pants, and traditional panjabis designed specifically for Bangladesh.
              </p>
              <div className="mt-10 flex flex-wrap gap-4">
                <button 
                  onClick={() => setCurrentTab('shop')} 
                  className="bg-white text-black font-semibold px-8 py-4 uppercase tracking-wider text-sm hover:bg-zinc-200 transition"
                >
                  Shop Now
                </button>
                <button 
                  onClick={() => { setCurrentTab('shop'); setSelectedCategory('Panjabi & Ethnic'); }} 
                  className="border border-white text-white font-semibold px-8 py-4 uppercase tracking-wider text-sm hover:bg-white/10 transition"
                >
                  Explore Ethnic Wear
                </button>
              </div>
            </div>
          </div>

          {/* Core Brand Value Props */}
          <div className={`border-b ${darkMode ? 'border-zinc-800' : 'border-zinc-200'} py-12`}>
            <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="flex items-center gap-4">
                <Truck className="text-amber-500 flex-shrink-0" size={32} />
                <div>
                  <h4 className="font-bold text-lg">Fast Delivery Everywhere</h4>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">All 64 districts in Bangladesh covered via Pathao/RedX.</p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <ShieldCheck className="text-amber-500 flex-shrink-0" size={32} />
                <div>
                  <h4 className="font-bold text-lg">Premium Fabric Quality</h4>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">Export-quality fine cotton, twill, and denim standards.</p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <Phone className="text-amber-500 flex-shrink-0" size={32} />
                <div>
                  <h4 className="font-bold text-lg">24/7 Support Line</h4>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">Reach us instantly via WhatsApp or standard call.</p>
                </div>
              </div>
            </div>
          </div>

          {/* Featured Categories (Grid) */}
          <div className="max-w-7xl mx-auto px-6 py-20">
            <h2 className="text-3xl font-serif font-bold text-center tracking-tight mb-12">Collections by Jeri's Choice</h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              {[
                { name: 'Classic Shirts', cat: 'Shirts', img: '/images/cotton-shirt.jpg' },
                { name: 'Traditional & Panjabi', cat: 'Panjabi & Ethnic', img: '/images/panjabi.jpg' },
                { name: 'Denim & Chinos', cat: 'Pants & Trousers', img: 'https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&q=80&w=600' },
                { name: 'Kids Daily Comfort', cat: 'Kids Wear', img: 'https://images.unsplash.com/photo-1519457431-44ccd64a579b?auto=format&fit=crop&q=80&w=600' }
              ].map((item, idx) => (
                <div 
                  key={idx} 
                  onClick={() => { setSelectedCategory(item.cat); setCurrentTab('shop'); }} 
                  className="relative h-80 group cursor-pointer overflow-hidden bg-zinc-100"
                >
                  <img src={item.img} alt={item.name} className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition duration-500" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent"></div>
                  <div className="absolute bottom-6 left-6 right-6 flex items-end justify-between">
                    <div>
                      <span className="text-xs text-amber-400 font-bold tracking-widest uppercase">Explore</span>
                      <h3 className="text-xl font-serif font-semibold text-white">{item.name}</h3>
                    </div>
                    <ArrowRight className="text-white group-hover:translate-x-2 transition duration-300" />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Featured Bestseller Products */}
          <div className="max-w-7xl mx-auto px-6 pb-20">
            <h2 className="text-3xl font-serif font-bold tracking-tight mb-10 flex justify-between items-end">
              <span>Best Selling Favorites</span>
              <button onClick={() => setCurrentTab('shop')} className="text-sm font-sans font-semibold underline underline-offset-4 tracking-wider uppercase text-zinc-500 hover:text-amber-500 transition">
                View All Items
              </button>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-8">
              {products.slice(0, 4).map(product => {
                const finalPrice = product.price - (product.price * (product.discount / 100));
                return (
                  <div 
                    key={product.id} 
                    onClick={() => { setSelectedProduct(product); setCurrentTab('details'); }}
                    className="group cursor-pointer flex flex-col"
                  >
                    {/* Image Box */}
                    <div className="relative aspect-[3/4] bg-zinc-100 overflow-hidden mb-4">
                      <img 
                        src={product.image} 
                        alt={product.name} 
                        className="absolute inset-0 w-full h-full object-cover object-top group-hover:scale-105 transition duration-500"
                      />
                      {/* Floating Discount Badge */}
                      {product.discount > 0 && (
                        <div className="absolute top-4 left-4 bg-amber-500 text-white font-bold text-xs tracking-wider px-3 py-1 uppercase">
                          {product.discount}% OFF
                        </div>
                      )}
                      {/* Floating actions container */}
                      <div className="absolute top-4 right-4 flex flex-col gap-2">
                        <button 
                          onClick={(e) => toggleWishlist(product.id, e)} 
                          className="bg-white/80 backdrop-blur-md p-2 rounded-full hover:bg-white text-zinc-800 transition shadow-sm"
                        >
                          <Heart size={16} fill={wishlist.includes(product.id) ? 'red' : 'none'} className={wishlist.includes(product.id) ? 'text-red-500' : ''} />
                        </button>
                      </div>
                    </div>

                    {/* Meta/Prices */}
                    <div>
                      <span className="text-xs uppercase font-semibold text-zinc-400 tracking-wider block mb-1">
                        {product.category}
                      </span>
                      <h3 className="font-serif font-medium text-lg leading-tight mb-2 group-hover:text-amber-600 transition">
                        {product.name}
                      </h3>
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-lg">৳{finalPrice}</span>
                        {product.discount > 0 && (
                          <span className="text-sm text-zinc-400 line-through">৳{product.price}</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 2. SHOP / PRODUCT LIST PAGE */}
      {currentTab === 'shop' && (
        <div className="max-w-7xl mx-auto px-6 py-12">
          {/* Top Heading */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-10 border-b pb-6 dark:border-zinc-800">
            <div>
              <h1 className="text-4xl font-serif font-bold tracking-tight">Our Collection</h1>
              <p className="text-zinc-500 mt-2 text-sm max-w-lg">
                Discover the best fabric, authentic modern styling, and comfortable fit for the local climate.
              </p>
            </div>
            
            {/* Search Input */}
            <div className="relative mt-4 md:mt-0 w-full md:w-80">
              <Search className="absolute left-3 top-2.5 text-zinc-400" size={18} />
              <input 
                type="text" 
                placeholder="Search styles, categories..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={`pl-10 pr-4 py-2 w-full border ${darkMode ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-zinc-200'} focus:outline-none focus:border-amber-500 text-sm`}
              />
            </div>
          </div>

          {/* Filtering Side Panel & Products */}
          <div className="flex flex-col lg:flex-row gap-12">
            {/* Filter Panel */}
            <div className={`w-full lg:w-64 flex-shrink-0 space-y-8 pb-6 border-b lg:border-b-0 lg:border-r pr-6 ${darkMode ? 'border-zinc-800' : 'border-zinc-200'}`}>
              {/* Category Filters */}
              <div>
                <h4 className="font-bold text-sm tracking-wider uppercase mb-4">Categories</h4>
                <div className="space-y-3">
                  {categories.map(cat => (
                    <label key={cat} className="flex items-center gap-3 cursor-pointer">
                      <input 
                        type="radio" 
                        name="category" 
                        value={cat} 
                        checked={selectedCategory === cat}
                        onChange={() => setSelectedCategory(cat)}
                        className="accent-amber-500 w-4 h-4"
                      />
                      <span className="text-sm font-medium">{cat}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Price Filter */}
              <div>
                <h4 className="font-bold text-sm tracking-wider uppercase mb-4 flex justify-between">
                  <span>Filter by Price</span>
                  <span className="text-amber-500">৳0 - ৳{priceRange}</span>
                </h4>
                <input 
                  type="range" 
                  min={500} 
                  max={5000} 
                  step={100}
                  value={priceRange}
                  onChange={(e) => setPriceRange(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </div>
            </div>

            {/* Products Grid */}
            <div className="flex-1">
              {filteredProducts.length === 0 ? (
                <div className="text-center py-20">
                  <h3 className="text-xl font-bold mb-2">No Products Found</h3>
                  <p className="text-zinc-500 text-sm">Try adjusting your filters or search keywords.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-8">
                  {filteredProducts.map(product => {
                    const finalPrice = product.price - (product.price * (product.discount / 100));
                    return (
                      <div 
                        key={product.id} 
                        onClick={() => { setSelectedProduct(product); setCurrentTab('details'); }}
                        className={`group cursor-pointer flex flex-col rounded-xl overflow-hidden border ${darkMode ? 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700' : 'border-zinc-100 bg-white hover:shadow-xl'} transition-all duration-300 transform hover:-translate-y-1`}
                      >
                        {/* Image Box */}
                        <div className="relative aspect-[3/4] bg-zinc-100 overflow-hidden">
                          <img 
                            src={product.image} 
                            alt={product.name} 
                            className="absolute inset-0 w-full h-full object-cover object-top group-hover:scale-110 transition duration-700 ease-out"
                          />
                          {product.discount > 0 && (
                            <div className="absolute top-4 left-4 bg-amber-500 text-white font-bold text-xs tracking-wider px-3 py-1 uppercase">
                              {product.discount}% OFF
                            </div>
                          )}
                          <div className="absolute top-4 right-4 flex flex-col gap-2">
                            <button 
                              onClick={(e) => toggleWishlist(product.id, e)} 
                              className="bg-white/80 backdrop-blur-md p-2 rounded-full hover:bg-white text-zinc-800 transition shadow-sm"
                            >
                              <Heart size={16} fill={wishlist.includes(product.id) ? 'red' : 'none'} className={wishlist.includes(product.id) ? 'text-red-500' : ''} />
                            </button>
                          </div>
                        </div>

                        {/* Text & Price info */}
                        <div className="p-5 flex flex-col flex-1 justify-between">
                          <div>
                            <span className="text-xs uppercase font-semibold text-amber-500 tracking-wider block mb-1">
                              {product.category}
                            </span>
                            <h3 className="font-serif font-medium text-lg leading-tight mb-3 group-hover:text-amber-600 transition">
                              {product.name}
                            </h3>
                          </div>
                          <div className="flex items-center gap-3 mt-auto pt-2">
                            <span className="font-bold text-lg">৳{finalPrice}</span>
                            {product.discount > 0 && (
                              <span className="text-sm text-zinc-400 line-through">৳{product.price}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. PRODUCT DETAILS PAGE */}
      {currentTab === 'details' && selectedProduct && (
        <div className="max-w-7xl mx-auto px-6 py-12">
          {/* Breadcrumb / Back button */}
          <button 
            onClick={() => setCurrentTab('shop')} 
            className="flex items-center gap-2 text-sm font-semibold mb-8 text-zinc-500 hover:text-amber-500 transition uppercase tracking-wider"
          >
            ← Back to products
          </button>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
            {/* Product Image */}
            <div className="relative aspect-[3/4] bg-zinc-100 overflow-hidden">
              <img 
                src={selectedProduct.image} 
                alt={selectedProduct.name} 
                className="absolute inset-0 w-full h-full object-cover object-top"
              />
              {selectedProduct.discount > 0 && (
                <div className="absolute top-4 left-4 bg-amber-500 text-white font-bold text-xs tracking-wider px-3 py-1 uppercase">
                  {selectedProduct.discount}% OFF
                </div>
              )}
            </div>

            {/* Product Detailed Information */}
            <div className="flex flex-col justify-center">
              <span className="text-sm font-semibold tracking-widest text-amber-500 uppercase">
                {selectedProduct.category}
              </span>
              <h1 className="text-4xl font-serif font-bold tracking-tight mt-2 mb-4 leading-none">
                {selectedProduct.name}
              </h1>

              {/* Price Block */}
              <div className="flex items-center gap-4 mb-6">
                <span className="text-3xl font-extrabold">
                  ৳{selectedProduct.price - (selectedProduct.price * (selectedProduct.discount / 100))}
                </span>
                {selectedProduct.discount > 0 && (
                  <span className="text-lg text-zinc-400 line-through">৳{selectedProduct.price}</span>
                )}
                {selectedProduct.stock > 0 ? (
                  <span className="bg-emerald-500/10 text-emerald-600 px-3 py-1 text-xs font-bold rounded-full">
                    IN STOCK ({selectedProduct.stock})
                  </span>
                ) : (
                  <span className="bg-rose-500/10 text-rose-600 px-3 py-1 text-xs font-bold rounded-full">
                    SOLD OUT
                  </span>
                )}
              </div>

              {/* Detailed Description */}
              <p className="text-zinc-500 dark:text-zinc-400 leading-relaxed mb-8">
                {selectedProduct.description}
              </p>

              {/* Size Selector */}
              <div className="mb-6">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-semibold uppercase tracking-wider">Select Size</span>
                </div>
                <div className="flex flex-wrap gap-3">
                  {selectedProduct.sizes.map(size => (
                    <button 
                      key={size}
                      onClick={() => setSelectedSize(size)}
                      className={`border px-5 py-2.5 font-semibold text-sm transition ${
                        selectedSize === size 
                          ? 'border-amber-500 bg-amber-500 text-white' 
                          : 'border-zinc-300 dark:border-zinc-700 hover:border-black dark:hover:border-white'
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>

              {/* Color Selector */}
              <div className="mb-8">
                <span className="text-sm font-semibold uppercase tracking-wider block mb-2">Color</span>
                <div className="flex flex-wrap gap-3">
                  {selectedProduct.colors.map(color => (
                    <button 
                      key={color}
                      onClick={() => setSelectedColor(color)}
                      className={`border px-4 py-1.5 font-medium text-sm transition rounded-full ${
                        selectedColor === color 
                          ? 'border-black dark:border-white font-bold' 
                          : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {color}
                    </button>
                  ))}
                </div>
              </div>

              {/* Actions & WhatsApp Order */}
              <div className="flex flex-col gap-4">
                <button 
                  onClick={() => handleAddToCart(selectedProduct)}
                  className="bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 font-bold py-4 uppercase tracking-widest text-sm hover:opacity-90 transition"
                >
                  Add To Cart
                </button>
                <button 
                  onClick={() => handleWhatsAppOrder(selectedProduct.name)}
                  className="bg-emerald-600 text-white font-bold py-4 uppercase tracking-widest text-sm hover:opacity-90 transition flex items-center justify-center gap-2"
                >
                  <ExternalLink size={18} /> Order Via WhatsApp
                </button>
              </div>

              {/* Shipping/Returns Info Box */}
              <div className="mt-8 border-t pt-6 space-y-3 text-xs text-zinc-500 dark:text-zinc-400">
                <p>🚚 Fast Cash on Delivery (COD) inside and outside Dhaka.</p>
                <p>🔄 Free returns and exchanges within 7 days in pristine condition.</p>
                <p>📞 Order helpline: +8801700-000000 (10 AM to 10 PM BST).</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. CART VIEW PAGE */}
      {currentTab === 'cart' && (
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-serif font-bold tracking-tight mb-8">Your Shopping Bag</h1>

          {cart.length === 0 ? (
            <div className="text-center py-20 border border-dashed border-zinc-300 dark:border-zinc-700">
              <ShoppingBag className="mx-auto text-zinc-300 dark:text-zinc-700 mb-4" size={48} />
              <p className="text-zinc-500 mb-6">Your shopping cart is currently empty.</p>
              <button 
                onClick={() => setCurrentTab('shop')} 
                className="bg-black text-white dark:bg-white dark:text-black font-semibold px-6 py-3 text-sm tracking-wider uppercase hover:opacity-90"
              >
                Shop Fresh Styles
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
              {/* Left Column: Cart items */}
              <div className="lg:col-span-2 space-y-6">
                {cart.map((item, index) => {
                  const finalPrice = item.product.price - (item.product.price * (item.product.discount / 100));
                  return (
                    <div key={`${item.product.id}-${index}`} className="flex gap-6 border-b pb-6 dark:border-zinc-800">
                      <img src={item.product.image} alt={item.product.name} className="w-24 h-32 object-cover" />
                      <div className="flex-1 flex flex-col justify-between">
                        <div>
                          <div className="flex justify-between items-start">
                            <h4 className="font-serif font-semibold text-lg">{item.product.name}</h4>
                            <button onClick={() => updateCartQuantity(item.product.id, item.selectedSize, item.selectedColor, -100)} className="text-zinc-400 hover:text-rose-500">
                              <Trash2 size={18} />
                            </button>
                          </div>
                          <p className="text-xs text-zinc-500 mt-1 uppercase tracking-wider">
                            Size: {item.selectedSize} | Color: {item.selectedColor}
                          </p>
                        </div>

                        {/* Quantity and Prices */}
                        <div className="flex justify-between items-end">
                          <div className="flex items-center gap-3 border dark:border-zinc-800 px-3 py-1">
                            <button onClick={() => updateCartQuantity(item.product.id, item.selectedSize, item.selectedColor, -1)} className="hover:text-amber-500">
                              <Minus size={14} />
                            </button>
                            <span className="font-bold text-sm w-4 text-center">{item.quantity}</span>
                            <button onClick={() => updateCartQuantity(item.product.id, item.selectedSize, item.selectedColor, 1)} className="hover:text-amber-500">
                              <Plus size={14} />
                            </button>
                          </div>
                          <span className="font-bold">৳{finalPrice * item.quantity}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Right Column: Checkout Box & Coupon details */}
              <div className={`p-6 border self-start ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-zinc-50'}`}>
                <h3 className="font-serif font-bold text-xl mb-6">Order Summary</h3>

                {/* Promo Code input */}
                <div className="flex gap-2 mb-6">
                  <input 
                    type="text" 
                    placeholder="Coupon Code (e.g. JERIS10)"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value)}
                    className="flex-1 px-3 py-2 border dark:border-zinc-700 bg-transparent text-sm focus:outline-none"
                  />
                  <button onClick={applyPromoCode} className="bg-amber-500 text-white font-bold px-4 text-sm tracking-wider uppercase">
                    Apply
                  </button>
                </div>

                {/* Costs Breakdown */}
                <div className="space-y-3 text-sm border-b dark:border-zinc-800 pb-4 mb-4">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Subtotal</span>
                    <span>৳{cartSubtotal}</span>
                  </div>
                  {discountAmount > 0 && (
                    <div className="flex justify-between text-amber-500 font-semibold">
                      <span>Discount / Coupon</span>
                      <span>-৳{discountAmount}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Delivery</span>
                    <span>Calculated at checkout</span>
                  </div>
                </div>

                <div className="flex justify-between items-center text-xl font-bold mb-8">
                  <span>Estimated Total</span>
                  <span>৳{cartTotal}</span>
                </div>

                <button 
                  onClick={() => setCurrentTab('checkout')}
                  className="w-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 font-bold py-4 text-sm tracking-wider uppercase hover:opacity-90 transition"
                >
                  Proceed To Checkout
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. CHECKOUT PAGE */}
      {currentTab === 'checkout' && (
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-3xl font-serif font-bold tracking-tight mb-8">Checkout</h1>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
            {/* Form details & Bangladeshi Gateways */}
            <div>
              <form onSubmit={handleCheckoutSubmit} className="space-y-6">
                <div>
                  <label className="block text-sm font-semibold mb-2 uppercase tracking-wide">Customer Full Name</label>
                  <input 
                    type="text" 
                    required 
                    value={checkoutData.name}
                    onChange={(e) => setCheckoutData({ ...checkoutData, name: e.target.value })}
                    placeholder="Enter your name" maxLength={80} autoComplete="name"
                    className={`w-full px-4 py-3 border ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'} focus:outline-none focus:border-amber-500`}
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-2 uppercase tracking-wide">Phone Number / Mobile</label>
                  <input 
                    type="tel" 
                    required 
                    value={checkoutData.phone}
                    onChange={(e) => setCheckoutData({ ...checkoutData, phone: e.target.value })}
                    placeholder="01123456789" maxLength={14} autoComplete="tel" inputMode="tel"
                    className={`w-full px-4 py-3 border ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'} focus:outline-none focus:border-amber-500`}
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-2 uppercase tracking-wide">Delivery Address</label>
                  <textarea 
                    required 
                    rows={3}
                    value={checkoutData.address}
                    onChange={(e) => setCheckoutData({ ...checkoutData, address: e.target.value })}
                    placeholder="House, Road, Area, District/Division..." maxLength={300} autoComplete="street-address"
                    className={`w-full px-4 py-3 border ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'} focus:outline-none focus:border-amber-500`}
                  ></textarea>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-2 uppercase tracking-wide">Delivery Area</label>
                  <select
                    value={checkoutData.deliveryArea}
                    onChange={(e) => setCheckoutData({ ...checkoutData, deliveryArea: e.target.value })}
                    className={`w-full px-4 py-3 border ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'} focus:outline-none focus:border-amber-500`}
                  >
                    <option value="inside_dhaka">Inside Dhaka{Number(settings.delivery_charge_inside_dhaka) > 0 ? ` - Tk ${settings.delivery_charge_inside_dhaka}` : ' - charge to be confirmed'}</option>
                    <option value="outside_dhaka">Outside Dhaka{Number(settings.delivery_charge_outside_dhaka) > 0 ? ` - Tk ${settings.delivery_charge_outside_dhaka}` : ' - charge to be confirmed'}</option>
                  </select>
                </div>

                {/* Payment Options */}
                <div>
                  <label className="block text-sm font-semibold mb-4 uppercase tracking-wide">Choose Payment Method</label>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-4">
                    {paymentGateways.map(gateway => {
                      const isGatewayOption = gateway.id.endsWith('_gateway');
                      const disabled = isGatewayOption && !gatewayEnabled;
                      return (
                      <label
                        key={gateway.id}
                        className={`border-2 p-4 flex flex-col items-center justify-center transition ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${
                          checkoutData.paymentMethod === gateway.id
                            ? 'border-amber-500 bg-amber-500/5'
                            : 'border-zinc-200 dark:border-zinc-800'
                        }`}
                      >
                        <input
                          type="radio"
                          name="gateway"
                          value={gateway.id}
                          disabled={disabled}
                          checked={checkoutData.paymentMethod === gateway.id}
                          onChange={() => setCheckoutData({ ...checkoutData, paymentMethod: gateway.id })}
                          className="hidden"
                        />
                        <span className={`px-2 py-1 text-xs font-bold text-white rounded mb-2 ${gateway.color}`}>
                          {gateway.logo}
                        </span>
                        <span className="text-xs font-semibold text-center">{gateway.name}</span>
                        {disabled && <span className="text-[10px] text-zinc-500 text-center mt-1">Gateway coming soon</span>}
                      </label>
                      );
                    })}
                  </div>

                  {/* Payment Instructions / Transaction detail field */}
                  <div className={`p-4 border rounded ${darkMode ? 'border-zinc-800 bg-zinc-950' : 'border-zinc-200 bg-zinc-50'}`}>
                    <div className="flex gap-3 items-start mb-3">
                      <AlertCircle size={20} className="text-amber-500 flex-shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-sm font-bold">Payment Instructions</h4>
                        <p className="text-xs text-zinc-500 leading-relaxed mt-1">
                          {checkoutData.paymentMethod === 'bkash_manual'
                            ? `Send Money to bKash ${settings.bkash_number}, then confirm on WhatsApp with your transaction ID. Admin verifies and marks the order Paid.`
                            : checkoutData.paymentMethod === 'nagad_manual'
                              ? `Send Money to Nagad ${settings.nagad_number}, then confirm on WhatsApp with your transaction ID. Admin verifies and marks the order Paid.`
                              : paymentGateways.find(g => g.id === checkoutData.paymentMethod)?.instructions}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <button 
                  type="submit" disabled={checkoutBusy}
                  className="w-full bg-emerald-600 disabled:opacity-60 hover:bg-emerald-700 text-white font-bold py-4 uppercase tracking-widest text-sm transition"
                >
                  {checkoutBusy ? 'Placing Order...' : checkoutData.paymentMethod.endsWith('_gateway') ? 'Pay Online Securely' : 'Confirm & Place Order on WhatsApp'}
                </button>
              </form>
            </div>

            {/* Order Review Box */}
            <div className={`p-6 border self-start ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-zinc-50'}`}>
              <h3 className="font-serif font-bold text-xl mb-6">Review Items & Cost</h3>
              <div className="space-y-4 mb-6 border-b pb-6 dark:border-zinc-800">
                {cart.map((item, idx) => {
                  const finalPrice = item.product.price - (item.product.price * (item.product.discount / 100));
                  return (
                    <div key={idx} className="flex justify-between text-sm">
                      <div className="flex gap-4">
                        <span className="font-semibold">{item.quantity} x</span>
                        <div>
                          <span className="font-medium block">{item.product.name}</span>
                          <span className="text-xs text-zinc-500 uppercase">
                            {item.selectedSize} / {item.selectedColor}
                          </span>
                        </div>
                      </div>
                      <span className="font-bold">৳{finalPrice * item.quantity}</span>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2 text-sm border-b pb-4 mb-4 dark:border-zinc-800">
                <div className="flex justify-between"><span className="text-zinc-500">Subtotal</span><span>Tk {cartSubtotal}</span></div>
                {discountAmount > 0 && <div className="flex justify-between"><span className="text-zinc-500">Discount (JERIS10)</span><span>-Tk {discountAmount}</span></div>}
                <div className="flex justify-between"><span className="text-zinc-500">Delivery ({checkoutData.deliveryArea === 'inside_dhaka' ? 'Inside Dhaka' : 'Outside Dhaka'})</span><span>{deliveryCharge > 0 ? `Tk ${deliveryCharge}` : 'To be confirmed'}</span></div>
              </div>
              <div className="flex justify-between items-center text-xl font-bold">
                <span>Final Payable BDT</span>
                <span className="text-amber-600">Tk {checkoutTotal}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. CONTACT PAGE */}
      {currentTab === 'contact' && (
        <div className="max-w-7xl mx-auto px-6 py-12">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
            <div>
              <h1 className="text-4xl font-serif font-bold tracking-tight mb-6">Get In Touch</h1>
              <p className="text-zinc-500 mb-8 max-w-md">
                Whether you have questions about sizing, bulk orders, or corporate clothing, we're here to assist.
              </p>

              <div className="space-y-6">
                <div className="flex items-start gap-4">
                  <MapPin className="text-amber-500 mt-1" size={24} />
                  <div>
                    <h4 className="font-bold text-sm uppercase tracking-wider">Store Location</h4>
                    <p className="text-zinc-500 text-sm mt-1">{settings.shop_address}</p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <Phone className="text-amber-500 mt-1" size={24} />
                  <div>
                    <h4 className="font-bold text-sm uppercase tracking-wider">Helpline & WhatsApp</h4>
                    <p className="text-zinc-500 text-sm mt-1">+8801748-460707</p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <Mail className="text-amber-500 mt-1" size={24} />
                  <div>
                    <h4 className="font-bold text-sm uppercase tracking-wider">Order on WhatsApp</h4>
                    <p className="text-zinc-500 text-sm mt-1">+8801748-460707</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Inquiry Form */}
            <form onSubmit={(e) => { e.preventDefault(); alert('Message sent! Our support team will respond shortly.'); }} className="space-y-6">
              <div>
                <label className="block text-sm font-semibold mb-2">Your Name</label>
                <input 
                  type="text" 
                  required 
                  placeholder="Full Name"
                  className={`w-full px-4 py-3 border ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'} focus:outline-none focus:border-amber-500`}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold mb-2">Email Address</label>
                <input 
                  type="email" 
                  required 
                  placeholder="name@example.com"
                  className={`w-full px-4 py-3 border ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'} focus:outline-none focus:border-amber-500`}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold mb-2">Inquiry / Message</label>
                <textarea 
                  required 
                  rows={4}
                  placeholder="Tell us what you're looking for..."
                  className={`w-full px-4 py-3 border ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'} focus:outline-none focus:border-amber-500`}
                ></textarea>
              </div>

              <button 
                type="submit"
                className="w-full bg-black text-white dark:bg-white dark:text-black font-bold py-4 uppercase tracking-widest text-sm hover:opacity-90 transition"
              >
                Send Message
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ADMIN (reachable only via #admin, server-side login) */}
      {currentTab === 'admin' && (
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-3xl font-serif font-bold tracking-tight mb-8">Admin</h1>
          {adminMessage && <p className="text-sm font-semibold text-amber-600 mb-4">{adminMessage}</p>}
          {adminAuthed === null && <p className="text-sm text-zinc-500">Checking login...</p>}
          {adminAuthed === false && (
            <form onSubmit={handleAdminLogin} className={`max-w-md mx-auto p-8 border ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'} shadow-xl rounded text-center space-y-4`}>
              <h2 className="text-2xl font-serif font-bold">Admin Login</h2>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="Admin password"
                className="w-full px-4 py-3 border dark:border-zinc-800 bg-transparent focus:outline-none focus:border-amber-500 text-center"
              />
              <button type="submit" disabled={adminBusy} className="w-full bg-black text-white dark:bg-white dark:text-black font-bold py-3 uppercase tracking-widest text-sm disabled:opacity-60">
                {adminBusy ? 'Logging in...' : 'Login'}
              </button>
            </form>
          )}
          {adminAuthed && (
            <div className="space-y-8">
              <div className="flex flex-wrap gap-2 items-center justify-between">
                <div className="flex flex-wrap gap-2">
                  {(['dashboard', 'orders', 'products', 'payments', 'settings'] as const).map(tab => (
                    <button
                      key={tab}
                      onClick={() => setAdminTab(tab)}
                      className={`px-4 py-2 text-sm font-bold uppercase tracking-wider border ${adminTab === tab ? 'bg-amber-500 text-white border-amber-500' : darkMode ? 'border-zinc-800' : 'border-zinc-200'}`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
                <div className="flex gap-4 text-sm font-semibold">
                  <button onClick={refreshAdmin} className="underline">Refresh</button>
                  <button onClick={handleAdminLogout} className="underline">Logout</button>
                </div>
              </div>

              {adminTab === 'dashboard' && (
                <div className="space-y-8">
                  {!dashboard && <p className="text-sm text-zinc-500">Loading dashboard...</p>}
                  {dashboard && (
                    <>
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        {[
                          ['Total Sales', `Tk ${dashboard.totals.total_sales ?? 0}`],
                          ['Today Sales', `Tk ${dashboard.totals.today_sales ?? 0}`],
                          ['This Month Sales', `Tk ${dashboard.totals.month_sales ?? 0}`],
                          ['Collected (Paid)', `Tk ${dashboard.totals.collected ?? 0}`],
                          ['Pending Amount', `Tk ${dashboard.totals.pending_amount ?? 0}`],
                          ['Total Orders', String(dashboard.totals.total_orders ?? 0)],
                          ['Pending Orders', String(dashboard.totals.pending_orders ?? 0)],
                          ['Delivered Orders', String(dashboard.totals.delivered_orders ?? 0)],
                          ['Confirmed Orders', String(dashboard.totals.confirmed_orders ?? 0)],
                          ['Cancelled Orders', String(dashboard.totals.cancelled_orders ?? 0)],
                          ['Total Products', String(dashboard.productStats.total_products ?? 0)],
                          ['Low Stock Items', String(dashboard.productStats.low_stock_count ?? 0)],
                        ].map(([label, value]) => (
                          <div key={label} className={`p-5 border ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`}>
                            <p className="text-xs uppercase tracking-wider text-zinc-500">{label}</p>
                            <p className="text-2xl font-serif font-bold mt-1">{value}</p>
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                        <div>
                          <h3 className="font-serif font-bold text-lg mb-3">Revenue by Payment Method</h3>
                          <div className="space-y-2 text-sm">
                            {dashboard.byPaymentMethod.length === 0 && <p className="text-zinc-500">No orders yet.</p>}
                            {dashboard.byPaymentMethod.map(row => (
                              <div key={row.payment_method} className={`p-3 border flex justify-between gap-3 ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`}>
                                <span className="font-semibold">{PAYMENT_LABELS[row.payment_method] || row.payment_method} ({row.orders})</span>
                                <span>Collected Tk {row.collected} / Pending Tk {row.pending_amount}</span>
                              </div>
                            ))}
                          </div>
                          <h3 className="font-serif font-bold text-lg mt-6 mb-3">Top Selling Products</h3>
                          <div className="space-y-2 text-sm">
                            {dashboard.topProducts.length === 0 && <p className="text-zinc-500">No sales yet.</p>}
                            {dashboard.topProducts.map(row => (
                              <div key={row.name} className="flex justify-between border-b pb-2 dark:border-zinc-800">
                                <span>{row.name}</span>
                                <span className="font-semibold">{row.quantity} sold - Tk {row.revenue}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                        <div>
                          <h3 className="font-serif font-bold text-lg mb-3">Low Stock</h3>
                          <div className="space-y-2 text-sm">
                            {dashboard.lowStock.length === 0 && <p className="text-zinc-500">No low stock items.</p>}
                            {dashboard.lowStock.map(row => (
                              <div key={row.id} className="flex justify-between border-b pb-2 dark:border-zinc-800">
                                <span>{row.name}</span>
                                <span className="font-bold text-red-500">Stock {row.stock}</span>
                              </div>
                            ))}
                          </div>
                          <h3 className="font-serif font-bold text-lg mt-6 mb-3">Recent Orders</h3>
                          <div className="space-y-2 text-sm">
                            {dashboard.recentOrders.length === 0 && <p className="text-zinc-500">No orders yet.</p>}
                            {dashboard.recentOrders.map(order => (
                              <button
                                key={order.id}
                                onClick={() => { setAdminTab('orders'); const full = adminOrders.find(o => o.id === order.id); if (full) selectOrder(full); }}
                                className="w-full text-left flex justify-between gap-3 border-b pb-2 dark:border-zinc-800"
                              >
                                <span>{order.id} - {order.customer_name}</span>
                                <span className="font-semibold">Tk {order.total} - {order.status} - {order.payment_status}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {adminTab === 'orders' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <input value={orderSearch} onChange={(e) => setOrderSearch(e.target.value)} placeholder="Search order ID, name or phone" className={`px-3 py-2 border text-sm ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`} />
                    <select value={orderStatusFilter} onChange={(e) => setOrderStatusFilter(e.target.value)} className={`px-3 py-2 border text-sm ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`}>
                      {['All', 'Pending', 'Confirmed', 'Delivered', 'Cancelled'].map(x => <option key={x}>{x}</option>)}
                    </select>
                    <select value={orderPaymentFilter} onChange={(e) => setOrderPaymentFilter(e.target.value)} className={`px-3 py-2 border text-sm ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`}>
                      {['All', 'Unpaid', 'Paid', 'Partial', 'Refunded'].map(x => <option key={x}>{x}</option>)}
                    </select>
                  </div>
                  <p className="text-sm text-zinc-500">{filteredAdminOrders.length} order(s)</p>
                  <div className="space-y-3">
                    {filteredAdminOrders.map(order => (
                      <button key={order.id} onClick={() => selectOrder(order)} className={`w-full text-left p-4 border ${selectedOrderId === order.id ? 'border-amber-500' : darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`}>
                        <span className="flex flex-col md:flex-row md:justify-between gap-1 text-sm">
                          <span className="font-bold">{order.id} - {order.customer_name} - {order.phone}</span>
                          <span>Tk {order.total} - {PAYMENT_LABELS[order.payment_method] || order.payment_method} - {order.payment_status} - {order.status}</span>
                        </span>
                      </button>
                    ))}
                  </div>

                  {selectedOrder && (
                    <div className={`p-5 border space-y-4 ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`}>
                      <h3 className="font-serif font-bold text-lg">Order {selectedOrder.id}</h3>
                      <div className="text-sm space-y-1">
                        <p><strong>Customer:</strong> {selectedOrder.customer_name} - {selectedOrder.phone}</p>
                        <p><strong>Address:</strong> {selectedOrder.address} ({selectedOrder.delivery_area === 'inside_dhaka' ? 'Inside Dhaka' : 'Outside Dhaka'})</p>
                        <p><strong>Placed:</strong> {selectedOrder.created_at}</p>
                        {selectedOrder.items.map((item, i) => (
                          <p key={i} className="text-zinc-500">{item.product_name} ({item.size} / {item.color}) x {item.quantity} @ Tk {item.unit_price} = Tk {item.line_total}</p>
                        ))}
                        <p>Subtotal Tk {selectedOrder.subtotal} - Discount Tk {selectedOrder.discount_amount} + Delivery Tk {selectedOrder.delivery_charge} = <strong>Tk {selectedOrder.total}</strong></p>
                        <p>Payment: {PAYMENT_LABELS[selectedOrder.payment_method] || selectedOrder.payment_method} - {selectedOrder.payment_status} - Paid Tk {selectedOrder.paid_amount}</p>
                        {selectedOrder.gateway && <p className="text-zinc-500">Gateway: {selectedOrder.gateway} - Tran {selectedOrder.gateway_tran_id || '-'} - Val {selectedOrder.gateway_val_id || '-'} - {selectedOrder.gateway_status || '-'}</p>}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                        <label className="font-semibold">Order Status
                          <select value={orderEdit.status} onChange={(e) => setOrderEdit({ ...orderEdit, status: e.target.value })} className={`mt-1 w-full px-3 py-2 border font-normal ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`}>
                            {['Pending', 'Confirmed', 'Delivered', 'Cancelled'].map(x => <option key={x}>{x}</option>)}
                          </select>
                        </label>
                        <label className="font-semibold">Payment Status
                          <select value={orderEdit.payment_status} onChange={(e) => setOrderEdit({ ...orderEdit, payment_status: e.target.value })} className={`mt-1 w-full px-3 py-2 border font-normal ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`}>
                            {['Unpaid', 'Paid', 'Partial', 'Refunded'].map(x => <option key={x}>{x}</option>)}
                          </select>
                        </label>
                        <label className="font-semibold">Paid Amount (Tk)
                          <input type="number" min="0" value={orderEdit.paid_amount} onChange={(e) => setOrderEdit({ ...orderEdit, paid_amount: e.target.value })} className={`mt-1 w-full px-3 py-2 border font-normal ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`} />
                        </label>
                        <label className="font-semibold">Transaction Reference
                          <input value={orderEdit.txn_reference} onChange={(e) => setOrderEdit({ ...orderEdit, txn_reference: e.target.value })} placeholder="bKash/Nagad TXN ID" className={`mt-1 w-full px-3 py-2 border font-normal ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`} />
                        </label>
                        <label className="font-semibold">Delivery Charge (Tk)
                          <input type="number" min="0" value={orderEdit.delivery_charge} onChange={(e) => setOrderEdit({ ...orderEdit, delivery_charge: e.target.value })} className={`mt-1 w-full px-3 py-2 border font-normal ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`} />
                        </label>
                        <label className="font-semibold">Admin Notes
                          <input value={orderEdit.admin_notes} onChange={(e) => setOrderEdit({ ...orderEdit, admin_notes: e.target.value })} className={`mt-1 w-full px-3 py-2 border font-normal ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`} />
                        </label>
                      </div>
                      <button onClick={saveOrderEdit} className="bg-emerald-600 text-white font-bold px-6 py-3 text-sm uppercase tracking-wider">Save Order</button>
                    </div>
                  )}
                </div>
              )}

              {adminTab === 'payments' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {(dashboard?.byPaymentMethod || []).map(row => (
                      <div key={row.payment_method} className={`p-5 border ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`}>
                        <p className="font-serif font-bold">{PAYMENT_LABELS[row.payment_method] || row.payment_method}</p>
                        <p className="text-sm text-zinc-500 mt-1">{row.orders} order(s)</p>
                        <p className="text-sm mt-2">Collected: <strong>Tk {row.collected}</strong></p>
                        <p className="text-sm">Pending: <strong>Tk {row.pending_amount}</strong></p>
                      </div>
                    ))}
                    {(!dashboard || dashboard.byPaymentMethod.length === 0) && <p className="text-sm text-zinc-500">No payment data yet.</p>}
                  </div>
                  <div className="space-y-3">
                    {adminOrders.map(order => (
                      <div key={order.id} className={`p-4 border flex flex-col md:flex-row md:justify-between gap-2 text-sm ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`}>
                        <div>
                          <p className="font-bold">{order.id} - {PAYMENT_LABELS[order.payment_method] || order.payment_method}</p>
                          <p className="text-zinc-500">{order.customer_name} - {order.phone} - {order.status}</p>
                          {(order.txn_reference || order.gateway_tran_id) && (
                            <p className="text-zinc-500">Ref: {order.txn_reference || '-'} - Gateway Tran: {order.gateway_tran_id || '-'} - Val: {order.gateway_val_id || '-'}</p>
                          )}
                        </div>
                        <div className="text-left md:text-right">
                          <p className="font-bold">{order.payment_status} - Tk {order.paid_amount} / Tk {order.total}</p>
                          <button className="underline font-semibold" onClick={() => { setAdminTab('orders'); selectOrder(order); }}>Manage Payment</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {adminTab === 'products' && (
                <div className="space-y-8">
                  <div>
                    <h2 className="text-xl font-serif font-bold mb-4">{productForm.id ? 'Edit Product' : 'Add Product'}</h2>
                    <form onSubmit={handleSaveProduct} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {([
                        ['name', 'Product name', 'text'],
                        ['category', 'Category', 'text'],
                        ['price', 'Price (Tk)', 'number'],
                        ['discount', 'Discount % (max 90)', 'number'],
                        ['stock', 'Stock', 'number'],
                        ['image', 'Image URL or /images/... path', 'text'],
                        ['sizes', 'Sizes (comma separated)', 'text'],
                        ['colors', 'Colors (comma separated)', 'text'],
                      ] as const).map(([field, label, type]) => (
                        <label key={field} className="text-sm font-semibold">
                          {label}
                          <input
                            type={type}
                            required={field === 'name' || field === 'category' || field === 'price'}
                            value={productForm[field]}
                            onChange={(e) => setProductForm({ ...productForm, [field]: e.target.value })}
                            className={`mt-1 w-full px-3 py-2 border font-normal ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`}
                          />
                        </label>
                      ))}
                      <label className="text-sm font-semibold md:col-span-2">
                        Description
                        <textarea
                          rows={3}
                          value={productForm.description}
                          onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                          className={`mt-1 w-full px-3 py-2 border font-normal ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`}
                        />
                      </label>
                      <label className="text-sm font-semibold flex items-center gap-2">
                        <input type="checkbox" checked={productForm.active} onChange={(e) => setProductForm({ ...productForm, active: e.target.checked })} />
                        Active in shop
                      </label>
                      <div className="flex gap-3">
                        <button type="submit" className="bg-emerald-600 text-white font-bold px-6 py-3 text-sm uppercase tracking-wider">Save Product</button>
                        {productForm.id && (
                          <button type="button" onClick={() => setProductForm(emptyProductForm)} className="border px-6 py-3 text-sm font-bold uppercase tracking-wider">Cancel Edit</button>
                        )}
                      </div>
                    </form>
                  </div>

                  <div>
                    <h2 className="text-xl font-serif font-bold mb-4">Products ({adminProducts.length})</h2>
                    <input value={adminProductSearch} onChange={(e) => setAdminProductSearch(e.target.value)} placeholder="Search products" className={`mb-4 w-full md:w-80 px-3 py-2 border text-sm ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`} />
                    <div className="space-y-3">
                      {adminProducts
                        .filter(prod => !adminProductSearch.trim() || prod.name.toLowerCase().includes(adminProductSearch.trim().toLowerCase()) || prod.category.toLowerCase().includes(adminProductSearch.trim().toLowerCase()))
                        .map(prod => (
                        <div key={prod.id} className={`p-4 border flex flex-col md:flex-row md:justify-between gap-3 ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`}>
                          <div className="text-sm">
                            <p className="font-bold">{prod.name} {prod.active === false && <span className="text-red-500">(Inactive)</span>}</p>
                            <p className="text-zinc-500">{prod.category} - Tk {prod.price} - {prod.discount}% off - Stock {prod.stock}</p>
                          </div>
                          <div className="flex flex-wrap gap-3 text-sm font-semibold items-center">
                            <button className="underline" onClick={() => updateAdminProduct(prod, { stock: Math.max(0, prod.stock - 1) })}>Stock -1</button>
                            <button className="underline" onClick={() => updateAdminProduct(prod, { stock: prod.stock + 1 })}>Stock +1</button>
                            <button className="underline" onClick={() => updateAdminProduct(prod, { active: prod.active === false })}>{prod.active === false ? 'Activate' : 'Deactivate'}</button>
                            <button className="underline" onClick={() => setProductForm({ id: prod.id, name: prod.name, category: prod.category, price: String(prod.price), discount: String(prod.discount), stock: String(prod.stock), image: prod.image, description: prod.description, sizes: prod.sizes.join(','), colors: prod.colors.join(','), active: prod.active !== false })}>Edit</button>
                            <button className="underline text-red-500" onClick={() => handleDeleteProduct(prod.id)}>Remove</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {adminTab === 'settings' && (
                <div>
                  <h2 className="text-xl font-serif font-bold mb-4">Shop Settings</h2>
                  {!settingsForm && <p className="text-sm text-zinc-500">Loading settings...</p>}
                  {settingsForm && (
                    <form onSubmit={saveSettings} className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-3xl">
                      {([
                        ['whatsapp_number', 'Business WhatsApp Number'],
                        ['bkash_number', 'Manual bKash Number (Send Money)'],
                        ['nagad_number', 'Manual Nagad Number (Send Money)'],
                        ['delivery_charge_inside_dhaka', 'Delivery Charge Inside Dhaka (Tk, 0 = confirm on WhatsApp)'],
                        ['delivery_charge_outside_dhaka', 'Delivery Charge Outside Dhaka (Tk, 0 = confirm on WhatsApp)'],
                        ['shop_address', 'Shop Location / Address'],
                      ] as const).map(([field, label]) => (
                        <label key={field} className="text-sm font-semibold">
                          {label}
                          <input
                            value={settingsForm[field]}
                            onChange={(e) => setSettingsForm({ ...settingsForm, [field]: e.target.value })}
                            className={`mt-1 w-full px-3 py-2 border font-normal ${darkMode ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`}
                          />
                        </label>
                      ))}
                      <div>
                        <button type="submit" className="bg-emerald-600 text-white font-bold px-6 py-3 text-sm uppercase tracking-wider">Save Settings</button>
                      </div>
                    </form>
                  )}
                  <p className="text-xs text-zinc-500 mt-4 max-w-3xl">
                    Gateway bKash/Nagad/Card payment runs through SSLCommerz and is activated with merchant
                    credentials in Cloudflare secrets. Manual bKash/Nagad numbers above are for Send Money only.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Footer Branding Requirements */}
      <footer className="bg-black text-white py-12 mt-20">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row justify-between items-center gap-6">
          {/* Business Name */}
          <div className="text-center md:text-left">
            <div className="flex items-center justify-center md:justify-start gap-3">
              <img src="/logo.svg" alt="Jeri's Choice logo" className="h-11 w-11 shrink-0" width="44" height="44" />
              <h3 className="font-serif font-extrabold text-2xl tracking-wide">JERI'S CHOICE</h3>
            </div>
            <p className="text-zinc-400 text-xs mt-1">Authentic Garments Manufacturer & Retailer in Bangladesh.</p>
            <p className="text-amber-500 text-xs mt-2 font-medium">📞 +8801748-460707</p>
          </div>

          {/* Socials / Help Links */}
          <div className="flex gap-6 text-sm text-zinc-400">
            <button onClick={() => setCurrentTab('shop')} className="hover:underline">Shop</button>
            <button onClick={() => setCurrentTab('contact')} className="hover:underline">Contact Support</button>
          </div>

          {/* Specific Copyright Text Required in Prompt */}
          <div className="text-xs text-zinc-400 font-light tracking-wider">
            © All rights reserved - Asif
          </div>
        </div>
      </footer>
    </div>
  );
}