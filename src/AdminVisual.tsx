import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowUpRight, Banknote, CalendarDays, CheckCircle2, Clock3,
  ImagePlus, Loader2, Package, ShoppingBag, Trash2, TrendingUp, Trophy,
  UploadCloud, Wallet, XCircle,
} from 'lucide-react';

export type DashboardData = {
  totals: Record<string, number>;
  byPaymentMethod: Array<{ payment_method: string; orders: number; collected: number; pending_amount: number; total: number }>;
  productStats: Record<string, number>;
  lowStock: Array<{ id: string; name: string; stock: number; image?: string }>;
  recentOrders: Array<{ id: string; customer_name: string; phone: string; payment_method: string; payment_status: string; total: number; paid_amount: number; status: string; created_at: string }>;
  topProducts: Array<{ name: string; quantity: number; revenue: number }>;
  dailySales?: Array<{ date: string; sales: number; orders: number }>;
};

const PAYMENT_LABELS: Record<string, string> = {
  cod: 'Cash on Delivery',
  bkash_gateway: 'bKash (Gateway)',
  nagad_gateway: 'Nagad (Gateway)',
  card_gateway: 'Card / Online Banking',
  bkash_manual: 'Manual bKash',
  nagad_manual: 'Manual Nagad',
};

export function tk(value: number | undefined): string {
  return `Tk ${Math.round(value ?? 0).toLocaleString('en-IN')}`;
}

function num(value: number | undefined): string {
  return Math.round(value ?? 0).toLocaleString('en-IN');
}

const STATUS_STYLES: Record<string, string> = {
  Pending: 'bg-amber-100 text-amber-800 border-amber-300',
  Confirmed: 'bg-teal-100 text-teal-800 border-teal-300',
  Delivered: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  Cancelled: 'bg-rose-100 text-rose-800 border-rose-300',
  Paid: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  Unpaid: 'bg-rose-100 text-rose-800 border-rose-300',
  Partial: 'bg-amber-100 text-amber-800 border-amber-300',
  Refunded: 'bg-zinc-200 text-zinc-700 border-zinc-300',
};

function Pill({ label }: { label: string }) {
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-bold whitespace-nowrap ${STATUS_STYLES[label] || 'bg-zinc-100 text-zinc-700 border-zinc-300'}`}>
      {label}
    </span>
  );
}

function Panel({ title, icon, accent, darkMode, children, className = '' }: {
  title: string; icon: React.ReactNode; accent: string; darkMode: boolean;
  children: React.ReactNode; className?: string;
}) {
  return (
    <section className={`rounded-2xl border shadow-sm p-5 ${darkMode ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-zinc-200'} ${className}`}>
      <h3 className="flex items-center gap-2.5 font-serif font-bold text-lg mb-4">
        <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-white shadow-sm" style={{ background: accent }}>
          {icon}
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function EmptyState({ text, darkMode }: { text: string; darkMode: boolean }) {
  return (
    <div className={`rounded-xl border-2 border-dashed px-4 py-8 text-center text-sm ${darkMode ? 'border-zinc-700 text-zinc-400 bg-zinc-800/40' : 'border-amber-300 text-zinc-500 bg-amber-50'}`}>
      {text}
    </div>
  );
}

export function VisualDashboard({ dashboard, darkMode, onOpenOrder }: {
  dashboard: DashboardData;
  darkMode: boolean;
  onOpenOrder: (orderId: string) => void;
}) {
  const t = dashboard.totals;
  const collected = t.collected ?? 0;
  const pendingAmount = t.pending_amount ?? 0;
  const collectTotal = collected + pendingAmount;
  const collectedPct = collectTotal > 0 ? Math.round((collected / collectTotal) * 100) : 0;

  const kpis = [
    { label: 'Total Sales', value: tk(t.total_sales), sub: 'All time, non-cancelled', icon: <TrendingUp size={20} />, bg: 'linear-gradient(135deg,#6d1220,#9f1239 55%,#d97706)' },
    { label: 'Today Sales', value: tk(t.today_sales), sub: 'Orders placed today', icon: <CalendarDays size={20} />, bg: 'linear-gradient(135deg,#b45309,#f59e0b)' },
    { label: 'This Month', value: tk(t.month_sales), sub: 'Current month sales', icon: <Banknote size={20} />, bg: 'linear-gradient(135deg,#7c2d12,#ea580c)' },
    { label: 'Collected', value: tk(collected), sub: `${collectedPct}% of payable collected`, icon: <Wallet size={20} />, bg: 'linear-gradient(135deg,#065f46,#10b981)' },
    { label: 'Pending Amount', value: tk(pendingAmount), sub: 'Still to collect', icon: <Clock3 size={20} />, bg: 'linear-gradient(135deg,#9f1239,#f43f5e)' },
    { label: 'Total Orders', value: num(t.total_orders), sub: `${num(t.pending_orders)} pending, ${num(t.delivered_orders)} delivered`, icon: <ShoppingBag size={20} />, bg: 'linear-gradient(135deg,#134e4a,#14b8a6)' },
    { label: 'Products', value: num(dashboard.productStats.total_products), sub: 'In your catalog', icon: <Package size={20} />, bg: 'linear-gradient(135deg,#581c87,#a855f7)' },
    { label: 'Low Stock', value: num(dashboard.productStats.low_stock_count), sub: 'Items at 5 or below', icon: <AlertTriangle size={20} />, bg: 'linear-gradient(135deg,#7f1d1d,#ef4444)' },
  ];

  const daily = dashboard.dailySales && dashboard.dailySales.length > 0
    ? dashboard.dailySales
    : Array.from({ length: 14 }, (_, i) => {
        const d = new Date(Date.now() - (13 - i) * 86400000);
        return { date: d.toISOString().slice(0, 10), sales: 0, orders: 0 };
      });
  const maxDaily = Math.max(...daily.map(d => d.sales), 1);
  const dailyTotal = daily.reduce((sum, d) => sum + d.sales, 0);
  const chartW = 560;
  const chartH = 190;
  const padB = 26;
  const padT = 18;
  const barW = chartW / daily.length;

  const statusRows = [
    { label: 'Pending', count: t.pending_orders ?? 0, color: '#f59e0b' },
    { label: 'Confirmed', count: t.confirmed_orders ?? 0, color: '#14b8a6' },
    { label: 'Delivered', count: t.delivered_orders ?? 0, color: '#10b981' },
    { label: 'Cancelled', count: t.cancelled_orders ?? 0, color: '#f43f5e' },
  ];
  const statusTotal = statusRows.reduce((sum, r) => sum + r.count, 0);
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  let donutOffset = 0;
  const donutSegments = statusRows.map(row => {
    const fraction = statusTotal > 0 ? row.count / statusTotal : 0;
    const segment = { ...row, dash: fraction * circumference, offset: donutOffset };
    donutOffset += fraction * circumference;
    return segment;
  });

  const maxPayment = Math.max(...dashboard.byPaymentMethod.map(r => r.collected + r.pending_amount), 1);
  const maxTopQty = Math.max(...dashboard.topProducts.map(r => r.quantity), 1);

  return (
    <div className="space-y-6">
      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {kpis.map(kpi => (
          <div key={kpi.label} className="rounded-2xl p-4 sm:p-5 text-white shadow-md relative overflow-hidden" style={{ background: kpi.bg }}>
            <div className="absolute -right-4 -top-4 w-20 h-20 rounded-full bg-white/10" />
            <div className="absolute -right-1 bottom-6 w-10 h-10 rounded-full bg-white/10" />
            <div className="relative">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-white/85">{kpi.label}</p>
                <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white/20 shrink-0">{kpi.icon}</span>
              </div>
              <p className="text-xl sm:text-3xl font-extrabold mt-2 break-words">{kpi.value}</p>
              <p className="text-[11px] sm:text-xs text-white/80 mt-1">{kpi.sub}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Collection progress */}
      <div className={`rounded-2xl border shadow-sm p-5 ${darkMode ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-zinc-200'}`}>
        <div className="flex flex-wrap justify-between gap-2 text-sm font-bold">
          <span className="inline-flex items-center gap-2"><Wallet size={17} className="text-emerald-600" /> Money collected vs pending</span>
          <span>{collectedPct}% collected</span>
        </div>
        <div className={`mt-3 h-4 rounded-full overflow-hidden flex ${darkMode ? 'bg-zinc-800' : 'bg-rose-100'}`}>
          <div className="h-full rounded-full transition-all" style={{ width: `${collectedPct}%`, background: 'linear-gradient(90deg,#059669,#34d399)' }} />
        </div>
        <div className="flex flex-wrap justify-between gap-2 mt-2 text-xs sm:text-sm">
          <span className="text-emerald-600 font-bold">Collected {tk(collected)}</span>
          <span className="text-rose-500 font-bold">Pending {tk(pendingAmount)}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Sales chart */}
        <Panel title="Sales - Last 14 Days" icon={<TrendingUp size={18} />} accent="linear-gradient(135deg,#6d1220,#d97706)" darkMode={darkMode} className="xl:col-span-2">
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm mb-2">
            <span>Total: <strong>{tk(dailyTotal)}</strong></span>
            <span>Daily average: <strong>{tk(dailyTotal / daily.length)}</strong></span>
            <span>Best day: <strong>{tk(Math.max(...daily.map(d => d.sales), 0))}</strong></span>
          </div>
          <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-auto" role="img" aria-label="Bar chart of sales for the last 14 days">
            <defs>
              <linearGradient id="jc-bar" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor="#881337" />
                <stop offset="65%" stopColor="#be123c" />
                <stop offset="100%" stopColor="#f59e0b" />
              </linearGradient>
            </defs>
            {[0.25, 0.5, 0.75, 1].map(f => (
              <line key={f} x1="0" x2={chartW} y1={padT + (chartH - padB - padT) * (1 - f)} y2={padT + (chartH - padB - padT) * (1 - f)}
                stroke={darkMode ? '#3f3f46' : '#e4e4e7'} strokeDasharray="4 4" strokeWidth="1" />
            ))}
            {daily.map((day, i) => {
              const usable = chartH - padB - padT;
              const h = day.sales > 0 ? Math.max(6, (day.sales / maxDaily) * usable) : 3;
              const x = i * barW + barW * 0.18;
              const y = chartH - padB - h;
              const label = new Date(`${day.date}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
              return (
                <g key={day.date}>
                  <rect x={x} y={y} width={barW * 0.64} height={h} rx="5"
                    fill={day.sales > 0 ? 'url(#jc-bar)' : (darkMode ? '#3f3f46' : '#e7e5e4')}>
                    <title>{`${label}: ${tk(day.sales)} (${day.orders} orders)`}</title>
                  </rect>
                  {day.sales > 0 && (
                    <text x={x + barW * 0.32} y={y - 5} textAnchor="middle" fontSize="10" fontWeight="700" fill={darkMode ? '#fbbf24' : '#881337'}>
                      {day.sales >= 1000 ? `${Math.round(day.sales / 100) / 10}k` : day.sales}
                    </text>
                  )}
                  {(i % 2 === 0 || daily.length <= 7) && (
                    <text x={x + barW * 0.32} y={chartH - 8} textAnchor="middle" fontSize="10" fill={darkMode ? '#a1a1aa' : '#71717a'}>{label}</text>
                  )}
                </g>
              );
            })}
            <line x1="0" x2={chartW} y1={chartH - padB} y2={chartH - padB} stroke={darkMode ? '#52525b' : '#d4d4d8'} strokeWidth="1.5" />
          </svg>
          {dailyTotal === 0 && (
            <p className="text-sm text-zinc-500 text-center mt-1">No sales in the last 14 days yet. Your first orders will light up this chart.</p>
          )}
        </Panel>

        {/* Order status donut */}
        <Panel title="Order Status" icon={<ShoppingBag size={18} />} accent="linear-gradient(135deg,#134e4a,#14b8a6)" darkMode={darkMode}>
          <div className="flex items-center gap-5">
            <svg viewBox="0 0 160 160" className="w-32 h-32 sm:w-36 sm:h-36 shrink-0" role="img" aria-label="Donut chart of order status">
              <circle cx="80" cy="80" r={radius} fill="none" stroke={darkMode ? '#27272a' : '#f4f4f5'} strokeWidth="20" />
              {donutSegments.filter(s => s.count > 0).map(segment => (
                <circle key={segment.label} cx="80" cy="80" r={radius} fill="none" stroke={segment.color} strokeWidth="20"
                  strokeDasharray={`${Math.max(segment.dash - 2, 0)} ${circumference}`}
                  strokeDashoffset={-segment.offset}
                  transform="rotate(-90 80 80)" strokeLinecap="butt">
                  <title>{`${segment.label}: ${segment.count}`}</title>
                </circle>
              ))}
              <text x="80" y="76" textAnchor="middle" fontSize="30" fontWeight="800" fill={darkMode ? '#ffffff' : '#18181b'}>{num(statusTotal)}</text>
              <text x="80" y="96" textAnchor="middle" fontSize="11" fill={darkMode ? '#a1a1aa' : '#71717a'}>orders</text>
            </svg>
            <ul className="space-y-2.5 text-sm flex-1 min-w-0">
              {statusRows.map(row => (
                <li key={row.label} className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ background: row.color }} />
                    {row.label}
                  </span>
                  <span className="font-extrabold">{num(row.count)}</span>
                </li>
              ))}
            </ul>
          </div>
          {statusTotal === 0 && <p className="text-sm text-zinc-500 mt-3">No orders yet. Status mix will appear here.</p>}
        </Panel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Revenue by payment method */}
        <Panel title="Revenue by Payment Method" icon={<Banknote size={18} />} accent="linear-gradient(135deg,#065f46,#10b981)" darkMode={darkMode}>
          {dashboard.byPaymentMethod.length === 0 && <EmptyState text="No orders yet. Payment income will show here by method." darkMode={darkMode} />}
          <div className="space-y-4">
            {dashboard.byPaymentMethod.map(row => {
              const totalRow = row.collected + row.pending_amount;
              return (
                <div key={row.payment_method}>
                  <div className="flex flex-wrap justify-between gap-2 text-sm">
                    <span className="font-bold">{PAYMENT_LABELS[row.payment_method] || row.payment_method} <span className="text-zinc-500 font-semibold">({row.orders} orders)</span></span>
                    <span className="font-extrabold">{tk(totalRow)}</span>
                  </div>
                  <div className={`mt-1.5 h-3.5 rounded-full overflow-hidden flex ${darkMode ? 'bg-zinc-800' : 'bg-zinc-100'}`}>
                    <div className="h-full" style={{ width: `${(row.collected / maxPayment) * 100}%`, background: 'linear-gradient(90deg,#059669,#34d399)' }} />
                    <div className="h-full" style={{ width: `${(row.pending_amount / maxPayment) * 100}%`, background: 'linear-gradient(90deg,#f59e0b,#fbbf24)' }} />
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 mt-1 text-xs">
                    <span className="text-emerald-600 font-bold">Collected {tk(row.collected)}</span>
                    <span className="text-amber-600 font-bold">Pending {tk(row.pending_amount)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>

        {/* Top products */}
        <Panel title="Top Selling Products" icon={<Trophy size={18} />} accent="linear-gradient(135deg,#b45309,#f59e0b)" darkMode={darkMode}>
          {dashboard.topProducts.length === 0 && <EmptyState text="No sales yet. Best sellers will rank here." darkMode={darkMode} />}
          <div className="space-y-4">
            {dashboard.topProducts.map((row, index) => (
              <div key={`${row.name}-${index}`}>
                <div className="flex justify-between gap-3 text-sm">
                  <span className="font-bold truncate">
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-full text-white text-xs font-extrabold mr-2 align-middle"
                      style={{ background: ['#881337', '#d97706', '#059669', '#0f766e', '#7e22ce'][index % 5] }}>
                      {index + 1}
                    </span>
                    {row.name}
                  </span>
                  <span className="font-extrabold whitespace-nowrap">{num(row.quantity)} sold</span>
                </div>
                <div className={`mt-1.5 h-3 rounded-full overflow-hidden ${darkMode ? 'bg-zinc-800' : 'bg-amber-50'}`}>
                  <div className="h-full rounded-full" style={{ width: `${Math.max(4, (row.quantity / maxTopQty) * 100)}%`, background: 'linear-gradient(90deg,#881337,#d97706)' }} />
                </div>
                <p className="text-xs text-zinc-500 mt-1">Revenue {tk(row.revenue)}</p>
              </div>
            ))}
          </div>
        </Panel>

        {/* Low stock */}
        <Panel title="Low Stock Alert" icon={<AlertTriangle size={18} />} accent="linear-gradient(135deg,#7f1d1d,#ef4444)" darkMode={darkMode}>
          {dashboard.lowStock.length === 0 && (
            <div className={`rounded-xl px-4 py-6 text-center text-sm font-semibold ${darkMode ? 'bg-emerald-950 text-emerald-300' : 'bg-emerald-50 text-emerald-700'}`}>
              <CheckCircle2 size={22} className="mx-auto mb-2" />
              All products have healthy stock.
            </div>
          )}
          <div className="space-y-3">
            {dashboard.lowStock.map(row => (
              <div key={row.id} className={`flex items-center gap-3 rounded-xl border p-3 ${darkMode ? 'border-zinc-800 bg-zinc-800/50' : 'border-rose-100 bg-rose-50/60'}`}>
                {row.image ? (
                  <img src={row.image} alt="" className="w-12 h-12 rounded-lg object-cover shrink-0" />
                ) : (
                  <span className="w-12 h-12 rounded-lg bg-rose-100 text-rose-600 inline-flex items-center justify-center shrink-0"><Package size={20} /></span>
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm truncate">{row.name}</p>
                  <div className={`mt-1.5 h-2 rounded-full overflow-hidden ${darkMode ? 'bg-zinc-700' : 'bg-white'}`}>
                    <div className="h-full rounded-full" style={{
                      width: `${Math.max(6, Math.min(100, (row.stock / 5) * 100))}%`,
                      background: row.stock <= 1 ? '#dc2626' : row.stock <= 3 ? '#f97316' : '#f59e0b',
                    }} />
                  </div>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold whitespace-nowrap ${row.stock <= 1 ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-800'}`}>
                  Stock {row.stock}
                </span>
              </div>
            ))}
          </div>
        </Panel>

        {/* Recent orders */}
        <Panel title="Recent Orders" icon={<ArrowUpRight size={18} />} accent="linear-gradient(135deg,#581c87,#a855f7)" darkMode={darkMode}>
          {dashboard.recentOrders.length === 0 && <EmptyState text="No orders yet. New orders will appear here." darkMode={darkMode} />}
          <div className="space-y-2.5">
            {dashboard.recentOrders.map(order => (
              <button key={order.id} onClick={() => onOpenOrder(order.id)}
                className={`w-full text-left rounded-xl border p-3.5 transition hover:shadow-md ${darkMode ? 'border-zinc-800 bg-zinc-800/50 hover:border-amber-600' : 'border-zinc-200 bg-zinc-50 hover:border-amber-400'}`}>
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-sm">{order.id}</span>
                  <span className="font-extrabold">{tk(order.total)}</span>
                </span>
                <span className="flex flex-wrap items-center justify-between gap-2 mt-1.5">
                  <span className="text-sm text-zinc-500 truncate">{order.customer_name} - {PAYMENT_LABELS[order.payment_method] || order.payment_method}</span>
                  <span className="flex gap-1.5">
                    <Pill label={order.status} />
                    <Pill label={order.payment_status} />
                  </span>
                </span>
                <span className="block text-xs text-zinc-400 mt-1">
                  {new Date(order.created_at.replace(' ', 'T') + (order.created_at.includes('Z') ? '' : 'Z')).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                </span>
              </button>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

// --- Direct image upload field (drag and drop or browse) ---

async function compressImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  } catch {
    bitmap = await createImageBitmap(file).catch(() => null);
  }
  let width = 0;
  let height = 0;
  let source: CanvasImageSource;
  if (bitmap) {
    width = bitmap.width;
    height = bitmap.height;
    source = bitmap;
  } else {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('decode'));
        el.src = url;
      });
      width = img.naturalWidth;
      height = img.naturalHeight;
      source = img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  if (!width || !height) throw new Error('decode');

  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1200, quality: 0.85 },
    { maxDim: 1200, quality: 0.72 },
    { maxDim: 900, quality: 0.68 },
    { maxDim: 700, quality: 0.6 },
  ];
  let best: Blob | null = null;
  for (const attempt of attempts) {
    const scale = Math.min(1, attempt.maxDim / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    let blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', attempt.quality));
    if (!blob || blob.type !== 'image/webp') {
      blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', attempt.quality));
    }
    if (blob) {
      best = blob;
      if (blob.size <= 700 * 1024) break;
    }
  }
  if (bitmap) bitmap.close();
  if (!best) throw new Error('encode');
  return best;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('read'));
    reader.readAsDataURL(blob);
  });
}

export function ImageUploadField({ value, darkMode, onChange, onBusyChange }: {
  value: string;
  darkMode: boolean;
  onChange: (url: string) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState(value);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!busy) setPreview(value);
  }, [value, busy]);

  const setBusyState = (next: boolean) => {
    setBusy(next);
    onBusyChange?.(next);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setStatus('');
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
      setError('Please choose a JPG, PNG or WebP photo.');
      return;
    }
    setBusyState(true);
    setProgress(5);
    setStatus('Preparing photo...');
    try {
      const compressed = await compressImage(file);
      const dataUrl = await blobToDataUrl(compressed);
      setPreview(dataUrl);
      setStatus('Uploading photo...');
      const url = await new Promise<string>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/admin/upload');
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.upload.onprogress = event => {
          if (event.lengthComputable) setProgress(Math.min(95, Math.round((event.loaded / event.total) * 100)));
        };
        xhr.onload = () => {
          try {
            const data = JSON.parse(xhr.responseText || '{}') as { url?: string; error?: string };
            if (xhr.status >= 200 && xhr.status < 300 && data.url) resolve(data.url);
            else reject(new Error(data.error || 'Upload failed. Please try again.'));
          } catch {
            reject(new Error('Upload failed. Please try again.'));
          }
        };
        xhr.onerror = () => reject(new Error('Network problem. Please try again.'));
        xhr.send(JSON.stringify({ dataUrl }));
      });
      setProgress(100);
      onChange(url);
      setPreview(url);
      setStatus('Photo uploaded. Save the product to publish it.');
    } catch (err) {
      const message = err instanceof Error && err.message && err.message !== 'decode' && err.message !== 'canvas' && err.message !== 'encode' && err.message !== 'read'
        ? err.message
        : 'Could not read that photo. Please try a JPG or PNG photo.';
      setError(message);
      setStatus('');
      setPreview(value);
    } finally {
      setBusyState(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="text-sm font-semibold md:col-span-2">
      <span>Product Photo</span>
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload product photo"
        onClick={() => { if (!busy) inputRef.current?.click(); }}
        onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !busy) { e.preventDefault(); inputRef.current?.click(); } }}
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); void handleFile(e.dataTransfer.files?.[0]); }}
        className={`mt-1.5 rounded-2xl border-2 border-dashed p-4 sm:p-5 cursor-pointer transition ${
          dragging
            ? 'border-amber-500 bg-amber-50'
            : darkMode ? 'border-zinc-700 bg-zinc-900 hover:border-amber-600' : 'border-zinc-300 bg-amber-50/50 hover:border-amber-500'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          className="hidden"
          onChange={e => void handleFile(e.target.files?.[0])}
        />
        {preview ? (
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <img src={preview} alt="Product preview" className="w-32 h-32 sm:w-36 sm:h-36 rounded-xl object-cover shadow-md border border-black/10" />
            <div className="text-center sm:text-left font-normal">
              <p className="font-bold inline-flex items-center gap-2">
                {busy ? <Loader2 size={17} className="animate-spin text-amber-600" /> : <CheckCircle2 size={17} className="text-emerald-600" />}
                {busy ? 'Uploading...' : 'Photo ready'}
              </p>
              <p className={`text-xs mt-1 ${darkMode ? 'text-zinc-400' : 'text-zinc-500'}`}>
                Tap here or drop a new photo to change it. Large phone photos are resized automatically.
              </p>
              <div className="flex gap-2 mt-3 justify-center sm:justify-start">
                <button type="button" disabled={busy}
                  onClick={e => { e.stopPropagation(); inputRef.current?.click(); }}
                  className="px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold uppercase tracking-wide disabled:opacity-60">
                  Change Photo
                </button>
                <button type="button" disabled={busy}
                  onClick={e => { e.stopPropagation(); onChange(''); setPreview(''); setStatus(''); setError(''); }}
                  className="px-4 py-2 rounded-full border border-rose-300 text-rose-600 text-xs font-extrabold uppercase tracking-wide inline-flex items-center gap-1 disabled:opacity-60">
                  <Trash2 size={13} /> Remove
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-4 font-normal">
            <span className="mx-auto inline-flex items-center justify-center w-14 h-14 rounded-2xl text-white shadow-md"
              style={{ background: 'linear-gradient(135deg,#881337,#d97706)' }}>
              {busy ? <Loader2 size={26} className="animate-spin" /> : <UploadCloud size={26} />}
            </span>
            <p className="font-extrabold mt-3 inline-flex items-center gap-2 justify-center">
              <ImagePlus size={17} className="text-amber-600" /> Upload product photo
            </p>
            <p className={`text-xs mt-1 ${darkMode ? 'text-zinc-400' : 'text-zinc-500'}`}>
              Tap to choose from your phone or computer, or drag and drop here. JPG, PNG or WebP.
            </p>
          </div>
        )}
        {busy && (
          <div className={`mt-4 h-2.5 rounded-full overflow-hidden ${darkMode ? 'bg-zinc-800' : 'bg-zinc-200'}`}>
            <div className="h-full rounded-full transition-all" style={{ width: `${progress}%`, background: 'linear-gradient(90deg,#881337,#f59e0b)' }} />
          </div>
        )}
      </div>
      {status && !error && <p className="mt-2 text-xs font-bold text-emerald-600">{status}</p>}
      {error && (
        <p className="mt-2 text-xs font-bold text-rose-600 inline-flex items-center gap-1.5">
          <XCircle size={14} /> {error}
        </p>
      )}
    </div>
  );
}

// --- Danger Zone: reset orders/sales or all shop data ---
export type ResetScope = 'orders' | 'all';
export type ResetResult = {
  scope: ResetScope;
  deleted: { orders: number; orderItems: number; products: number; productImages: number };
  settingsReset: boolean;
};

const RESET_OPTIONS: Array<{
  scope: ResetScope; title: string; summary: string; deletes: string[]; keeps: string;
}> = [
  {
    scope: 'orders',
    title: 'Reset Orders & Sales',
    summary: 'Clears sales history so the dashboard starts from zero.',
    deletes: ['All orders', 'All order items', 'Sales, collected and pending figures'],
    keeps: 'Products, product photos and shop settings stay as they are.',
  },
  {
    scope: 'all',
    title: 'Reset All Data',
    summary: 'Empties the whole shop, ready for your real products.',
    deletes: [
      'All orders and order items',
      'All products',
      'All uploaded product photos',
      'Shop settings go back to defaults (WhatsApp/bKash/Nagad 01748460707, delivery charge 0, Savar address)',
    ],
    keeps: 'Your admin password does not change. You will stay logged in with the same password.',
  },
];

export function DangerZone({ darkMode, onResetDone }: {
  darkMode: boolean;
  onResetDone: (result: ResetResult) => void;
}) {
  const [scope, setScope] = useState<ResetScope | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const option = RESET_OPTIONS.find(o => o.scope === scope) || null;
  const canConfirm = !!option && confirmText === 'RESET' && password.length > 0 && !busy;

  const choose = (next: ResetScope) => {
    setScope(next);
    setConfirmText('');
    setPassword('');
    setError('');
    setSuccess('');
  };
  const cancel = () => {
    setScope(null);
    setConfirmText('');
    setPassword('');
    setError('');
  };

  const runReset = async () => {
    if (!option || !canConfirm) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/admin/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: option.scope, confirm: confirmText, password }),
      });
      const data = await res.json().catch(() => null);
      setPassword('');
      if (!res.ok || !data || !data.ok) {
        setError(
          res.status === 401 ? 'Wrong admin password. Nothing was deleted.'
            : res.status === 429 ? 'Too many attempts. Please try again later.'
              : 'Reset failed. Nothing was deleted. Please try again.',
        );
        return;
      }
      const d = data.deleted || { orders: 0, orderItems: 0, products: 0, productImages: 0 };
      setSuccess(
        option.scope === 'all'
          ? `All data reset. Deleted ${num(d.orders)} orders, ${num(d.products)} products and ${num(d.productImages)} uploaded photos. Settings are back to defaults. The shop is empty and ready for your real products.`
          : `Orders and sales reset. Deleted ${num(d.orders)} orders. Products, photos and settings were kept.`,
      );
      setScope(null);
      setConfirmText('');
      onResetDone({ scope: option.scope, deleted: d, settingsReset: !!data.settingsReset });
    } catch {
      setPassword('');
      setError('Reset failed. Nothing was deleted. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const inputCls = `mt-1 w-full px-3 py-2.5 border rounded-lg font-normal ${darkMode ? 'border-red-900 bg-zinc-900' : 'border-red-300 bg-white'}`;

  return (
    <section className={`mt-10 max-w-3xl rounded-2xl border-2 shadow-sm p-5 ${darkMode ? 'border-red-900 bg-red-950/30' : 'border-red-300 bg-red-50'}`}>
      <h3 className="flex items-center gap-2.5 font-serif font-bold text-lg text-red-700 dark:text-red-400">
        <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-white shadow-sm bg-gradient-to-br from-red-500 to-rose-700">
          <AlertTriangle size={18} />
        </span>
        Danger Zone - Reset Data
      </h3>
      <p className={`text-sm mt-2 ${darkMode ? 'text-zinc-300' : 'text-zinc-600'}`}>
        Use this to clear test orders or start the shop fresh. Deleted data cannot be recovered.
        Your admin password is never changed by a reset.
      </p>

      {success && (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 text-sm font-semibold px-4 py-3">
          <CheckCircle2 size={18} className="shrink-0 mt-0.5" /> {success}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5">
        {RESET_OPTIONS.map(o => (
          <div
            key={o.scope}
            className={`rounded-xl border p-4 ${darkMode ? 'border-red-900 bg-zinc-900' : 'border-red-200 bg-white'} ${scope === o.scope ? 'ring-2 ring-red-500' : ''}`}
          >
            <h4 className="font-bold">{o.title}</h4>
            <p className={`text-sm mt-1 ${darkMode ? 'text-zinc-400' : 'text-zinc-500'}`}>{o.summary}</p>
            <button
              type="button"
              onClick={() => choose(o.scope)}
              className="mt-3 inline-flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white font-bold px-4 py-2.5 rounded-lg text-sm uppercase tracking-wider"
            >
              <Trash2 size={16} /> {o.title}
            </button>
          </div>
        ))}
      </div>

      {option && (
        <div className={`mt-5 rounded-xl border-2 border-red-500 p-4 ${darkMode ? 'bg-zinc-900' : 'bg-white'}`}>
          <h4 className="font-bold text-red-700 dark:text-red-400">Confirm: {option.title}</h4>
          <p className="text-sm mt-2 font-semibold">This will permanently delete:</p>
          <ul className="text-sm mt-1 space-y-1 list-disc pl-5">
            {option.deletes.map(item => <li key={item}>{item}</li>)}
          </ul>
          <p className={`text-sm mt-2 ${darkMode ? 'text-zinc-400' : 'text-zinc-500'}`}>{option.keeps}</p>
          <p className="text-sm mt-2 font-bold text-red-700 dark:text-red-400">This cannot be undone.</p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
            <label className="text-sm font-semibold">
              Type RESET to confirm
              <input
                value={confirmText}
                onChange={e => setConfirmText(e.target.value)}
                placeholder="RESET"
                autoComplete="off"
                className={inputCls}
              />
            </label>
            <label className="text-sm font-semibold">
              Enter your admin password
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Admin password"
                autoComplete="current-password"
                className={inputCls}
              />
            </label>
          </div>

          {error && <p className="text-sm font-bold text-red-600 mt-3">{error}</p>}

          <div className="flex flex-wrap gap-3 mt-5">
            <button
              type="button"
              disabled={!canConfirm}
              onClick={runReset}
              className="inline-flex items-center gap-2 bg-red-600 hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold px-5 py-3 rounded-lg text-sm uppercase tracking-wider"
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
              {busy ? 'Resetting...' : `Yes, ${option.title}`}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={cancel}
              className={`font-bold px-5 py-3 rounded-lg text-sm uppercase tracking-wider border ${darkMode ? 'border-zinc-700' : 'border-zinc-300'}`}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
