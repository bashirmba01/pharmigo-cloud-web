import React, { useRef } from 'react';
import { SaleInvoice, StoreSettings } from '../../types/pharmacy.ts';
import { formatMoney } from '../../utils/money.ts';
import { realDrugLicense } from '../../services/seedData.ts';
import { Printer, X, Download, Building2, User, Ticket, Calendar, CheckCircle2 } from 'lucide-react';

interface SalesReportPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  sales: SaleInvoice[];
  filterCounter: string;
  filterEmployee: string;
  filterBranch: string;
  dateRangeLabel: string;
  startDate?: string;
  endDate?: string;
  branchName?: string;
  settings: StoreSettings;
  onExportCsv?: () => void;
}

export const SalesReportPrintModal: React.FC<SalesReportPrintModalProps> = ({
  isOpen,
  onClose,
  sales,
  filterCounter,
  filterEmployee,
  filterBranch,
  dateRangeLabel,
  startDate,
  endDate,
  branchName,
  settings,
  onExportCsv
}) => {
  const printRef = useRef<HTMLDivElement>(null);

  if (!isOpen) return null;

  const handlePrint = () => {
    window.print();
  };

  // Metrics (strictly exclude pending_payment counter sales until collected!)
  const settledSales = sales.filter(s => s.status !== 'pending_payment');
  const pendingSales = sales.filter(s => s.status === 'pending_payment');
  const pendingRevenue = pendingSales.reduce((sum, s) => sum + (s.totalAmount || 0), 0);

  const totalRevenue = settledSales.reduce((sum, s) => sum + (s.totalAmount || 0), 0);
  const totalDiscount = settledSales.reduce((sum, s) => sum + (s.discountAmount || 0), 0);
  const totalItems = sales.reduce((sum, s) => sum + s.items.reduce((si, i) => si + (i.quantity || 0), 0), 0);
  const totalReturned = settledSales.reduce((sum, s) => sum + (s.returnedAmount || 0), 0);
  
  let cashTotal = 0;
  let digitalTotal = 0;
  let creditTotal = 0;
  settledSales.forEach(s => {
    if (s.paymentMode === 'cash') {
      cashTotal += s.paidAmount !== undefined ? s.paidAmount : s.totalAmount;
    } else if (s.paymentMode === 'card') {
      digitalTotal += s.totalAmount;
    } else if (s.paymentMode === 'split') {
      cashTotal += s.splitDetails?.cashAmount || 0;
      digitalTotal += s.splitDetails?.digitalAmount || 0;
    } else if (s.paymentMode === 'credit') {
      creditTotal += s.balanceDue !== undefined ? s.balanceDue : s.totalAmount;
    }
  });

  // Counter Breakdown
  const counterMap: Record<string, { count: number; items: number; revenue: number; cash: number }> = {};
  sales.forEach(s => {
    const cnt = s.counterNo || 'Main Desk';
    if (!counterMap[cnt]) {
      counterMap[cnt] = { count: 0, items: 0, revenue: 0, cash: 0 };
    }
    counterMap[cnt].count += 1;
    counterMap[cnt].items += s.items.reduce((si, i) => si + (i.quantity || 0), 0);
    counterMap[cnt].revenue += (s.totalAmount || 0);
    if (s.paymentMode === 'cash') {
      counterMap[cnt].cash += s.paidAmount !== undefined ? s.paidAmount : s.totalAmount;
    } else if (s.paymentMode === 'split') {
      counterMap[cnt].cash += s.splitDetails?.cashAmount || 0;
    }
  });

  // Employee Breakdown
  const employeeMap: Record<string, { count: number; items: number; revenue: number }> = {};
  sales.forEach(s => {
    const emp = s.salesmanName || s.cashierName || 'Staff';
    if (!employeeMap[emp]) {
      employeeMap[emp] = { count: 0, items: 0, revenue: 0 };
    }
    employeeMap[emp].count += 1;
    employeeMap[emp].items += s.items.reduce((si, i) => si + (i.quantity || 0), 0);
    employeeMap[emp].revenue += (s.totalAmount || 0);
  });

  const now = new Date();
  const printDateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const printTimeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto print:p-0 print:bg-white print:static">
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #sales-report-printable, #sales-report-printable * {
            visibility: visible;
          }
          #sales-report-printable {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 15mm;
            background: white !important;
            color: black !important;
            font-size: 11px;
          }
          .no-print {
            display: none !important;
          }
          .print-break-inside-avoid {
            page-break-inside: avoid;
            break-inside: avoid;
          }
        }
      `}</style>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-5xl shadow-2xl my-4 max-h-[95vh] flex flex-col overflow-hidden print:max-h-none print:border-none print:shadow-none print:rounded-none">
        
        {/* Modal Controls Bar (Hidden in Print) */}
        <div className="no-print p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base text-slate-900 dark:text-white">
                Sales & Counter Audit Report (A4 Printable)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Filtered: {sales.length} invoices • Total Rs. {formatMoney(totalRevenue, settings.currencySymbol)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onExportCsv && (
              <button
                type="button"
                onClick={onExportCsv}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 border border-slate-300 dark:border-slate-700 transition-all cursor-pointer"
                title="Download CSV"
              >
                <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Export CSV</span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-md shadow-emerald-500/25 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4 stroke-[2.5]" />
              <span>Print A4 Report</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-rose-500 cursor-pointer transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Report Document Body */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6 custom-scrollbar bg-white text-slate-900" id="sales-report-printable" ref={printRef}>
          
          {/* Header */}
          <div className="border-b-2 border-slate-900 pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-950 tracking-tight uppercase">
                {branchName || settings.businessName || settings.brandName || 'PHARMIGO CLOUD PHARMACY'}
              </h1>
              <div className="text-xs text-slate-600 font-medium space-y-0.5 mt-1">
                <div>{settings.address || 'Commercial Market, Quetta, Balochistan, Pakistan'}</div>
                <div className="flex items-center gap-3">
                  <span>Phone: {settings.phone || '081-2820000'}</span>
                  <span>•</span>
                  {realDrugLicense(settings.drugLicenseNo) && <><span>Drug Lic #: {realDrugLicense(settings.drugLicenseNo)}</span><span>•</span></>}
                  <span>NTN: {settings.ntn || '—'}</span>
                </div>
              </div>
            </div>

            <div className="text-left sm:text-right text-xs text-slate-600">
              <div className="font-black text-sm text-slate-950 uppercase">
                SALES & REVENUE AUDIT REPORT
              </div>
              <div className="text-[11px] font-mono mt-1">
                Generated: {printDateStr} at {printTimeStr}
              </div>
              <div className="text-[11px] font-mono text-emerald-700 font-bold">
                Status: Verified System Record
              </div>
            </div>
          </div>

          {/* Report Scope Metadata Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
            <div>
              <span className="text-[10px] text-slate-500 font-bold uppercase block">Branch Scope:</span>
              <span className="font-bold text-slate-900">{filterBranch === 'all' ? 'All Franchise Branches' : filterBranch}</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 font-bold uppercase block">Counter:</span>
              <span className="font-bold text-slate-900">{filterCounter === 'all' ? 'All Counters Combined' : filterCounter}</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 font-bold uppercase block">Employee / Cashier:</span>
              <span className="font-bold text-slate-900">{filterEmployee === 'all' ? 'All Staff Members' : filterEmployee}</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 font-bold uppercase block">Date Period:</span>
              <span className="font-bold text-slate-900">
                {dateRangeLabel} {startDate && endDate && `(${startDate} to ${endDate})`}
              </span>
            </div>
          </div>

          {/* Financial Summary Strip */}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            <div className="p-2.5 rounded-xl border border-slate-300 bg-emerald-50/50 text-slate-900">
              <div className="text-[10px] uppercase font-bold text-slate-600">Net Revenue</div>
              <div className="text-sm font-black font-mono text-emerald-700">
                {formatMoney(totalRevenue, settings.currencySymbol)}
              </div>
              <div className="text-[9px] text-slate-500">
                {settledSales.length} Settled {pendingSales.length > 0 && `(+${pendingSales.length} in Queue)`}
              </div>
            </div>

            <div className="p-2.5 rounded-xl border border-slate-300 bg-teal-50/50 text-slate-900">
              <div className="text-[10px] uppercase font-bold text-slate-600">Cash Inflow</div>
              <div className="text-sm font-black font-mono text-teal-800">
                {formatMoney(cashTotal, settings.currencySymbol)}
              </div>
              <div className="text-[9px] text-slate-500">Till Cash</div>
            </div>

            <div className="p-2.5 rounded-xl border border-slate-300 bg-indigo-50/50 text-slate-900">
              <div className="text-[10px] uppercase font-bold text-slate-600">Card / Digital</div>
              <div className="text-sm font-black font-mono text-indigo-700">
                {formatMoney(digitalTotal, settings.currencySymbol)}
              </div>
              <div className="text-[9px] text-slate-500">POS / JazzCash</div>
            </div>

            <div className="p-2.5 rounded-xl border border-slate-300 bg-amber-50/50 text-slate-900">
              <div className="text-[10px] uppercase font-bold text-slate-600">Credit / Khata</div>
              <div className="text-sm font-black font-mono text-amber-700">
                {formatMoney(creditTotal, settings.currencySymbol)}
              </div>
              <div className="text-[9px] text-slate-500">Receivable</div>
            </div>

            <div className="p-2.5 rounded-xl border border-slate-300 bg-rose-50/50 text-slate-900">
              <div className="text-[10px] uppercase font-bold text-slate-600">Discount Given</div>
              <div className="text-sm font-black font-mono text-rose-700">
                {formatMoney(totalDiscount, settings.currencySymbol)}
              </div>
              <div className="text-[9px] text-slate-500">Relief</div>
            </div>

            <div className="p-2.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900">
              <div className="text-[10px] uppercase font-bold text-slate-600">Total Items</div>
              <div className="text-sm font-black font-mono text-slate-800">
                {totalItems}
              </div>
              <div className="text-[9px] text-slate-500">Packs Dispensed</div>
            </div>
          </div>

          {/* Counter Breakdown & Employee Breakdown (2-column layout) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 print-break-inside-avoid">
            {/* Counter Summary */}
            <div className="border border-slate-300 rounded-xl overflow-hidden">
              <div className="bg-slate-100 px-3 py-1.5 font-black text-xs text-slate-900 border-b border-slate-300 flex items-center justify-between">
                <span>📍 COUNTER BREAKDOWN / کاؤنٹر سمری</span>
                <span className="text-[10px] font-mono">{Object.keys(counterMap).length} Counters</span>
              </div>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[10px]">
                  <tr>
                    <th className="py-1.5 px-3 text-left">Counter Name</th>
                    <th className="py-1.5 px-2 text-center">Bills</th>
                    <th className="py-1.5 px-2 text-center">Items</th>
                    <th className="py-1.5 px-3 text-right">Net Sales (PKR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {Object.entries(counterMap).map(([cnt, data]) => (
                    <tr key={cnt} className="hover:bg-slate-50">
                      <td className="py-1.5 px-3 font-bold">{cnt}</td>
                      <td className="py-1.5 px-2 text-center font-mono">{data.count}</td>
                      <td className="py-1.5 px-2 text-center font-mono">{data.items}</td>
                      <td className="py-1.5 px-3 text-right font-mono font-black text-emerald-700">
                        {formatMoney(data.revenue, settings.currencySymbol)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Employee Summary */}
            <div className="border border-slate-300 rounded-xl overflow-hidden">
              <div className="bg-slate-100 px-3 py-1.5 font-black text-xs text-slate-900 border-b border-slate-300 flex items-center justify-between">
                <span>👤 EMPLOYEE / CASHIER SUMMARY / ملازمین سمری</span>
                <span className="text-[10px] font-mono">{Object.keys(employeeMap).length} Staff</span>
              </div>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[10px]">
                  <tr>
                    <th className="py-1.5 px-3 text-left">Staff Name</th>
                    <th className="py-1.5 px-2 text-center">Bills</th>
                    <th className="py-1.5 px-2 text-center">Items</th>
                    <th className="py-1.5 px-3 text-right">Total Sold (PKR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {Object.entries(employeeMap).map(([emp, data]) => (
                    <tr key={emp} className="hover:bg-slate-50">
                      <td className="py-1.5 px-3 font-bold">{emp}</td>
                      <td className="py-1.5 px-2 text-center font-mono">{data.count}</td>
                      <td className="py-1.5 px-2 text-center font-mono">{data.items}</td>
                      <td className="py-1.5 px-3 text-right font-mono font-black text-emerald-700">
                        {formatMoney(data.revenue, settings.currencySymbol)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Detailed Transaction Ledger Table */}
          <div className="border border-slate-300 rounded-xl overflow-hidden print-break-inside-avoid">
            <div className="bg-slate-100 px-3 py-1.5 font-black text-xs text-slate-900 border-b border-slate-300 flex items-center justify-between">
              <span>🧾 DETAILED INVOICE TRANSACTIONS LEDGER ({sales.length} RECORDS)</span>
              <span className="text-[10px] font-mono">PKR Currency</span>
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-300 text-slate-600 text-[10px] uppercase">
                <tr>
                  <th className="py-2 px-2.5 text-left">Inv / Token</th>
                  <th className="py-2 px-2 text-left">Date & Time</th>
                  <th className="py-2 px-2 text-left">Counter</th>
                  <th className="py-2 px-2 text-left">Staff / Cashier</th>
                  <th className="py-2 px-2 text-left">Customer</th>
                  <th className="py-2 px-1 text-center">Items</th>
                  <th className="py-2 px-2 text-center">Mode</th>
                  <th className="py-2 px-2.5 text-right">Net Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sales.map((sale, idx) => (
                  <tr key={sale.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}>
                    <td className="py-1.5 px-2.5 font-mono font-bold text-emerald-800">
                      #{sale.invoiceNo}
                      {sale.tokenNo && <span className="ms-1 text-[9px] text-amber-700">({sale.tokenNo})</span>}
                    </td>
                    <td className="py-1.5 px-2 font-mono text-[10px] text-slate-600 whitespace-nowrap">
                      {new Date(sale.soldAt).toLocaleDateString('en-GB')} {new Date(sale.soldAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="py-1.5 px-2 font-semibold text-slate-800 whitespace-nowrap">
                      {sale.counterNo || 'Main Desk'}
                    </td>
                    <td className="py-1.5 px-2 text-slate-700 whitespace-nowrap">
                      {sale.salesmanName || sale.cashierName}
                    </td>
                    <td className="py-1.5 px-2 text-slate-900 font-medium truncate max-w-[120px]">
                      {sale.customerName}
                    </td>
                    <td className="py-1.5 px-1 text-center font-mono">
                      {sale.items.reduce((s, i) => s + (i.quantity || 0), 0)}
                    </td>
                    <td className="py-1.5 px-2 text-center uppercase text-[10px] font-bold">
                      {sale.paymentMode}
                    </td>
                    <td className="py-1.5 px-2.5 text-right font-mono font-black text-slate-950">
                      {formatMoney(sale.totalAmount, settings.currencySymbol)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300">
                <tr>
                  <td colSpan={5} className="py-2 px-3 text-right uppercase text-xs">
                    Grand Total ({sales.length} Invoices):
                  </td>
                  <td className="py-2 px-1 text-center font-mono text-xs">{totalItems}</td>
                  <td className="py-2 px-2 text-center text-xs">—</td>
                  <td className="py-2 px-2.5 text-right font-mono font-black text-emerald-800 text-sm">
                    {formatMoney(totalRevenue, settings.currencySymbol)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Signatures & Certification Block */}
          <div className="pt-8 border-t border-slate-300 grid grid-cols-3 gap-8 text-center text-xs text-slate-700 print-break-inside-avoid">
            <div className="space-y-8">
              <div className="border-b border-slate-400 w-3/4 mx-auto pb-6"></div>
              <div className="font-bold">
                <div>Counter Cashier / Dispenser</div>
                <div className="text-[10px] text-slate-500 mt-0.5">دستخط کاؤنٹر انچارج</div>
              </div>
            </div>

            <div className="space-y-8">
              <div className="border-b border-slate-400 w-3/4 mx-auto pb-6"></div>
              <div className="font-bold">
                <div>Head Accountant / Pharmacist</div>
                <div className="text-[10px] text-slate-500 mt-0.5">دستخط ہیڈ فارماسسٹ / اکاؤنٹنٹ</div>
              </div>
            </div>

            <div className="space-y-8">
              <div className="border-b border-slate-400 w-3/4 mx-auto pb-6"></div>
              <div className="font-bold">
                <div>Branch Manager / Director</div>
                <div className="text-[10px] text-slate-500 mt-0.5">دستخط برانچ ڈائریکٹر / ایڈمن</div>
              </div>
            </div>
          </div>

          {/* System Footer Note */}
          <div className="text-center text-[10px] text-slate-400 pt-2 border-t border-slate-100">
            Pharmigo Cloud Pharmacy ERP • System Generated Official Financial Audit Document • All Rights Reserved
          </div>
        </div>
      </div>
    </div>
  );
};
