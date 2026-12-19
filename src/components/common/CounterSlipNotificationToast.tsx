import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { AgencyNotification, SaleInvoice } from '../../types/pharmacy.ts';
import { db } from '../../services/db.ts';
import { formatMoney } from '../../utils/money.ts';
import { sound } from '../../services/soundService.ts';
import { Ticket, Banknote, X, User, Sparkles } from 'lucide-react';

interface CounterSlipToastProps {
  agencyId?: string;
  onCollectCash?: (invoiceId?: string, tokenNo?: string) => void;
}

export const CounterSlipNotificationToast: React.FC<CounterSlipToastProps> = ({
  agencyId,
  onCollectCash
}) => {
  const { user, selectedAgencyId } = useAuth();
  const effectiveAgencyId = agencyId || (user?.portalType === 'admin' ? (selectedAgencyId || 'central') : (user?.agencyId || 'central'));

  const [activeToast, setActiveToast] = useState<{
    notif: AgencyNotification;
    tokenInvoice?: SaleInvoice;
  } | null>(null);

  const isCounterStation = Boolean(
    user?.portalType === 'cashier' ||
    user?.employeeRole === 'Dispenser' ||
    (user?.role as string) === 'dispenser' ||
    (user?.role as string) === 'counter_sales'
  );

  const showNotification = useCallback((notif: AgencyNotification, tokenInvoice?: SaleInvoice) => {
    // Never show incoming counter bill toast to the counter station itself if strictly in cashier/dispenser portal
    if (isCounterStation) return;

    // Strict Branch Isolation: Only notify if the counter slip belongs to this active portal's branch
    const targetAg = (effectiveAgencyId || user?.agencyId || 'central').toLowerCase().trim();
    const notifAg = (notif.agencyId || 'central').toLowerCase().trim();
    const isCentralMatch = (targetAg === 'central' || targetAg === 'hq' || targetAg === 'main') &&
                           (notifAg === 'central' || notifAg === 'hq' || notifAg === 'main');
    const isExactMatch = notifAg === targetAg || notifAg.replace(/[-_\s]/g, '') === targetAg.replace(/[-_\s]/g, '');

    if (!isCentralMatch && !isExactMatch) {
      return; // Ignore notifications from other branches!
    }
    setActiveToast({ notif, tokenInvoice });
    sound.playNotificationChime();
  }, [effectiveAgencyId, isCounterStation]);

  useEffect(() => {
    // 1. Listen for custom event inside same window / app instance
    const handleCustomEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{ notif: AgencyNotification; tokenInvoice?: SaleInvoice }>;
      if (customEvent.detail?.notif) {
        showNotification(customEvent.detail.notif, customEvent.detail.tokenInvoice);
      }
    };

    // 2. Listen for cross-tab BroadcastChannel (instant 0ms messaging)
    const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('pharmigo_realtime_queue') : null;
    if (bc) {
      bc.onmessage = (e) => {
        if (e.data?.notif) {
          showNotification(e.data.notif, e.data.tokenInvoice);
        }
      };
    }

    // 3. Listen for cross-tab storage changes (fallback)
    const handleStorageEvent = (e: StorageEvent) => {
      if (e.key === 'pharmigo_last_counter_slip' && e.newValue) {
        try {
          const data = JSON.parse(e.newValue);
          if (data.notif) {
            showNotification(data.notif, data.tokenInvoice);
          }
        } catch {
          // ignore parse error
        }
      }
    };

    window.addEventListener('pharmigo_counter_slip_created', handleCustomEvent);
    window.addEventListener('storage', handleStorageEvent);

    return () => {
      window.removeEventListener('pharmigo_counter_slip_created', handleCustomEvent);
      window.removeEventListener('storage', handleStorageEvent);
      bc?.close();
    };
  }, [showNotification]);

  // Auto-dismiss after 12 seconds
  useEffect(() => {
    if (!activeToast) return;
    const timer = setTimeout(() => {
      setActiveToast(null);
    }, 12000);
    return () => clearTimeout(timer);
  }, [activeToast]);

  if (!activeToast) return null;

  const { notif, tokenInvoice } = activeToast;
  const tokenNo = notif.tokenNo || tokenInvoice?.tokenNo || '#TOKEN';
  const counterName = notif.counterName || notif.counterNo || tokenInvoice?.counterNo || 'Counter';
  const amount = notif.amount ?? tokenInvoice?.totalAmount ?? 0;
  const customerName = notif.customerName || tokenInvoice?.customerName || 'Walk-in Customer';
  const itemCount = tokenInvoice?.items?.length || 0;
  const settings = db.getSettings();

  const handleCollect = () => {
    db.markAgencyNotificationRead(notif.id);
    const invoiceId = notif.invoiceId || tokenInvoice?.id;
    try {
      window.dispatchEvent(new CustomEvent('pharmigo_open_token_collect', { 
        detail: { invoiceId, tokenNo, notif, tokenInvoice } 
      }));
    } catch {}
    if (onCollectCash) {
      onCollectCash(invoiceId, tokenNo);
    }
    setActiveToast(null);
  };

  const handleDismiss = () => {
    db.markAgencyNotificationRead(notif.id);
    setActiveToast(null);
  };

  return (
    <aside aria-label="Real-time Counter Bill Notification" className="fixed top-4 right-4 sm:top-5 sm:right-6 z-50 max-w-md w-[calc(100vw-2rem)] sm:w-96 animate-slide-down-bounce">
      <div className="preserve-dark rounded-2xl bg-slate-950/95 backdrop-blur-xl border-2 border-amber-400 shadow-[0_20px_60px_-15px_rgba(245,158,11,0.45)] text-white p-4 overflow-hidden relative group">
        {/* Animated Glow Top Accent Bar */}
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-400 via-emerald-400 to-amber-500 animate-gradient-shift" />

        {/* Ambient Corner Flare */}
        <div className="absolute -top-10 -right-10 w-24 h-24 bg-amber-500/20 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute -bottom-10 -left-10 w-24 h-24 bg-emerald-500/20 rounded-full blur-2xl pointer-events-none" />

        {/* Header Row */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <span className="relative flex h-3 w-3 flex-shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
            </span>
            <div className="flex items-center gap-1.5 text-amber-400 font-black text-xs uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 animate-spin" style={{ animationDuration: '4s' }} />
              <span>New Counter Slip Issued</span>
            </div>
          </div>

          <button
            onClick={handleDismiss}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
            title="Close notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="mt-3 space-y-2.5">
          {/* Counter Name & Token Badge */}
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-slate-300 flex items-center gap-1.5 flex-wrap">
              {notif.agencyName && (
                <span className="px-2 py-0.5 rounded-md bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 font-bold text-[10px]">
                  🏢 {notif.agencyName}
                </span>
              )}
              <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-200 font-mono text-[11px]">
                📍 {counterName}
              </span>
            </div>
            <div className="px-2.5 py-0.5 rounded-lg bg-amber-500 text-slate-950 font-mono font-black text-xs shadow-sm flex items-center gap-1 animate-pulse">
              <Ticket className="w-3 h-3" />
              <span>{tokenNo}</span>
            </div>
          </div>

          {/* Customer & Amount Row */}
          <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-white flex items-center gap-1">
                <User className="w-3 h-3 text-slate-400" />
                <span>{customerName}</span>
              </div>
              <div className="text-[11px] text-slate-400">
                {itemCount > 0 ? `${itemCount} medicines in bill` : 'Counter walk-in slip'}
              </div>
            </div>

            <div className="text-end">
              <div className="text-[10px] uppercase font-bold text-slate-400">Bill Amount</div>
              <div className="text-lg font-black font-mono text-emerald-400">
                {formatMoney(amount, settings)}
              </div>
            </div>
          </div>

          {/* Prompt in Urdu / English */}
          <div className="text-[11px] text-amber-300/90 font-medium text-center">
            کسٹمر کاؤنٹر پر بل بن گیا ہے، برائے مہربانی کیش وصول کریں
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 pt-1">
            <button
              onClick={handleCollect}
              className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/30 flex items-center justify-center gap-2 transition-all hover:scale-[1.02] active:scale-95 cursor-pointer"
            >
              <Banknote className="w-4 h-4 stroke-[2.5]" />
              <span>Collect Cash Now / نقد وصول کریں</span>
            </button>

            <button
              onClick={handleDismiss}
              className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white font-bold text-xs transition-colors cursor-pointer"
            >
              Later
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
