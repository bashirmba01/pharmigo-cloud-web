import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { SaleInvoice, StoreSettings, ThermalSlipConfig, A4MemoConfig } from '../../types/pharmacy.ts';
import { DEFAULT_THERMAL_SLIP_CONFIG, DEFAULT_A4_MEMO_CONFIG, realDrugLicense } from '../../services/seedData.ts';
import { formatMoney } from '../../utils/money.ts';
import { receiptTotals } from '../../utils/saleTotals.ts';
import { buildInvoiceWhatsAppUrl } from '../../utils/whatsapp.ts';
import { useQrCode } from '../../utils/qrCode.ts';
import { SlipHeader } from './SlipHeader.tsx';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { Printer, MessageSquare, X, RefreshCw, Stethoscope } from 'lucide-react';

interface AgencyCashMemoModalProps {
  invoice: SaleInvoice;
  settings: StoreSettings;
  onClose: () => void;
}

export const AgencyCashMemoModal: React.FC<AgencyCashMemoModalProps> = ({
  invoice,
  settings,
  onClose
}) => {
  const { isPureEnglish, language } = useLanguage();
  const isPureEnglishMode = isPureEnglish || (language === 'en' && settings.currencyCode !== 'PKR') || (Boolean(settings.currencyCode) && !['PKR', 'Rs', 'Rs'].includes(settings.currencyCode!));
  const [printMode, setPrintMode] = useState<'a4' | 'thermal'>(settings.defaultPrintFormat || 'a4');
  const memoRef = useRef<HTMLDivElement>(null);
  const cfg: ThermalSlipConfig = settings.thermalSlip || DEFAULT_THERMAL_SLIP_CONFIG;
  const a4Cfg: A4MemoConfig = settings.a4Memo || DEFAULT_A4_MEMO_CONFIG;

  const handlePrint = () => {
    window.print();
  };

  React.useEffect(() => {
    let enterReleased = false;
    const openTime = Date.now();

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        enterReleased = true;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        // Strict guard: Enter must be released after memo opened, and minimum 600ms elapsed
        if (!enterReleased || (Date.now() - openTime < 600)) {
          return;
        }
        onClose();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (Date.now() - openTime < 300) return;
        onClose();
      }
    };

    window.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onClose]);

  const handleWhatsApp = () => {
    const url = buildInvoiceWhatsAppUrl(invoice, settings);
    window.open(url, '_blank');
  };

  // Master sweep: stored FBR stamp only; deterministic legacy serial.
  const legacySerial = (invoice.invoiceNo || '').replace(/\D/g, '') ||
    String(Math.abs([...(invoice.id || invoice.invoiceNo || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % 10000000);
  const fbrInvNo = invoice.fbrInvoiceNo || `${cfg.fbrPosId || 'POS-01'}FTEA${legacySerial.padStart(7, '0')}`;
  const fbrFee = invoice.fbrFee ?? 0;
  const netTotalWithTax = invoice.totalAmount || 0;

  const invoiceDate = new Date(invoice.soldAt);
  const formattedDate = invoiceDate.toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', day: '2-digit', month: 'short', year: 'numeric' });
  const formattedTime = invoiceDate.toLocaleTimeString('en-US', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });

  const qrPayload = cfg.enableFbrQrCode
    ? (cfg.fbrQrPayloadType === 'url'
        ? `https://verify.fbr.gov.pk/verify?inv=${fbrInvNo}&pos=${cfg.fbrPosId || 'POS-01'}&amt=${netTotalWithTax}`
        : `FBR:${fbrInvNo}|POS:${cfg.fbrPosId || 'POS-01'}|TOTAL:${netTotalWithTax}|DATE:${formattedDate}`)
    : '';

  const qrDataUrl = useQrCode(qrPayload, 110);

  const netQtyOf = (it: typeof invoice.items[number]) => Math.max(0, (it.quantity || 0) - (it.returnedQty || 0));
  const netLineOf = (it: typeof invoice.items[number]) => Math.round(netQtyOf(it) * (it.unitPrice || 0) * (1 - (it.discountPercent || 0) / 100) * 100) / 100;
  const grossRateTotal = invoice.items.reduce((sum, it) => sum + (it.unitPrice || 0), 0);
  const grossQtyTotal = invoice.items.reduce((sum, it) => sum + netQtyOf(it), 0);
  const hasBonusItems = invoice.items.some(it => (it.bonusQty || 0) > 0);
  const totalBonusQty = invoice.items.reduce((sum, it) => sum + (it.bonusQty || 0), 0);

  // Totals footing (Subtotal − Discount + Tax + FBR fee = Total) is
  // derived by receiptTotals() at each totals block below.
  const netTotal = invoice.totalAmount;
  const paid = invoice.paidAmount !== undefined ? invoice.paidAmount : (invoice.paymentMode === 'credit' ? 0 : netTotal);
  // Stored due can be stale (discount adjustments); never print a due
  // larger than the net total.
  const recomputedDue = Math.max(0, Math.round((netTotal - (paid - (invoice.changeAmount || 0))) * 100) / 100);
  const balanceDue = invoice.balanceDue !== undefined && invoice.balanceDue <= netTotal + 0.009
    ? invoice.balanceDue
    : recomputedDue;

  // Mobile-QA fix: portal to body — inside the POS layout an ancestor
  // transform made `fixed` page-relative (overlay measured 1783px tall
  // on a 390x844 phone, footer cut off below the fold). Panel is now
  // capped at 92dvh with the memo scrolling internally and the header
  // (Print / Next Customer) always visible.
  return createPortal(
    <div className="fixed inset-0 z-[90] bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-4xl rounded-3xl bg-slate-900 border border-slate-700 shadow-2xl flex flex-col max-h-[92dvh] overflow-hidden my-auto">
        
        {/* Header Action Bar (Not Printed) */}
        <div className="shrink-0 p-3.5 sm:p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-900/90 no-print">
          <div className="flex items-center gap-2.5">
            <span className="w-3 h-3 rounded-full bg-emerald-400 animate-pulse"></span>
            <div>
              <div className="text-sm font-black text-white flex items-center gap-2 flex-wrap">
                <span>
                  {invoice.orderType === 'retail'
                    ? `Retail Cash Memo #${invoice.invoiceNo}`
                    : `Agency Cash Memo #${invoice.invoiceNo}`}
                </span>
                {invoice.tokenNo && (
                  <span className="px-2.5 py-0.5 rounded-md bg-amber-500 text-slate-950 font-black font-mono text-xs shadow-sm">
                    TOKEN: {invoice.tokenNo}
                  </span>
                )}
                {invoice.status === 'pending_payment' && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-400 border border-amber-500/40 text-[10px] font-black uppercase">
                    Pending Payment at Cashier
                  </span>
                )}
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 uppercase font-mono">
                  {printMode === 'a4' ? 'Full Page A4' : '80mm Thermal'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                {invoice.orderType === 'retail'
                  ? 'Retail Pharmacy Cash Memo & Drug Act Warranty'
                  : 'Official Wholesale Distribution Cash Memo & Drug Act Warranty'}
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {/* View Mode Switcher */}
            <button
              type="button"
              onClick={() => setPrintMode(prev => prev === 'a4' ? 'thermal' : 'a4')}
              className="flex items-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition-all cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
              <span>{printMode === 'a4' ? 'Switch to 80mm' : 'Switch to A4'}</span>
            </button>

            {/* WhatsApp Customer — Shown only when customer has a real phone number */}
            {Boolean(invoice.customerPhone && !/^0+$/.test(invoice.customerPhone.replace(/[-\s()+]/g, ''))) && (
              <button
                type="button"
                onClick={() => {
                  const url = buildInvoiceWhatsAppUrl(invoice, settings, 'customer');
                  window.open(url, '_blank');
                }}
                title={`Send digital invoice to ${invoice.customerPhone}`}
                className="flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-gradient-to-r from-green-600 to-emerald-500 hover:from-green-500 hover:to-emerald-400 text-white border border-green-500/50 text-xs font-black shadow-lg shadow-green-500/30 hover:scale-[1.03] transition-all cursor-pointer"
              >
                <MessageSquare className="w-4 h-4" />
                <span>WhatsApp Invoice</span>
                <span className="opacity-80 font-medium">{invoice.customerPhone}</span>
              </button>
            )}

            {/* WhatsApp Doctor */}
            {(invoice.doctorName || invoice.doctorPhone) && (
              <button
                type="button"
                onClick={() => {
                  const url = buildInvoiceWhatsAppUrl(invoice, settings, 'doctor');
                  window.open(url, '_blank');
                }}
                title={`Send WhatsApp prescription report to Dr. ${(invoice.doctorName || '').replace(/^dr\.?\s+/i, '')}`}
                className="flex items-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-xl bg-cyan-600/20 hover:bg-cyan-600 text-cyan-300 hover:text-white border border-cyan-500/30 text-xs font-bold transition-all cursor-pointer"
              >
                <Stethoscope className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">WhatsApp Doctor</span>
              </button>
            )}

            {/* Print Button */}
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-bold transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4 text-emerald-400 stroke-[2.5]" />
              <span>{isPureEnglishMode ? 'Print Memo' : 'Print Memo (پرنٹ)'}</span>
            </button>

            {/* Next Customer Button (Enter Key) */}
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 text-xs font-black shadow-lg shadow-emerald-500/20 hover:scale-105 transition-all cursor-pointer"
            >
              <span>{isPureEnglishMode ? 'Next Customer (Enter ↵)' : 'Next Customer / اگلا بل (Enter ↵)'}</span>
            </button>

            {/* Close */}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Close Cash Memo (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Document Container */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-6 bg-slate-950/80 flex justify-center custom-scrollbar">
          
          {/* ========================================================================= */}
          {/* MODE A: FULL PAGE A4 AGENCY CASH MEMO (Matching User Reference PDF)       */}
          {/* ========================================================================= */}
          {printMode === 'a4' ? (
            <div 
              ref={memoRef}
              className="printable-agency-cashmemo relative bg-white text-slate-950 p-6 sm:p-8 rounded-xl shadow-2xl w-full max-w-[820px] font-sans leading-tight border border-slate-200"
              style={{ minHeight: '1050px' }}
            >
              {/* --- BACKGROUND WATERMARK --- */}
              {a4Cfg.showWatermark && (
                <div 
                  className="agency-watermark-overlay absolute inset-0 flex items-center justify-center pointer-events-none select-none z-0 overflow-hidden"
                  style={{ opacity: 0.055 }}
                >
                  <div 
                    className="font-black tracking-[0.25em] text-slate-950 uppercase select-none"
                    style={{ 
                      fontSize: '115px', 
                      transform: 'rotate(-32deg)',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {a4Cfg.watermarkText || 'MBA SOFTWARE HUB'}
                  </div>
                </div>
              )}

              {/* Document Content (Positioned above watermark) */}
              <div className="relative z-10 space-y-4">
                
                {/* 1. Header Section */}
                <div className="text-center space-y-0.5 border-b border-slate-300 pb-3">
                  <SlipHeader
                    settings={settings}
                    baseNamePx={30}
                    baseImageHeight={48}
                    nameClassName="tracking-widest text-slate-950 uppercase font-sans"
                  />
                  <div className="text-[11px] font-black uppercase tracking-wider text-indigo-900 border-b border-slate-200 pb-1 mb-1">
                    {invoice.orderType === 'retail'
                      ? 'RETAIL CASH MEMO / TAX INVOICE'
                      : (a4Cfg.memoTitle || 'AGENCY CASH MEMO / DELIVERY CHALLAN')}
                  </div>
                  {(a4Cfg.subTitle || settings.businessSubtitle) && (
                    <div className="text-xs sm:text-sm font-bold text-slate-800 tracking-wider">
                      {invoice.orderType === 'retail' ? (settings.businessSubtitle || 'Retail Pharmacy Division') : (a4Cfg.subTitle || settings.businessSubtitle)}
                    </div>
                  )}
                  {(settings.address || cfg.address || settings.phone || cfg.phone) && (
                    <div className="text-[11px] text-slate-700 font-medium">
                      {settings.address || cfg.address || ''} {(settings.phone || cfg.phone) ? `| Helpline: ${settings.phone || cfg.phone}` : ''}
                    </div>
                  )}
                  <div className="text-[11px] font-bold text-slate-800 tracking-wide flex items-center justify-center gap-2 flex-wrap">
                    {settings.ntn && <span>NTN: {settings.ntn}</span>}
                    {settings.strn && <span>| STRN: {settings.strn}</span>}
                    {a4Cfg.showDrugLicense && realDrugLicense(a4Cfg.drugLicenseNo || settings.drugLicenseNo) && (
                      <span>| Drug Lic: {realDrugLicense(a4Cfg.drugLicenseNo || settings.drugLicenseNo)}</span>
                    )}
                  </div>
                </div>

                {/* Pending Payment Alert Banner for Counter Slips */}
                {invoice.status === 'pending_payment' && (
                  <div className="p-2.5 rounded-lg bg-amber-100 border-2 border-amber-400 text-amber-950 text-center text-xs font-bold font-sans flex items-center justify-center gap-2">
                    <span className="text-base">⚠️</span>
                    <span>
                      {isPureEnglishMode ? (
                        <><strong>Payment Token Slip:</strong> Please present this token slip at the Cashier Counter to settle payment.</>
                      ) : (
                        <><strong>ٹوکن بل رسید:</strong> برائے مہربانی یہ پرچی مین کیش کاؤنٹر پر دکھا کر رقم ادا کریں۔ کیشئر تصدیق کے بعد مہر لگائے گا۔ (Please present this token slip at Cashier Counter to pay)</>
                      )}
                    </span>
                  </div>
                )}

                {/* 2. Customer & Bill Meta Box (Exact 2-Column PDF Layout) */}
                <div className="border border-slate-900 p-3 text-xs grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 bg-white/70">
                  {/* Left Column */}
                  <div className="space-y-1">
                    {invoice.tokenNo && (
                      <div className="flex bg-amber-50 p-1 rounded border border-amber-300">
                        <span className="w-32 font-black text-amber-900">Token No</span>
                        <span className="font-black text-amber-800 font-mono text-sm">: {invoice.tokenNo} (Pay at Cashier)</span>
                      </div>
                    )}
                    <div className="flex">
                      <span className="w-32 font-bold text-slate-900">Bill No</span>
                      <span className="font-bold text-slate-950 font-mono">: {invoice.invoiceNo}</span>
                    </div>
                    <div className="flex">
                      <span className="w-32 font-bold text-slate-900">Date</span>
                      <span className="text-slate-900 font-mono">: {new Date(invoice.soldAt).toISOString().split('T')[0]}</span>
                    </div>
                    <div className="flex">
                      <span className="w-32 font-bold text-slate-900">Customer Name</span>
                      <span className="font-bold text-slate-950 uppercase">: {invoice.customerName || 'Retail Customer'}</span>
                    </div>
                    <div className="flex">
                      <span className="w-32 font-bold text-slate-900">Address</span>
                      <span className="text-slate-800">: {invoice.customerAddress || settings.address || 'Walk-in'}</span>
                    </div>
                  </div>

                  {/* Right Column */}
                  <div className="space-y-1">
                    <div className="flex">
                      <span className="w-28 font-bold text-slate-900">Doctor Name</span>
                      <span className="text-slate-900 font-medium">: {invoice.doctorName ? `Dr. ${invoice.doctorName.replace(/^Dr\.?\s+/i, '')}` : '—'}</span>
                    </div>
                    <div className="flex">
                      <span className="w-28 font-bold text-slate-900">Salesman</span>
                      <span className="text-slate-900 font-medium">: {invoice.salesmanName || invoice.cashierName || 'Cashier'}</span>
                    </div>
                    <div className="flex">
                      <span className="w-28 font-bold text-slate-900">Counter</span>
                      <span className="text-slate-900 font-mono">: {invoice.counterNo || 'Counter 1'}</span>
                    </div>
                    <div className="flex">
                      <span className="w-28 font-bold text-slate-900">Payment</span>
                      <span className="text-slate-900 uppercase font-mono">: {invoice.status === 'pending_payment'
                        ? 'PENDING TOKEN (UNPAID)'
                        : invoice.paymentMode === 'credit'
                        ? (balanceDue <= 0 ? 'CREDIT / KHATA (SETTLED)' : paid > 0 ? 'CREDIT / KHATA (PARTIAL PAID)' : 'CREDIT / KHATA (UNPAID)')
                        : invoice.paymentMode}</span>
                    </div>
                  </div>
                </div>

                {/* 3. Items Table */}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse border border-slate-900 text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-900 font-bold text-slate-900 text-center">
                        <th className="border border-slate-900 py-1.5 px-2 w-10">Sr</th>
                        <th className="border border-slate-900 py-1.5 px-3 text-start">Product Description</th>
                        <th className="border border-slate-900 py-1.5 px-2 w-14">Qty</th>
                        {hasBonusItems && <th className="border border-slate-900 py-1.5 px-2 w-14 text-center bg-amber-100 font-bold">Bonus</th>}
                        {a4Cfg.showBatchNo && <th className="border border-slate-900 py-1.5 px-2 w-20">Batch</th>}
                        {a4Cfg.showExpiryDate && <th className="border border-slate-900 py-1.5 px-2 w-24">Exp</th>}
                        {a4Cfg.showTpRate && <th className="border border-slate-900 py-1.5 px-2 w-20">TP %</th>}
                        {(a4Cfg.showDiscountCol !== false || invoice.items.some(it => (it.discountPercent || 0) > 0)) && <th className="border border-slate-900 py-1.5 px-2 w-16">Dis%</th>}
                        <th className="border border-slate-900 py-1.5 px-2 w-24 text-end">Net Rate</th>
                        <th className="border border-slate-900 py-1.5 px-2 w-24 text-end">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {invoice.items.map((item, idx) => {
                        const disPercent = item.discountPercent ? `${item.discountPercent.toFixed(1)}%` : '0.0%';
                        const netRate = netQtyOf(item) > 0 ? (netLineOf(item) / netQtyOf(item)) : item.unitPrice;
                        const tpPercentDisplay = item.tpPercent !== undefined 
                          ? `${item.tpPercent}%` 
                          : item.mrp && item.mrp > 0 && item.tp 
                          ? `${Math.round(((item.mrp - item.tp) / item.mrp) * 100)}%` 
                          : '—';

                        return (
                          <tr key={idx} className="hover:bg-slate-50 transition-colors">
                            <td className="border border-slate-900 py-1 px-2 text-center font-mono font-bold">{idx + 1}</td>
                            <td className="border border-slate-900 py-1 px-3">
                              <div className="font-bold text-slate-950 flex items-center justify-between gap-1">
                                <span>{item.productName}</span>
                                {item.rackLocation && (
                                  <span className="text-[9px] font-mono text-slate-700 bg-slate-100 px-1 py-0.2 rounded border border-slate-300 font-semibold print:text-black">
                                    📍 {item.rackLocation}
                                  </span>
                                )}
                              </div>
                              {item.salt && <div className="text-[10px] text-slate-600 italic leading-none">{item.salt}</div>}
                            </td>
                            <td className="border border-slate-900 py-1 px-2 text-center font-mono font-bold">{netQtyOf(item)}{(item.returnedQty||0)>0 ? ` (ret ${item.returnedQty})` : ''}</td>
                            {hasBonusItems && (
                              <td className="border border-slate-900 py-1 px-2 text-center font-mono font-bold text-amber-900">
                                {item.bonusQty ? `+${item.bonusQty}` : '-'}
                              </td>
                            )}
                            {a4Cfg.showBatchNo && <td className="border border-slate-900 py-1 px-2 text-center font-mono text-[11px]">{item.batchNo || '---'}</td>}
                            {a4Cfg.showExpiryDate && <td className="border border-slate-900 py-1 px-2 text-center font-mono text-[11px]">{item.expiryDate || '---'}</td>}
                            {a4Cfg.showTpRate && <td className="border border-slate-900 py-1 px-2 text-center font-mono font-bold text-purple-800">{tpPercentDisplay}</td>}
                            {(a4Cfg.showDiscountCol !== false || invoice.items.some(it => (it.discountPercent || 0) > 0)) && <td className="border border-slate-900 py-1 px-2 text-center font-mono text-emerald-700">{disPercent}</td>}
                            <td className="border border-slate-900 py-1 px-2 text-end font-mono font-medium">{netRate.toFixed(2)}</td>
                            <td className="border border-slate-900 py-1 px-2 text-end font-mono font-bold text-slate-950">{netLineOf(item).toFixed(2)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* 4. Totals Summary Box */}
                <div className="flex justify-end pt-1">
                  <div className="w-64 border border-slate-900 text-xs">
                    <div className="flex justify-between border-b border-slate-900 px-3 py-1 font-medium">
                      <span className="text-slate-800">Sub Total</span>
                      <span className="font-mono font-bold">{receiptTotals(invoice).subtotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-900 px-3 py-1 font-medium">
                      <span className="text-slate-800">Discount</span>
                      <span className="font-mono font-bold">-{receiptTotals(invoice).discountAmount.toFixed(2)}</span>
                    </div>
                    {(invoice.taxAmount || 0) > 0 && (
                      <div className="flex justify-between border-b border-slate-900 px-3 py-1 font-medium">
                        <span className="text-slate-800">Sales Tax</span>
                        <span className="font-mono font-bold">{(invoice.taxAmount || 0).toFixed(2)}</span>
                      </div>
                    )}
                    {fbrFee > 0 && (
                      <div className="flex justify-between border-b border-slate-900 px-3 py-1 font-medium">
                        <span className="text-slate-800">FBR Services Fee</span>
                        <span className="font-mono font-bold">{fbrFee.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-b border-slate-900 px-3 py-1 bg-slate-100 font-bold">
                      <span className="text-slate-950">Net Total</span>
                      <span className="font-mono text-slate-950">{netTotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-900 px-3 py-1 font-medium">
                      <span className="text-slate-800">Paid Amount</span>
                      <span className="font-mono font-bold">{paid.toFixed(2)}</span>
                    </div>
                    {(invoice.changeAmount || 0) > 0 && (
                      <div className="flex justify-between border-b border-slate-900 px-3 py-1 font-medium">
                        <span className="text-slate-800">Change Return</span>
                        <span className="font-mono font-bold">{(invoice.changeAmount || 0).toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between px-3 py-1 bg-amber-500/10 font-bold text-amber-950">
                      <span>Balance/Due</span>
                      <span className="font-mono font-black">{balanceDue.toFixed(2)}</span>
                    </div>
                  </div>
                </div>

                {/* 5. Statutory Terms & Drug Act Warranty */}
                <div className="pt-2 space-y-2 text-[11px] leading-relaxed text-slate-800 border-t border-slate-300">
                  {a4Cfg.showWarrantyAct && (
                    <div className="p-2.5 rounded bg-slate-50 border border-slate-300">
                      <span className="font-bold text-slate-950 underline">Drug Act 1976 Form 2-A Warranty:</span>
                      <p className="mt-0.5 text-slate-700 text-[10px]">
                        {a4Cfg.warrantyActText || settings.act1aTerms}
                      </p>
                    </div>
                  )}

                  {a4Cfg.showBankDetails && a4Cfg.bankDetails && (
                    <div className="p-2.5 rounded bg-slate-50 border border-slate-300 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10.5px]">
                      <div>
                        <span className="text-slate-500 font-bold block">Bank Name:</span>
                        <strong className="text-slate-950">{a4Cfg.bankDetails.bankName}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 font-bold block">Account Title:</span>
                        <strong className="text-slate-950">{a4Cfg.bankDetails.accountTitle}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 font-bold block">Account No:</span>
                        <strong className="text-slate-950 font-mono">{a4Cfg.bankDetails.accountNo}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 font-bold block">IBAN:</span>
                        <strong className="text-slate-950 font-mono">{a4Cfg.bankDetails.iban}</strong>
                      </div>
                    </div>
                  )}

                  <div>
                    <span className="font-bold text-slate-950 underline">{a4Cfg.termsHeading || (isPureEnglishMode ? 'Terms & Conditions:' : 'Terms & Conditions (شرائط و ضوابط):')}</span>
                    <ol className="list-decimal list-inside space-y-0.5 mt-0.5 text-slate-700 text-[10px]">
                      {(a4Cfg.termsNotes && a4Cfg.termsNotes.length > 0 ? a4Cfg.termsNotes : [
                        'Goods once sold will not be taken back without original packing and bill.',
                        'Fridge items and injectables cannot be returned.',
                        'Claims for shortage or damage must be reported immediately upon receipt.'
                      ]).map((term, tIdx) => (
                        <li key={tIdx}>{term}</li>
                      ))}
                    </ol>
                  </div>
                </div>

                {/* 6. Signature Lines */}
                {a4Cfg.showSignatures && (
                  <div className="pt-8 flex justify-between items-end text-xs font-bold text-slate-900">
                    <div className="text-center w-48">
                      <div className="border-b-2 border-slate-900 mb-1.5 w-full"></div>
                      <span>{a4Cfg.preparedByLabel || 'Prepared By (Booker)'}</span>
                    </div>
                    <div className="text-center w-48">
                      <div className="border-b-2 border-slate-900 mb-1.5 w-full"></div>
                      <span>{a4Cfg.checkedByLabel || 'Checked By (Pharmacist)'}</span>
                    </div>
                    <div className="text-center w-48">
                      <div className="border-b-2 border-slate-900 mb-1.5 w-full"></div>
                      <span>{a4Cfg.receivedByLabel || 'Customer Signature & Stamp'}</span>
                    </div>
                  </div>
                )}

              </div>
            </div>
          ) : (
            /* ========================================================================= */
            /* MODE B: 80mm / 88mm THERMAL SLIP (FBR POS Verified Layout)                */
            /* ========================================================================= */
            <div 
              ref={memoRef}
              className="print-receipt-80mm relative overflow-hidden bg-[#fcfbf7] text-slate-950 p-4 sm:p-5 rounded-lg shadow-2xl w-full max-w-[360px] font-mono text-[10.5px] leading-tight select-none border-t-8 border-b-8 border-dashed border-slate-300"
            >
              {/* Store Receipt Overlay (No forced third-party watermark on customer slip) */}

              {/* Header: Store Identity & POS No */}
              <div className="text-center space-y-0.5 pb-2">
                <SlipHeader
                  settings={settings}
                  baseNamePx={16}
                  baseImageHeight={36}
                  nameClassName="tracking-tight text-slate-950"
                  urduName={settings.businessNameUr && !isPureEnglishMode ? settings.businessNameUr : undefined}
                  urduNameClassName="text-sm font-black font-urdu text-slate-900"
                />
                <div className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                  {(!invoice.orderType || invoice.orderType === 'retail')
                    ? (cfg.slipTitle && !/purchase slip|agency|wholesale/i.test(cfg.slipTitle) ? cfg.slipTitle : 'RETAIL CASH MEMO')
                    : 'WHOLESALE / AGENCY CASH MEMO'}
                </div>
                {(cfg.address || settings.address) && (
                  <div className="text-[10px] text-slate-700">
                    {cfg.address || settings.address}
                  </div>
                )}
                {(cfg.phone || settings.phone) && (
                  <div className="text-[10px] font-bold text-slate-800">
                    Helpline: {cfg.phone || settings.phone}
                  </div>
                )}
                <div className="text-[10px] font-bold text-slate-900 pt-0.5">
                  POS No: {cfg.posNumber || 'POS-01'}
                </div>
              </div>

              {/* Bill & Fiscal Meta */}
              <div className="py-1.5 border-t border-b border-dashed border-slate-400 text-[9.5px] space-y-0.5">
                {cfg.enableFbrIntegration && (
                  <div className="font-bold flex justify-between">
                    <span>FBR Inv# :</span>
                    <span className="font-black">{fbrInvNo}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Receipt No: {invoice.invoiceNo}</span>
                  <span>Time: {formattedTime}</span>
                </div>
                {(cfg.ntn || settings.ntn) && (
                  <div className="flex justify-between">
                    <span>Date: {formattedDate}</span>
                    <span>NTN: {cfg.ntn || settings.ntn}</span>
                  </div>
                )}
                {!(cfg.ntn || settings.ntn) && (
                  <div className="flex justify-between">
                    <span>Date: {formattedDate}</span>
                    <span>{(invoice.cashierName || invoice.salesmanName || 'Cashier').split(' ')[0]}</span>
                  </div>
                )}
                {(cfg.strn || settings.strn) && (
                  <div className="flex justify-between">
                    <span>STRN: {cfg.strn || settings.strn}</span>
                    <span>Rep: {invoice.paymentMode === 'credit' ? 'Khata Credit' : 'Cash Sales'}</span>
                  </div>
                )}
                {!(cfg.strn || settings.strn) && (
                  <div className="flex justify-between">
                    <span>Rep: {invoice.paymentMode === 'credit' ? 'Khata Credit' : 'Cash Sales'}</span>
                    <span>{(invoice.cashierName || invoice.salesmanName || 'Cashier').split(' ')[0]}</span>
                  </div>
                )}
                {invoice.customerName && invoice.customerName !== 'Walk-in Customer' && (
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>Customer:</span>
                    <span>{invoice.customerName}</span>
                  </div>
                )}
              </div>

              {/* Prominent Token Box for Counter Slips */}
              {invoice.tokenNo && (
                <div className="my-1.5 p-1.5 border-2 border-dashed border-slate-900 rounded bg-amber-50 text-center">
                  <div className="text-[8.5px] uppercase font-bold text-slate-700 tracking-wider">
                    {isPureEnglishMode ? 'Payment Token #' : 'Payment Token # / ٹوکن نمبر'}
                  </div>
                  <div className="text-xl font-black text-slate-950 tracking-widest">{invoice.tokenNo}</div>
                  <div className="text-[8.5px] font-bold text-slate-800">
                    {isPureEnglishMode ? 'Pay at Cashier Counter 1' : 'کاؤنٹر 1 پر رقم ادا کریں (Pay at Till)'}
                  </div>
                </div>
              )}

              {/* Table Header */}
              <div className="py-1 border-b border-slate-900 text-[9px] font-bold grid grid-cols-12 gap-1 text-center">
                <span className="col-span-5 text-start">Product</span>
                <span className="col-span-2 text-end">Price</span>
                <span className="col-span-1 text-center">Qty</span>
                {cfg.showDiscountCol && <span className="col-span-1 text-center">Disc</span>}
                {cfg.showSalesTaxCol && <span className="col-span-1 text-center">S.Tax</span>}
                <span className={`text-end ${cfg.showDiscountCol && cfg.showSalesTaxCol ? 'col-span-2' : 'col-span-4'}`}>
                  Total
                </span>
              </div>

              {/* Items List */}
              <div className="py-1 space-y-1 border-b border-dashed border-slate-400 text-[10px]">
                {invoice.items.map((item, idx) => (
                  <div key={idx} className="space-y-0.5">
                    <div className="font-bold text-slate-900 leading-tight">
                      {item.productName}
                    </div>
                    <div className="grid grid-cols-12 gap-1 text-[9px] text-slate-800">
                      <span className="col-span-5 text-[8.5px] text-slate-600 truncate">
                        {cfg.showBatchNo && `[${item.batchNo}]`} {cfg.showRackLocation && item.rackLocation && `• ${item.rackLocation}`}
                      </span>
                      <span className="col-span-2 text-end font-mono">{item.unitPrice.toFixed(2)}</span>
                      <span className="col-span-1 text-center font-bold">
                        {netQtyOf(item)}
                        {item.bonusQty ? <span className="block text-[7.5px] font-bold text-amber-800">+{item.bonusQty}B</span> : null}
                        {(item.returnedQty||0)>0 ? <span className="block text-[7.5px] font-bold text-rose-700">ret {item.returnedQty}</span> : null}
                      </span>
                      {cfg.showDiscountCol && (
                        <span className="col-span-1 text-center font-mono">
                          {((item.discountPercent || 0)).toFixed(2)}
                        </span>
                      )}
                      {cfg.showSalesTaxCol && <span className="col-span-1 text-center font-mono">0.00</span>}
                      <span className={`text-end font-bold font-mono ${cfg.showDiscountCol && cfg.showSalesTaxCol ? 'col-span-2' : 'col-span-4'}`}>
                        {netLineOf(item).toFixed(2)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Gross Total Line */}
              {cfg.showGrossTotalRow && (
                <div className="py-1 border-b border-dashed border-slate-400 text-[9.5px] font-bold flex justify-between">
                  <span>Subtotal ({grossQtyTotal} Items):</span>
                  <div className="flex gap-4 font-mono">
                    <span className="font-black">{receiptTotals(invoice).subtotal.toFixed(2)}</span>
                  </div>
                </div>
              )}

              {/* Totals & FBR Service Fee */}
              <div className="py-1.5 border-b border-dashed border-slate-400 space-y-0.5 text-[10px]">
                {receiptTotals(invoice).discountAmount > 0 && (
                  <div className="flex justify-between text-slate-700">
                    <span>Discount Applied:</span>
                    <span className="font-mono">-{receiptTotals(invoice).discountAmount.toFixed(2)}</span>
                  </div>
                )}
                {(invoice.taxAmount || 0) > 0 && (
                  <div className="flex justify-between text-slate-700">
                    <span>Sales Tax:</span>
                    <span className="font-mono">{(invoice.taxAmount || 0).toFixed(2)}</span>
                  </div>
                )}
                {cfg.enableFbrIntegration && fbrFee > 0 && (
                  <div className="flex justify-between text-slate-800">
                    <span>FBR Services Fee:</span>
                    <span className="font-bold font-mono">{fbrFee.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between font-black text-xs pt-1 border-t border-slate-300">
                  <span>Total Value Including Sales Tax:</span>
                  <span className="font-mono text-sm">{netTotalWithTax.toFixed(2)}</span>
                </div>
                {invoice.paymentMode === 'credit' && (
                  <div className="flex justify-between text-[10px] font-black text-amber-900 pt-0.5">
                    <span>Payment Mode:</span>
                    <span>
                      {invoice.status === 'pending_payment'
                        ? 'Pending Token'
                        : balanceDue <= 0
                        ? 'Khata Settled'
                        : (invoice.paidAmount || 0) > 0
                        ? 'Khata (Partial Paid)'
                        : 'Khata Credit (On Account)'}
                    </span>
                  </div>
                )}
                {balanceDue > 0 && invoice.status !== 'pending_payment' && (
                  <div className="flex justify-between text-[10px] font-black text-rose-800 pt-0.5">
                    <span>Khata Balance Due:</span>
                    <span className="font-mono">{balanceDue.toFixed(2)}</span>
                  </div>
                )}
                {cfg.showPaidAndChange !== false && invoice.paidAmount > 0 && (
                  <div className="flex justify-between text-[9.5px] text-slate-700 pt-0.5">
                    <span>Paid Amount:</span>
                    <span className="font-mono">{invoice.paidAmount.toFixed(2)}</span>
                  </div>
                )}
                {cfg.showPaidAndChange !== false && invoice.changeAmount > 0 && (
                  <div className="flex justify-between text-[9.5px] font-bold text-slate-900">
                    <span>Change Return:</span>
                    <span className="font-mono">{invoice.changeAmount.toFixed(2)}</span>
                  </div>
                )}
              </div>

              {/* Return Policy Notes */}
              {isPureEnglishMode ? (
                <div className="py-2 border-b border-dashed border-slate-400 text-center text-[10px] leading-relaxed space-y-0.5 text-slate-900" dir="ltr">
                  <div className="font-black tracking-wider uppercase text-[10.5px]">
                    {cfg.englishNoteHeading || 'Notice / Return Policy:'}
                  </div>
                  <div>{cfg.englishNoteLine1 || 'Sold medicines may be exchanged within 7 days with valid receipt.'}</div>
                  <div>{cfg.englishNoteLine2 || 'Refrigerated items and loose medicines are strictly non-returnable.'}</div>
                  <div className="font-bold text-[9.5px] pt-1 text-slate-800">
                    {cfg.englishNote || 'Thank you for your business!'}
                  </div>
                </div>
              ) : (
                <div className="py-2 border-b border-dashed border-slate-400 text-center font-urdu text-[11px] leading-relaxed space-y-0.5 text-slate-900" dir="rtl">
                  <div className="font-bold">{cfg.urduNoteHeading || 'نوٹ:'}</div>
                  <div>{cfg.urduNoteLine1}</div>
                  <div>{cfg.urduNoteLine2}</div>
                  {cfg.urduNoteLine3 && <div>{cfg.urduNoteLine3}</div>}
                  <div className="font-mono font-bold text-[9px] pt-1 text-slate-800" dir="ltr">
                    {cfg.englishNote || 'Thank you for your visit'}
                  </div>
                </div>
              )}

              {/* FBR POS Logo & QR Code Section */}
              {cfg.enableFbrIntegration && (
                <div className="pt-2 pb-1 space-y-2">
                  <div className="flex items-center justify-between px-2">
                    {/* FBR POS Official Seal/Logo Box */}
                    <div className="border-2 border-slate-900 p-1.5 rounded text-center w-20 leading-none bg-slate-100">
                      <div className="text-[12px] font-black tracking-widest text-slate-950">FBR</div>
                      <div className="text-[15px] font-black tracking-tighter text-slate-900">POS</div>
                      <div className="text-[6.5px] font-bold uppercase tracking-wider text-slate-700">VERIFIED</div>
                    </div>

                    {/* Live Generated QR Code */}
                    {cfg.enableFbrQrCode && qrDataUrl ? (
                      <div className="flex flex-col items-center">
                        <img 
                          src={qrDataUrl} 
                          alt="FBR TaxAsaan QR Code" 
                          className="w-20 h-20 border border-slate-400 p-0.5 bg-white"
                        />
                      </div>
                    ) : (
                      <div className="w-20 h-20 border border-dashed border-slate-400 flex items-center justify-center text-[8px] text-slate-400 text-center p-1">
                        QR Code Off
                      </div>
                    )}
                  </div>

                  {/* Verification Notice Text */}
                  <div className="text-[8px] text-center text-slate-700 leading-tight px-1">
                    {cfg.fbrNoticeText}
                  </div>
                </div>
              )}

              {/* Optional Software Footer (no hardcoded developer phone on customer receipts) */}
              {cfg.softwareBrandingLine1 && (
                <div className="pt-2.5 mt-2 border-t-2 border-dashed border-slate-400 text-center space-y-0.5 relative z-10">
                  <div className="text-[8.5px] font-bold text-slate-600">
                    {cfg.softwareBrandingLine1}
                  </div>
                </div>
              )}

            </div>
          )}

        </div>
      </div>
    </div>,
    document.body
  );
};
