import React, { useState, useRef } from 'react';
import { formatMoney } from '../../utils/money.ts';
import { StoreSettings, CashSubmission } from '../../types/pharmacy.ts';
import { db } from '../../services/db.ts';
import {
  X, Printer, CheckCircle2, AlertTriangle,
  DollarSign, TrendingUp, ShoppingCart, Clock,
  User, Banknote, CreditCard, FileText
} from 'lucide-react';

interface ShiftStats {
  cashCollected: number;
  digitalCollected: number;
  creditGiven: number;
  totalSales: number;
  totalSubmitted: number;
  billCount: number;
  itemsDispensed: number;
}

interface ShiftZReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: StoreSettings;
  counterNo: string;
  cashierName: string;
  stats: ShiftStats;
  shiftStartTime?: string;
}

export const ShiftZReportModal: React.FC<ShiftZReportModalProps> = ({
  isOpen,
  onClose,
  settings,
  counterNo,
  cashierName,
  stats,
  shiftStartTime,
}) => {
  const [physicalCash, setPhysicalCash] = useState('');
  const [handoverTo, setHandoverTo] = useState('');
  const [remarks, setRemarks] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const printRef = useRef<HTMLDivElement>(null);

  if (!isOpen) return null;

  const systemCash = Math.max(0, stats.cashCollected - stats.totalSubmitted);
  const physical = parseFloat(physicalCash) || 0;
  const difference = physical - systemCash;
  const isShort = difference < 0;
  const isOver = difference > 0;

  const nowStr = new Date().toLocaleString('en-PK', {
    dateStyle: 'medium', timeStyle: 'short'
  });

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;
    const w = window.open('', '_blank', 'width=400,height=700');
    if (!w) return;
    w.document.write(`
      <html><head><title>Z-Report</title>
      <style>
        body { font-family: 'Courier New', monospace; font-size: 12px; margin: 0; padding: 16px; }
        h2 { text-align: center; font-size: 15px; margin: 4px 0; }
        .center { text-align: center; }
        .row { display: flex; justify-content: space-between; margin: 3px 0; }
        .divider { border-top: 1px dashed #000; margin: 6px 0; }
        .bold { font-weight: bold; }
        .total { font-size: 14px; font-weight: bold; }
        .short { color: red; }
        .over { color: green; }
        @media print { body { margin: 0; padding: 8px; } }
      </style></head>
      <body>
        ${content.innerHTML}
        <script>window.onload = () => { window.print(); window.close(); }<\/script>
      </body></html>
    `);
    w.document.close();
  };

  const totalRevenue = stats.cashCollected + stats.digitalCollected + stats.creditGiven;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full max-w-xl border border-slate-200 dark:border-slate-700 overflow-hidden flex flex-col max-h-[95vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 preserve-dark bg-gradient-to-r from-slate-800 to-slate-700 text-white">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-amber-400" />
            <div>
              <div className="font-black text-sm">Shift Z-Report / End of Shift</div>
              <div className="text-xs text-slate-300 font-mono">Counter #{counterNo} • {cashierName}</div>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10 cursor-pointer transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1">
          {/* Printable Z-Report */}
          <div ref={printRef} className="p-5 space-y-4">
            {/* Store Info */}
            <div className="text-center">
              <div className="font-black text-base text-slate-900 dark:text-white">{settings.businessName || settings.brandName}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                *** Z-REPORT / SHIFT CLOSING ***
              </div>
              <div className="text-xs text-slate-400 dark:text-slate-500 font-mono">{nowStr}</div>
              {shiftStartTime && <div className="text-xs text-slate-400 dark:text-slate-500 font-mono">Shift Start: {shiftStartTime}</div>}
            </div>

            <div className="border-t border-dashed border-slate-300 dark:border-slate-700 pt-3">
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
                <span>Counter No.</span><span className="font-mono font-bold"># {counterNo}</span>
              </div>
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Cashier</span><span className="font-semibold">{cashierName}</span>
              </div>
            </div>

            {/* Sales Summary */}
            <div className="bg-slate-50 dark:bg-slate-800/50 rounded-2xl p-4 space-y-2.5">
              <div className="text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5" /> Sales Summary
              </div>
              {[
                { label: 'Total Bills', value: stats.billCount, mono: true },
                { label: 'Items Dispensed', value: stats.itemsDispensed, mono: true },
                { label: 'Cash Sales', value: formatMoney(stats.cashCollected, settings.currencySymbol), mono: true },
                { label: 'Digital / Card', value: formatMoney(stats.digitalCollected, settings.currencySymbol), mono: true },
                { label: 'Credit (Udhar)', value: formatMoney(stats.creditGiven, settings.currencySymbol), mono: true },
              ].map((row, i) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <span className="text-slate-600 dark:text-slate-400">{row.label}</span>
                  <span className={`font-bold text-slate-900 dark:text-white ${row.mono ? 'font-mono' : ''}`}>{row.value}</span>
                </div>
              ))}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
                <span className="font-black text-slate-800 dark:text-white">Total Revenue</span>
                <span className="font-black font-mono text-emerald-600 dark:text-emerald-400">{formatMoney(totalRevenue, settings.currencySymbol)}</span>
              </div>
            </div>

            {/* Cash Drawer Section */}
            <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/40 rounded-2xl p-4 space-y-2.5">
              <div className="text-xs font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                <Banknote className="w-3.5 h-3.5" /> Cash Drawer Balance
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-600 dark:text-slate-400">Cash Collected</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{formatMoney(stats.cashCollected, settings.currencySymbol)}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-600 dark:text-slate-400">Cash Submitted</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">- {formatMoney(stats.totalSubmitted, settings.currencySymbol)}</span>
              </div>
              <div className="flex items-center justify-between font-black text-base pt-1.5 border-t border-emerald-200 dark:border-emerald-800/40">
                <span className="text-slate-800 dark:text-white">System Balance</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400">{formatMoney(systemCash, settings.currencySymbol)}</span>
              </div>
            </div>

            {/* Physical Count */}
            {!confirmed && (
              <div className="space-y-3">
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <DollarSign className="w-3.5 h-3.5" /> Physical Cash Count
                </div>
                <input
                  type="number"
                  value={physicalCash}
                  onChange={e => setPhysicalCash(e.target.value)}
                  placeholder="Enter actual cash in drawer (Rs.)"
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 placeholder-slate-400"
                />
                {physicalCash && (
                  <div className={`flex items-center justify-between text-sm font-black px-4 py-2.5 rounded-xl ${
                    isShort ? 'bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800/30 text-rose-600 dark:text-rose-400' :
                    isOver ? 'bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/30 text-emerald-600 dark:text-emerald-400' :
                    'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}>
                    <span>{isShort ? '⚠️ Short' : isOver ? '✅ Over' : '✅ Balanced'}</span>
                    <span className="font-mono">
                      {difference > 0 ? '+' : ''}{formatMoney(difference, settings.currencySymbol)}
                    </span>
                  </div>
                )}
                <input
                  type="text"
                  value={handoverTo}
                  onChange={e => setHandoverTo(e.target.value)}
                  placeholder="Handover to (Name / Supervisor)"
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 placeholder-slate-400"
                />
                {confirmError && <div className="text-xs font-bold text-rose-600 dark:text-rose-400">{confirmError}</div>}
                <textarea
                  value={remarks}
                  onChange={e => setRemarks(e.target.value)}
                  placeholder="Remarks / Notes (optional)"
                  rows={2}
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 placeholder-slate-400 resize-none"
                />
              </div>
            )}

            {/* Handover Details (after confirm) */}
            {confirmed && (
              <div className="border border-slate-200 dark:border-slate-700 rounded-2xl p-4 space-y-2 text-sm">
                <div className="font-black text-slate-800 dark:text-white text-xs uppercase tracking-wider">Handover Details</div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Physical Cash</span>
                  <span className="font-mono font-bold">{formatMoney(physical, settings.currencySymbol)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Difference</span>
                  <span className={`font-mono font-bold ${isShort ? 'text-rose-600' : isOver ? 'text-emerald-600' : 'text-slate-700'}`}>
                    {difference >= 0 ? '+' : ''}{formatMoney(difference, settings.currencySymbol)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Handed to</span>
                  <span className="font-semibold">{handoverTo || '—'}</span>
                </div>
                {remarks && <div className="flex justify-between">
                  <span className="text-slate-500">Remarks</span>
                  <span>{remarks}</span>
                </div>}
                <div className="pt-2 border-t border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-400">
                  Cashier Signature: ________________  Date: {nowStr}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Buttons */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
          <button
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-300 font-bold text-sm cursor-pointer transition-colors"
          >
            Cancel
          </button>

          <div className="flex items-center gap-2">
            {!confirmed ? (
              <button
                onClick={() => {
                  if (physicalCash.trim() === '' || !handoverTo.trim()) {
                    setConfirmError('Physical cash count aur handover receiver dono lazmi hain.');
                    return;
                  }
                  if (physical > systemCash + 0.004 && systemCash >= 0) {
                    // Over-count is recorded in remarks but submission cannot exceed system drawer cash.
                  }
                  const submitAmount = Math.min(physical, systemCash);
                  if (submitAmount > 0) {
                    const sub: CashSubmission = {
                      id: `zsub_${Date.now()}`,
                      submissionNo: `Z-${new Date().toISOString().slice(2,10).replace(/-/g,'')}-${Date.now().toString().slice(-6)}`,
                      counterId: counterNo,
                      counterName: counterNo,
                      cashierId: cashierName,
                      cashierName,
                      amount: Math.round(submitAmount * 100) / 100,
                      receivedBy: handoverTo.trim(),
                      timestamp: new Date().toISOString(),
                      status: 'pending',
                      notes: `Z-Report shift close. System Rs ${systemCash.toFixed(2)}, physical Rs ${physical.toFixed(2)}, diff Rs ${difference.toFixed(2)}. ${remarks}`.trim(),
                    } as CashSubmission;
                    const ok = db.createCashSubmission(sub);
                    if (!ok) {
                      setConfirmError('Z-Report cash submission save nahi hua — drawer balance check karen.');
                      return;
                    }
                  }
                  setConfirmError('');
                  setConfirmed(true);
                }}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm flex items-center gap-2 cursor-pointer transition-all"
              >
                <Clock className="w-4 h-4" />
                Confirm End Shift
              </button>
            ) : (
              <>
                <button
                  onClick={handlePrint}
                  className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-black text-sm flex items-center gap-2 cursor-pointer transition-all"
                >
                  <Printer className="w-4 h-4" />
                  Print Z-Report
                </button>
                <button
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm flex items-center gap-2 cursor-pointer transition-all"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Done
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
