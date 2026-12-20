import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { SaleInvoice, StoreSettings, ThermalSlipConfig } from '../../types/pharmacy.ts';
import { DEFAULT_THERMAL_SLIP_CONFIG } from '../../services/seedData.ts';
import { formatMoney } from '../../utils/money.ts';
import { receiptTotals } from '../../utils/saleTotals.ts';
import { buildInvoiceWhatsAppUrl } from '../../utils/whatsapp.ts';
import { useQrCode } from '../../utils/qrCode.ts';
import { SlipHeader } from './SlipHeader.tsx';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { Printer, MessageSquare, X } from 'lucide-react';

interface ThermalReceiptModalProps {
  invoice: SaleInvoice;
  settings: StoreSettings;
  onClose: () => void;
}

export const ThermalReceiptModal: React.FC<ThermalReceiptModalProps> = ({
  invoice,
  settings,
  onClose
}) => {
  const { isPureEnglish, language } = useLanguage();
  const isPureEnglishMode = isPureEnglish || (language === 'en' && settings.currencyCode !== 'PKR') || (Boolean(settings.currencyCode) && !['PKR', 'Rs', 'Rs'].includes(settings.currencyCode!));
  const receiptRef = useRef<HTMLDivElement>(null);
  const cfg: ThermalSlipConfig = settings.thermalSlip || DEFAULT_THERMAL_SLIP_CONFIG;

  const handlePrint = () => {
    window.print();
  };

  const handleWhatsApp = () => {
    const url = buildInvoiceWhatsAppUrl(invoice, settings);
    window.open(url, '_blank');
  };

  // Master sweep: FBR number + fee are stamped on the invoice at sale
  // time; print shows stored values only (legacy invoices derive a
  // deterministic serial from the invoice number — never Math.random).
  const legacySerial = (invoice.invoiceNo || '').replace(/\D/g, '') ||
    String(Math.abs([...(invoice.id || invoice.invoiceNo || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % 10000000);
  const fbrInvNo = invoice.fbrInvoiceNo || `${cfg.fbrPosId || 'POS-01'}FTEA${legacySerial.padStart(7, '0')}`;
  const fbrFee = invoice.fbrFee ?? 0;
  const netTotalWithTax = invoice.totalAmount || 0;

  const invoiceDate = new Date(invoice.soldAt);
  const formattedDate = invoiceDate.toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', day: '2-digit', month: 'short', year: 'numeric' });
  const formattedTime = invoiceDate.toLocaleTimeString('en-US', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });

  // QR Code Payload
  const qrPayload = cfg.enableFbrQrCode
    ? (cfg.fbrQrPayloadType === 'url'
        ? `https://verify.fbr.gov.pk/verify?inv=${fbrInvNo}&pos=${cfg.fbrPosId || 'POS-01'}&amt=${netTotalWithTax}`
        : `FBR:${fbrInvNo}|POS:${cfg.fbrPosId || 'POS-01'}|TOTAL:${netTotalWithTax}|DATE:${formattedDate}`)
    : '';

  const qrDataUrl = useQrCode(qrPayload, 110);

  // Gross Total Calculations (master sweep: net of returns so reprints
  // foot — lines, subtotal and total always agree after a partial return)
  const netQtyOf = (it: typeof invoice.items[number]) => Math.max(0, (it.quantity || 0) - (it.returnedQty || 0));
  const netLineOf = (it: typeof invoice.items[number]) => Math.round(netQtyOf(it) * (it.unitPrice || 0) * (1 - (it.discountPercent || 0) / 100) * 100) / 100;
  const grossRateTotal = invoice.items.reduce((sum, it) => sum + (it.unitPrice || 0), 0);
  const grossQtyTotal = invoice.items.reduce((sum, it) => sum + netQtyOf(it), 0);
  const netSubtotal = Math.round(invoice.items.reduce((sum, it) => sum + netQtyOf(it) * (it.unitPrice || 0), 0) * 100) / 100;
  // Footing totals: Subtotal − Discount + Tax + FBR fee = Total.
  // receiptTotals derives the discount from the stored total when a
  // legacy invoice never persisted discountAmount.
  const rt = receiptTotals(invoice);
  const hasReturns = invoice.items.some(it => (it.returnedQty || 0) > 0);
  const fmtExpiry = (raw?: string) => {
    if (!raw) return '---';
    const d = new Date(raw);
    if (!isNaN(d.getTime())) return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(2)}`;
    return raw;
  };

  // Mobile-QA fix: portal to body (ancestor transforms break `fixed`
  // inside page layouts) + dvh cap so header/footer stay on-screen.
  return createPortal(
    <div className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-700 shadow-2xl flex flex-col max-h-[92dvh] overflow-hidden my-auto">
        {/* Header Action Bar (Not Printed) */}
        <div className="shrink-0 p-4 border-b border-slate-800 flex items-center justify-between no-print bg-slate-900/90">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
            <div>
              <span className="text-sm font-black text-white block">Receipt #{invoice.invoiceNo}</span>
              <span className="text-[10px] text-slate-400 font-mono">80mm / 88mm FBR Thermal Slip</span>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 80mm / 88mm Thermal Receipt Content (Rendered on paper-white background) */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 bg-slate-950 flex justify-center custom-scrollbar">
          <div 
            ref={receiptRef}
            className="print-receipt-80mm relative overflow-hidden bg-[#fcfbf7] text-slate-950 p-4 sm:p-5 rounded-lg shadow-2xl w-full font-mono text-[10.5px] leading-tight select-none border-t-8 border-b-8 border-dashed border-slate-300"
          >
            {/* Store Identity Overlay Notice: developer watermark disabled on customer receipts */}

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
              {(settings.address || cfg.address) && (
                <div className="text-[10px] text-slate-700">
                  {settings.address || cfg.address}
                </div>
              )}
              {(settings.phone || cfg.phone) && (
                <div className="text-[10px] text-slate-800 font-bold">
                  Helpline: {settings.phone || cfg.phone}
                </div>
              )}
              {(settings.ntn || cfg.ntn || settings.strn || cfg.strn) && (
                <div className="text-[9px] font-bold text-slate-700 font-mono">
                  {(settings.ntn || cfg.ntn) ? `NTN: ${settings.ntn || cfg.ntn}` : ''}
                  {(settings.ntn || cfg.ntn) && (settings.strn || cfg.strn) ? ' • ' : ''}
                  {(settings.strn || cfg.strn) ? `STRN: ${settings.strn || cfg.strn}` : ''}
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
              <div className="flex justify-between">
                <span>Date: {formattedDate}</span>
                {(cfg.ntn || settings.ntn) && <span>NTN: {cfg.ntn || settings.ntn}</span>}
              </div>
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

            {/* Table Header */}
            <div className="py-1 border-b border-slate-900 text-[9px] font-bold grid grid-cols-12 gap-1 text-center">
              <span className="col-span-4 text-start">Product</span>
              <span className="col-span-2 text-end">Price</span>
              <span className="col-span-1 text-center">Qty</span>
              {cfg.showExpiryDate && <span className="col-span-2 text-center">Exp</span>}
                {cfg.showDiscountCol && <span className="col-span-1 text-center">Disc</span>}
              {cfg.showSalesTaxCol && <span className="col-span-1 text-center">S.Tax</span>}
              <span className={`text-end ${(cfg.showDiscountCol ? 1 : 0) + (cfg.showSalesTaxCol ? 1 : 0) + (cfg.showExpiryDate ? 2 : 0) >= 4 ? 'col-span-1' : (cfg.showDiscountCol || cfg.showSalesTaxCol || cfg.showExpiryDate) ? 'col-span-3' : 'col-span-5'}`}>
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
                    <span className="col-span-4 text-[8.5px] text-slate-600 break-words">
                      {cfg.showBatchNo && `[${item.batchNo}]`} {cfg.showRackLocation && item.rackLocation && `• ${item.rackLocation}`}
                    </span>
                    <span className="col-span-2 text-end font-mono">{item.unitPrice.toFixed(2)}</span>
                    <span className="col-span-1 text-center font-bold">{netQtyOf(item)}{(item.bonusQty || 0) > 0 ? `+${item.bonusQty}` : ''}{item.unitType && item.unitType !== 'pack' ? ` ${item.unitType}` : ''}</span>
                    {cfg.showExpiryDate && <span className="col-span-2 text-center font-mono">{fmtExpiry(item.expiryDate)}</span>}
                    {cfg.showDiscountCol && (
                      <span className="col-span-1 text-center font-mono">
                        {((item.discountPercent || 0) > 0
                          ? ((item.unitPrice * netQtyOf(item) * (item.discountPercent || 0)) / 100).toFixed(2)
                          : '0.00')}
                      </span>
                    )}
                    {cfg.showSalesTaxCol && (invoice.taxAmount || 0) > 0 && <span className="col-span-1 text-center font-mono">{netQtyOf(item) > 0 ? (((invoice.taxAmount || 0) * netLineOf(item)) / Math.max(1, netSubtotal)).toFixed(2) : '0.00'}</span>}
                    <span className={`text-end font-bold font-mono ${(cfg.showDiscountCol ? 1 : 0) + (cfg.showSalesTaxCol && (invoice.taxAmount || 0) > 0 ? 1 : 0) + (cfg.showExpiryDate ? 2 : 0) >= 4 ? 'col-span-1' : (cfg.showDiscountCol || (cfg.showSalesTaxCol && (invoice.taxAmount || 0) > 0) || cfg.showExpiryDate) ? 'col-span-3' : 'col-span-5'}`}>
                      {netLineOf(item).toFixed(2)}
                    </span>
                  </div>
                  {(item.returnedQty || 0) > 0 && (
                    <div className="text-[8.5px] text-rose-700 font-mono">Returned: {item.returnedQty} (orig {item.quantity})</div>
                  )}
                </div>
              ))}
            </div>

            {/* Gross Total Line */}
            {cfg.showGrossTotalRow && (
              <div className="py-1 border-b border-dashed border-slate-400 text-[9.5px] font-bold flex justify-between">
                <span>Subtotal ({grossQtyTotal} Items):</span>
                <div className="flex gap-4 font-mono">
                  <span className="font-black">{rt.subtotal.toFixed(2)}</span>
                </div>
              </div>
            )}

            {/* Totals & FBR Service Fee */}
            <div className="py-1.5 border-b border-dashed border-slate-400 space-y-0.5 text-[10px]">
              {cfg.enableFbrIntegration && fbrFee > 0 && (
                <div className="flex justify-between text-slate-800">
                  <span>FBR Services Fee:</span>
                  <span className="font-bold font-mono">{fbrFee.toFixed(2)}</span>
                </div>
              )}
              {rt.discountAmount > 0 && (
                <div className="flex justify-between text-slate-700">
                  <span>Discount Applied:</span>
                  <span className="font-mono">-{rt.discountAmount.toFixed(2)}</span>
                </div>
              )}
              {(invoice.taxAmount || 0) > 0 && (
                <div className="flex justify-between text-slate-700">
                  <span>Sales Tax:</span>
                  <span className="font-mono">{(invoice.taxAmount || 0).toFixed(2)}</span>
                </div>
              )}
              {hasReturns && (invoice.returnedAmount || 0) > 0 && (
                <div className="flex justify-between text-rose-700">
                  <span>Returned / Refunded:</span>
                  <span className="font-mono">-{(invoice.returnedAmount || 0).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between font-black text-xs pt-1 border-t border-slate-300">
                <span>{(invoice.taxAmount || 0) > 0 ? 'Total Value Including Sales Tax:' : 'Total Payable:'}</span>
                <span className="font-mono text-sm">{netTotalWithTax.toFixed(2)}</span>
              </div>
              {invoice.paymentMode === 'credit' && (
                <div className="flex justify-between text-[10px] font-black text-amber-900 pt-0.5">
                  <span>Payment Mode:</span>
                  <span>
                    {(invoice.balanceDue ?? netTotalWithTax) <= 0
                      ? 'Khata Settled'
                      : (invoice.paidAmount || 0) > 0
                      ? 'Khata (Partial Paid)'
                      : 'Khata Credit (On Account)'}
                  </span>
                </div>
              )}
              {invoice.paymentMode === 'credit' && (invoice.paidAmount || 0) > 0 && (
                <div className="flex justify-between text-[9.5px] text-slate-700 pt-0.5">
                  <span>Advance Paid:</span>
                  <span className="font-mono font-bold">{(invoice.paidAmount || 0).toFixed(2)}</span>
                </div>
              )}
              {(invoice.balanceDue ?? (invoice.paymentMode === 'credit' ? Math.max(0, netTotalWithTax - (invoice.paidAmount || 0)) : 0)) > 0 && (
                <div className="flex justify-between text-[10px] font-black text-rose-800 pt-0.5">
                  <span>Khata Balance Due:</span>
                  <span className="font-mono">{(invoice.balanceDue ?? Math.max(0, netTotalWithTax - (invoice.paidAmount || 0))).toFixed(2)}</span>
                </div>
              )}
              {invoice.paymentMode !== 'credit' && cfg.showPaidAndChange !== false && invoice.paidAmount > 0 && (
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

            {/* FBR POS Logo & QR Code Section (ONLY when Tax & FBR integration are both enabled) */}
            {settings.taxEnabled && cfg.enableFbrIntegration && Boolean(cfg.fbrPosId?.trim()) && (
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

            {/* Footer */}
            {(cfg as any).showSoftwareBranding && (
              <div className="pt-2 mt-2 border-t border-dashed border-slate-300 text-center text-[8px] text-slate-500">
                Powered by {settings.businessName || 'Pharmigo Cloud ERP'}
              </div>
            )}

          </div>
        </div>

        {/* Footer Action Buttons (No Print) */}
        <div className="shrink-0 p-4 border-t border-slate-800 bg-slate-900/90 flex gap-2.5 no-print">
          <button
            type="button"
            onClick={handlePrint}
            className="flex-1 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4 stroke-[2.5]" />
            <span>{isPureEnglishMode ? 'Print 80mm Slip' : 'Print 80mm Slip (پرنٹ سلپ)'}</span>
          </button>

          <button
            type="button"
            onClick={handleWhatsApp}
            className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-emerald-500/30 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
            <span>WhatsApp</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
