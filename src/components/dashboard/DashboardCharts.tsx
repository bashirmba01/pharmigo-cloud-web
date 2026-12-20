import React, { useMemo, useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { formatMoney, isRevenueSale } from '../../utils/money.ts';
import { analyzeBatchExpiry, parseExpiryDate } from '../../utils/fefo.ts';
import { EXPIRY_BUCKETS, classifyExpiryDays } from '../../utils/expiryBuckets.ts';
import { SaleInvoice, MedicineBatch, CustomerLedgerEntry, StoreSettings } from '../../types/pharmacy.ts';
import { BarChart3, CalendarClock, Wallet, Trophy } from 'lucide-react';

// Round 8 design polish: lightweight inline-SVG analytics from REAL db records.
// No chart library, no fabricated data — every number below is computed from
// the sales / batches / ledger props passed in by DashboardOverview.

const pktDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });

export const last7PktDays = (): { key: string; label: string }[] => {
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const out: { key: string; label: string }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    out.push({
      key: d.toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }),
      label: i === 0 ? 'Aaj' : dayNames[d.getDay()]
    });
  }
  return out;
};

export const dailyTotals7 = (rows: { at: string; amount: number }[]): number[] => {
  const days = last7PktDays();
  const map = new Map(days.map(d => [d.key, 0]));
  for (const r of rows) {
    const k = pktDay(r.at);
    if (map.has(k)) map.set(k, (map.get(k) || 0) + r.amount);
  }
  return days.map(d => map.get(d.key) || 0);
};

// --- Sparkline (KPI cards) ---
export const Sparkline: React.FC<{ values: number[]; stroke?: string; height?: number }> = ({
  values, stroke = 'var(--chart-line)', height = 30
}) => {
  const w = 120;
  const h = height;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => ({
    x: values.length <= 1 ? w / 2 : (i / (values.length - 1)) * (w - 4) + 2,
    y: h - 3 - (v / max) * (h - 8)
  }));
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const area = `${line} L ${pts[pts.length - 1]?.x ?? w} ${h} L ${pts[0]?.x ?? 0} ${h} Z`;
  const flat = values.every(v => v === 0);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" style={{ height }} aria-hidden="true">
      {!flat && <path d={area} fill={stroke} opacity="0.14" />}
      <path d={line} fill="none" stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
      {pts.length > 0 && <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r="2.4" fill={stroke} />}
    </svg>
  );
};

// --- Mini bars (expiry buckets inside KPI card) ---
export const MiniBars: React.FC<{ values: number[]; colors: string[]; height?: number }> = ({
  values, colors, height = 30
}) => {
  const max = Math.max(...values, 1);
  return (
    <div className="flex items-end gap-1 w-full" style={{ height }} aria-hidden="true">
      {values.map((v, i) => (
        <div
          key={i}
          className="flex-1 rounded-t-sm transition-all duration-500"
          style={{ height: `${Math.max(8, (v / max) * 100)}%`, background: colors[i % colors.length], opacity: v === 0 ? 0.25 : 1 }}
        />
      ))}
    </div>
  );
};

const ChartCard: React.FC<{
  title: string; icon: React.ReactNode; children: React.ReactNode; empty?: boolean; emptyText: string;
}> = ({ title, icon, children, empty, emptyText }) => (
  <div className="chart-card rounded-3xl border p-4 sm:p-5">
    <div className="flex items-center gap-2 mb-3">
      <span className="text-emerald-600 dark:text-emerald-400">{icon}</span>
      <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">{title}</h4>
    </div>
    {empty ? (
      <div className="flex items-center justify-center h-[150px] text-xs text-slate-500 dark:text-slate-400 font-semibold text-center px-4">{emptyText}</div>
    ) : children}
  </div>
);

// Nice-number axis: 4-5 ticks computed from the data max so the y-axis
// autoscales instead of clipping/flattening against a fixed scale.
export const niceTicks = (maxVal: number, targetTicks = 4): { axisMax: number; ticks: number[] } => {
  if (!isFinite(maxVal) || maxVal <= 0) return { axisMax: 1, ticks: [0, 1] };
  const rawStep = maxVal / targetTicks;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const axisMax = Math.ceil(maxVal / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= axisMax + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return { axisMax, ticks };
};

const compactAxisMoney = (v: number, settings: StoreSettings): string => {
  const code = settings.currencyCode || 'PKR';
  const prefix = code === 'PKR' ? 'Rs ' : `${code} `;
  const num = v >= 1000000 ? `${trimNum(v / 1000000)}M` : v >= 1000 ? `${trimNum(v / 1000)}k` : `${Math.round(v)}`;
  return `${prefix}${num}`;
};
const trimNum = (n: number) => (Math.round(n * 10) / 10).toString().replace(/\.0$/, '');

// --- 7-day sales area/bar chart ---
export const Sales7DayChart: React.FC<{ sales: SaleInvoice[]; settings: StoreSettings; privacyMode: boolean }> = ({
  sales, settings, privacyMode
}) => {
  const { tr4 } = useLanguage();
  const [mode, setMode] = useState<'area' | 'bars'>('area');
  const [hover, setHover] = useState<number | null>(null);
  const days = useMemo(() => last7PktDays(), []);
  const values = useMemo(
    () => dailyTotals7(sales.filter(s => isRevenueSale(s)).map(s => ({ at: s.soldAt, amount: s.totalAmount || 0 }))),
    [sales]
  );
  const total = values.reduce((a, b) => a + b, 0);
  const { axisMax: max, ticks } = niceTicks(Math.max(...values, 0));
  const W = 560, H = 170, padX = 8, padLeft = 54, padTop = 14, padBot = 24;
  const plotW = W - padLeft - padX;
  const pts = values.map((v, i) => ({
    x: padLeft + (i / 6) * plotW,
    y: H - padBot - (v / max) * (H - padTop - padBot)
  }));
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const area = `${line} L ${pts[6].x} ${H - padBot} L ${pts[0].x} ${H - padBot} Z`;
  const barW = plotW / 7;

  return (
    <ChartCard
      title={tr4('7-Day Sales', '7 دن کی سیل', 'د ۷ ورځو پلور', 'مبيعات 7 أيام')}
      icon={<BarChart3 className="w-4 h-4" />}
      empty={total === 0}
      emptyText={tr4('No sales in the last 7 days yet.', 'پچھلے 7 دن میں کوئی سیل نہیں۔', 'په تېرو ۷ ورځو کې پلور نشته.', 'لا مبيعات في آخر 7 أيام.')}
    >
      <div className="flex items-center justify-between mb-1">
        <div className="text-lg font-black text-white kpi-value">
          <span dir="ltr" className="tabular-nums">{privacyMode ? '••••••' : formatMoney(total, settings)}</span>
          <span className="ms-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">{tr4('last 7 days', 'پچھلے 7 دن', 'تېرې ۷ ورځې', 'آخر 7 أيام')}</span>
        </div>
        <div className="flex rounded-lg overflow-hidden border border-slate-700 text-[10px] font-black">
          {(['area', 'bars'] as const).map(m => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`px-2.5 py-1 cursor-pointer transition-colors ${mode === m ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
            >
              {m === 'area' ? 'Area' : 'Bars'}
            </button>
          ))}
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="7 day sales chart">
        <defs>
          <linearGradient id="sales7fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-line)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--chart-line)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {ticks.map(tv => {
          const y = H - padBot - (tv / max) * (H - padTop - padBot);
          return (
            <g key={tv}>
              <line x1={padLeft} x2={W - padX} y1={y} y2={y} stroke="var(--chart-grid)" strokeDasharray="3 4" />
              <text x={padLeft - 6} y={y + 3} textAnchor="end" fontSize="9" fill="var(--chart-label)" fontWeight="700">
                {privacyMode ? '•••' : compactAxisMoney(tv, settings)}
              </text>
            </g>
          );
        })}
        {mode === 'area' ? (
          <>
            <path d={area} fill="url(#sales7fill)" className="chart-fade" />
            <path d={line} fill="none" stroke="var(--chart-line)" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" className="chart-draw" />
          </>
        ) : (
          values.map((v, i) => {
            const bh = (v / max) * (H - padTop - padBot);
            return (
              <rect
                key={i}
                x={pts[i].x - barW * 0.32}
                y={H - padBot - bh}
                width={barW * 0.64}
                height={Math.max(bh, v > 0 ? 3 : 0)}
                rx="4"
                fill={i === 6 ? '#d4af37' : '#059669'}
                className="chart-fade"
              />
            );
          })
        )}
        {pts.map((p, i) => (
          <g key={i}>
            <circle
              cx={p.x} cy={p.y} r={hover === i ? 5 : 3}
              fill="var(--chart-dot-fill)" stroke="var(--chart-line)" strokeWidth="2"
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
              style={{ cursor: 'pointer' }}
            />
            <text x={p.x} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--chart-label)" fontWeight="700">{days[i].label}</text>
            {hover === i && (
              <text x={p.x} y={Math.max(12, p.y - 10)} textAnchor="middle" fontSize="11" fill="var(--chart-value)" fontWeight="800">
                {privacyMode ? '••••' : formatMoney(values[i], settings)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </ChartCard>
  );
};

// --- Expiry timeline buckets ---
// Round 15 (D6): classification comes from utils/expiryBuckets (single
// source shared with the donut + Reports forecast).
export const expiryBuckets = (batches: MedicineBatch[]) => {
  const daysOf = (b: MedicineBatch) =>
    b.daysUntilExpiry ?? analyzeBatchExpiry(b.expiryDate).daysLeft;
  return EXPIRY_BUCKETS.map(def => {
    const rows = batches.filter(b => b.stockQty > 0 && classifyExpiryDays(daysOf(b)) === def.key);
    return {
      ...def,
      batches: rows.length,
      value: rows.reduce((s, b) => s + b.salePrice * b.stockQty, 0)
    };
  });
};

// Next-180-days expiry grouped by calendar month (plus an Expired segment),
// for the date-bucket timeline strip under the bucket bars.
export const expiryMonthlyTimeline = (batches: MedicineBatch[]) => {
  const now = new Date();
  const months: { key: string; label: string; batches: number; value: number; expired?: boolean }[] = [
    { key: 'expired', label: 'Expired', batches: 0, value: 0, expired: true }
  ];
  for (let i = 0; i < 6; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    months.push({
      key: `${d.getFullYear()}-${d.getMonth()}`,
      label: d.toLocaleDateString('en-GB', { month: 'short' }),
      batches: 0,
      value: 0
    });
  }
  const horizon = new Date(now.getFullYear(), now.getMonth() + 6, 1).getTime();
  for (const b of batches) {
    if (!(b.stockQty > 0)) continue;
    const expDate = parseExpiryDate(b.expiryDate);
    if (!expDate) continue;
    const exp = expDate.getTime();
    const val = (Number(b.salePrice) || 0) * b.stockQty;
    if (exp <= now.getTime()) {
      months[0].batches += 1;
      months[0].value += val;
    } else if (exp < horizon) {
      const d = new Date(exp);
      const seg = months.find(m => m.key === `${d.getFullYear()}-${d.getMonth()}`);
      if (seg) {
        seg.batches += 1;
        seg.value += val;
      }
    }
  }
  return months;
};

export const ExpiryTimeline: React.FC<{ batches: MedicineBatch[]; settings: StoreSettings; privacyMode: boolean }> = ({
  batches, settings, privacyMode
}) => {
  const { tr4 } = useLanguage();
  const buckets = useMemo(() => expiryBuckets(batches), [batches]);
  const monthly = useMemo(() => expiryMonthlyTimeline(batches), [batches]);
  const max = Math.max(...buckets.map(b => b.batches), 1);
  const monthMax = Math.max(...monthly.map(m => m.batches), 1);
  const totalBatches = buckets.reduce((s, b) => s + b.batches, 0);
  return (
    <ChartCard
      title={tr4('Expiry Timeline', 'ایکسپائری ٹائم لائن', 'د ختمېدو مهالوېش', 'الجدول الزمني للصلاحية')}
      icon={<CalendarClock className="w-4 h-4" />}
      empty={totalBatches === 0}
      emptyText={tr4('No stock batches yet.', 'ابھی کوئی اسٹاک بیچ نہیں۔', 'تر اوسه زېرمه نشته.', 'لا توجد دفعات مخزون بعد.')}
    >
      <div className="space-y-2.5 pt-1">
        {buckets.map(b => (
          <div key={b.key} className="flex items-center gap-2 text-[11px]">
            <span className="w-14 shrink-0 font-black text-slate-700 dark:text-slate-300">{b.label}</span>
            <div className="flex-1 h-4 rounded-md bg-slate-800/80 overflow-hidden">
              <div
                className="h-full rounded-md chart-bar-grow"
                style={{ width: `${Math.max(b.batches > 0 ? 4 : 0, (b.batches / max) * 100)}%`, background: `linear-gradient(90deg, ${b.color}99, ${b.color})` }}
              />
            </div>
            <span className="w-20 shrink-0 text-end font-bold text-slate-700 dark:text-slate-300 tabular-nums">
              {b.batches} {tr4('batches', 'بیچ', 'بیچونه', 'دفعات')}
            </span>
            <span dir="ltr" className="hidden sm:block w-24 shrink-0 text-end text-slate-500 dark:text-slate-400 tabular-nums">
              {privacyMode ? '••••' : formatMoney(b.value, settings)}
            </span>
          </div>
        ))}
      </div>

      {/* Date-bucket timeline: next 180 days by month, expired highlighted */}
      <div className="mt-4 pt-3 border-t border-slate-800/70">
        <div className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
          {tr4('Next 180 Days by Month', 'اگلے 180 دن ماہ بہ ماہ', 'راتلونکې ۱۸۰ ورځې میاشت په میاشت', 'الـ180 يوماً القادمة شهرياً')}
        </div>
        <div className="flex items-end gap-1.5" dir="ltr">
          {monthly.map(m => (
            <div key={m.key} className="flex-1 flex flex-col items-center gap-1 min-w-0">
              <span className={`text-[10px] font-black tabular-nums ${m.expired && m.batches > 0 ? 'text-rose-400' : 'text-slate-600 dark:text-slate-300'}`}>
                {m.batches}
              </span>
              <div
                className="w-full rounded-t-md chart-bar-grow"
                title={`${m.label}: ${m.batches} ${tr4('batches', 'بیچ', 'بیچونه', 'دفعات')} • ${privacyMode ? '••••' : formatMoney(m.value, settings)}`}
                style={{
                  height: `${Math.max(m.batches > 0 ? 8 : 3, (m.batches / monthMax) * 44)}px`,
                  background: m.expired
                    ? 'linear-gradient(180deg,#e11d48,#e11d4888)'
                    : 'linear-gradient(180deg,#059669,#05966988)',
                  opacity: m.batches === 0 ? 0.3 : 1
                }}
              />
              <span className={`text-[9px] font-black uppercase ${m.expired && m.batches > 0 ? 'text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>
                {m.expired ? tr4('Exp.', 'ایکسپائر', 'ختم', 'منتهي') : m.label}
              </span>
              <span dir="ltr" className="text-[9px] text-slate-500 dark:text-slate-400 tabular-nums truncate w-full text-center">
                {privacyMode ? '••••' : formatMoney(m.value, settings)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </ChartCard>
  );
};

// --- Khata ageing (FIFO: payments consume oldest credit first) ---
// Reconciled per customer against Customer.currentDue (the dashboard's Total
// Khata Due source): dues with no matching open ledger debit (opening
// balances, manual adjustments, imported customers) land in an "Opening"
// bucket instead of vanishing, and ledger overhang beyond currentDue is
// trimmed newest-first. Ageing total therefore always equals total khata due.
export const khataAgeing = (
  entries: CustomerLedgerEntry[],
  customers: { id: string; currentDue: number }[] = []
) => {
  const buckets = [
    { key: 'a7', label: '0-7d', color: '#059669', max: 7 },
    { key: 'a30', label: '8-30d', color: '#65a30d', max: 30 },
    { key: 'a60', label: '31-60d', color: '#d97706', max: 60 },
    { key: 'a90', label: '60d+', color: '#e11d48', max: Infinity },
    { key: 'opening', label: 'Opening', color: '#64748b', max: Infinity }
  ];
  const amounts = buckets.map(() => 0);
  const entryTime = (e: CustomerLedgerEntry): number => {
    const raw = e.date || (e as any).createdAt || (e as any).soldAt;
    const t = new Date(raw).getTime();
    return isFinite(t) ? t : NaN;
  };
  const knownCustomerIds = customers && customers.length > 0 ? new Set(customers.map(c => c.id)) : null;
  const byCustomer = new Map<string, CustomerLedgerEntry[]>();
  for (const e of entries || []) {
    if (!e || !e.customerId) continue;
    if (knownCustomerIds && !knownCustomerIds.has(e.customerId)) continue;
    const list = byCustomer.get(e.customerId) || [];
    list.push(e);
    byCustomer.set(e.customerId, list);
  }
  const dueByCustomer = new Map<string, number>();
  for (const c of customers || []) {
    if (c && c.id) dueByCustomer.set(c.id, Math.max(0, Number(c.currentDue) || 0));
  }
  const customerIds = knownCustomerIds ? new Set<string>(dueByCustomer.keys()) : new Set<string>([...byCustomer.keys(), ...dueByCustomer.keys()]);
  const now = Date.now();
  for (const customerId of customerIds) {
    const sorted = [...(byCustomer.get(customerId) || [])].sort((a, b) => {
      const ta = entryTime(a), tb = entryTime(b);
      return (isNaN(ta) ? 0 : ta) - (isNaN(tb) ? 0 : tb);
    });
    const openDebits: { date: number; remaining: number }[] = [];
    for (const e of sorted) {
      const debit = Number(e.debit) || 0;
      if (debit > 0) openDebits.push({ date: entryTime(e), remaining: debit });
      let creditLeft = Number(e.credit) || 0;
      while (creditLeft > 0 && openDebits.length > 0) {
        const first = openDebits[0];
        const take = Math.min(first.remaining, creditLeft);
        first.remaining -= take;
        creditLeft -= take;
        if (first.remaining <= 0.001) openDebits.shift();
      }
    }
    // Reconcile FIFO open total with the customer's recorded due.
    if (dueByCustomer.has(customerId)) {
      const target = dueByCustomer.get(customerId)!;
      let openTotal = openDebits.reduce((s, d) => s + d.remaining, 0);
      if (openTotal > target) {
        // Trim newest debits first (payments recorded on the customer
        // record but not yet mirrored as ledger credits).
        let excess = openTotal - target;
        for (let i = openDebits.length - 1; i >= 0 && excess > 0; i--) {
          const take = Math.min(openDebits[i].remaining, excess);
          openDebits[i].remaining -= take;
          excess -= take;
        }
        openTotal = target;
      } else if (target > openTotal) {
        // Undated opening balance: due exists without ledger debits.
        openDebits.push({ date: NaN, remaining: target - openTotal });
      }
    }
    for (const d of openDebits) {
      if (d.remaining <= 0.001) continue;
      if (isNaN(d.date)) {
        amounts[buckets.length - 1] += d.remaining;
        continue;
      }
      const entryKey = pktDay(new Date(d.date).toISOString());
      const todayKey = pktDay(new Date(now).toISOString());
      const ageDays = Math.max(0, Math.round((Date.parse(todayKey) - Date.parse(entryKey)) / 86400000));
      const idx = buckets.findIndex(b => b.key !== 'opening' && ageDays <= b.max);
      amounts[idx === -1 ? 3 : idx] += d.remaining;
    }
  }
  return buckets
    .map((b, i) => ({ ...b, amount: Math.round(amounts[i] * 100) / 100 }))
    .filter(b => b.key !== 'opening' || b.amount > 0);
};

export const KhataAgeing: React.FC<{
  entries: CustomerLedgerEntry[];
  customers?: { id: string; currentDue: number }[];
  settings: StoreSettings;
  privacyMode: boolean;
}> = ({ entries, customers = [], settings, privacyMode }) => {
  const { tr4 } = useLanguage();
  const buckets = useMemo(() => khataAgeing(entries, customers), [entries, customers]);
  const total = buckets.reduce((s, b) => s + b.amount, 0);
  const max = Math.max(...buckets.map(b => b.amount), 1);
  return (
    <ChartCard
      title={tr4('Khata Ageing', 'کھاتہ عمر', 'د کھاتې عمر', 'أعمار الذمم')}
      icon={<Wallet className="w-4 h-4" />}
      empty={total === 0}
      emptyText={tr4('No outstanding khata balance.', 'کوئی بقایا کھاتہ نہیں۔', 'پاتې کھاتہ نشته.', 'لا توجد أرصدة ذمم مستحقة.')}
    >
      <div className="flex items-end gap-3 h-[118px] pt-2 px-1">
        {buckets.map(b => (
          <div key={b.key} className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full">
            <span dir="ltr" className="text-[10px] font-black text-slate-700 dark:text-slate-300 tabular-nums">
              {privacyMode ? '••••' : formatMoney(b.amount, settings)}
            </span>
            <div
              className="w-full max-w-[52px] rounded-t-lg chart-bar-grow"
              style={{ height: `${Math.max(b.amount > 0 ? 6 : 2, (b.amount / max) * 78)}%`, background: `linear-gradient(180deg, ${b.color}, ${b.color}88)` }}
            />
            <span className="text-[10px] font-black text-slate-500 dark:text-slate-400">
              {b.key === 'opening' ? tr4('Opening', 'ابتدائی', 'لومړنی', 'افتتاحي') : b.label}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
        {tr4('Oldest unpaid credit first (FIFO)', 'سب سے پرانا ادھار پہلے (FIFO)', 'تر ټولو زوړ پور لومړی (FIFO)', 'الأقدم أولاً (FIFO)')}
        {' • '}
        {tr4('Total due', 'کل بقایا', 'ټول پاتې', 'إجمالي المستحق')}:{' '}
        <span dir="ltr" className="tabular-nums font-black text-slate-700 dark:text-slate-300">
          {privacyMode ? '••••' : formatMoney(total, settings)}
        </span>
      </div>
    </ChartCard>
  );
};

// --- Top-selling medicines bars ---
export const TopMedicinesBars: React.FC<{
  items: { name: string; unitsSold: number; revenue: number }[];
  settings: StoreSettings;
  privacyMode: boolean;
}> = ({ items, settings, privacyMode }) => {
  const { tr4 } = useLanguage();
  const max = Math.max(...items.map(i => i.revenue), 1);
  return (
    <ChartCard
      title={tr4('Top-Selling Medicines', 'سب سے زیادہ بکنے والی ادویات', 'تر ټولو پلورل شوي درمل', 'الأدوية الأكثر مبيعاً')}
      icon={<Trophy className="w-4 h-4" />}
      empty={items.length === 0}
      emptyText={tr4('No medicine sales recorded yet.', 'ابھی کوئی دوا فروخت نہیں ہوئی۔', 'تر اوسه درمل نه دي پلورل شوي.', 'لا مبيعات أدوية مسجلة بعد.')}
    >
      <div className="space-y-2.5 pt-1">
        {items.map((item, i) => (
          <div key={`${item.name}-${i}`} className="text-[11px]">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                <span className="text-amber-600 dark:text-amber-400 font-black me-1">#{i + 1}</span>{item.name}
              </span>
              <span className="shrink-0 text-slate-500 dark:text-slate-400 tabular-nums">
                {item.unitsSold} {tr4('units', 'یونٹ', 'یونټونه', 'وحدة')} • <span dir="ltr">{privacyMode ? '••••' : formatMoney(item.revenue, settings)}</span>
              </span>
            </div>
            <div className="h-3 rounded-md bg-slate-800/80 overflow-hidden">
              <div
                className="h-full rounded-md chart-bar-grow"
                style={{
                  width: `${Math.max(3, (item.revenue / max) * 100)}%`,
                  background: i === 0 ? 'linear-gradient(90deg,#b45309,#d4af37)' : 'linear-gradient(90deg,#065f46,#059669)'
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </ChartCard>
  );
};
