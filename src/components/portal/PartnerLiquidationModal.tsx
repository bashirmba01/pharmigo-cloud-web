import React, { useState, useMemo } from 'react';
import { db } from '../../services/db.ts';
import { formatMoney } from '../../utils/money.ts';
import { AgencyBranch } from '../../types/pharmacy.ts';
import { sound } from '../../services/soundService.ts';
import { 
  AlertOctagon, Printer, X, ShieldAlert, CheckCircle2, 
  Building2, User, Phone, MapPin, Calendar, FileText, 
  DollarSign, Boxes, Wallet, Receipt, Trash2
} from 'lucide-react';

interface PartnerLiquidationModalProps {
  isOpen: boolean;
  onClose: () => void;
  agency: AgencyBranch | null;
  onConfirmLiquidation: (agencyId: string) => void;
}

export const PartnerLiquidationModal: React.FC<PartnerLiquidationModalProps> = ({
  isOpen,
  onClose,
  agency,
  onConfirmLiquidation
}) => {
  const [confirmedCheckbox, setConfirmedCheckbox] = useState(false);
  const [liquidationNotes, setLiquidationNotes] = useState('Mutual settlement agreement signed. Branch assets and warehouse stock reconciled.');

  if (!isOpen || !agency) return null;

  // Compute live liquidation figures
  const audit = useMemo(() => {
    const products = db.getProducts().filter(p => p.agencyId === agency.id);
    const batches = db.getBatches().filter(b => b.agencyId === agency.id || products.some(p => p.id === b.productId));
    const stockPacks = batches.reduce((sum, b) => sum + b.stockQty, 0);
    const stockValuation = batches.reduce((sum, b) => sum + (b.stockQty * (b.tp || b.salePrice * 0.85)), 0);

    const sales = db.getSales(agency.id);
    const totalSalesRs = sales.reduce((sum, s) => sum + s.totalAmount, 0);

    const expenses = db.getExpenses().filter(e => e.agencyId === agency.id);
    const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);

    const employees = db.getEmployees().filter(e => e.agencyId === agency.id);
    const salaries = db.getSalaryPayments(agency.id);
    const totalSalariesPaid = salaries.reduce((sum, s) => sum + s.netPaid, 0);

    const customers = db.getCustomers(agency.id);
    const totalCustomerDue = customers.reduce((sum, c) => sum + c.currentDue, 0);

    const dailyStats = db.getBranchDailyStats(agency.id);
    const cashInVault = dailyStats.managerVaultCash || 0;

    const initialInv = agency.initialInvestment || 0;
    
    // Financial share
    const allFinancials = db.getMultiAgencyFinancials();
    const financialRecord = allFinancials.find(f => f.agency.id === agency.id);
    const partnerProfitShare = financialRecord ? financialRecord.partnerProfitShare : 0;

    // Net settlement balance: Capital + Partner's Profit - Liabilities / Dues Handed Over
    const netSettlementBalance = initialInv + partnerProfitShare + cashInVault;

    return {
      productsCount: products.length,
      batchesCount: batches.length,
      stockPacks,
      stockValuation,
      salesCount: sales.length,
      totalSalesRs,
      totalExpenses,
      employeesCount: employees.length,
      totalSalariesPaid,
      totalCustomerDue,
      cashInVault,
      initialInv,
      partnerProfitShare,
      netSettlementBalance
    };
  }, [agency]);

  const handleExecuteLiquidation = () => {
    if (!confirmedCheckbox) return;
    sound.playNotificationChime();
    onConfirmLiquidation(agency.id);
  };

  const handlePrintReport = () => {
    window.print();
  };

  const todayStr = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-3xl p-5 sm:p-7 max-w-3xl w-full shadow-2xl space-y-5 my-auto max-h-[92vh] overflow-y-auto">
        
        {/* Top Warning Banner - Hidden on Print */}
        <div className="no-print flex items-start justify-between gap-3 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-rose-500/20 text-rose-600 dark:text-rose-400 mt-0.5">
              <AlertOctagon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-rose-700 dark:text-rose-400 text-sm">
                Partner Dissolution & Formal Liquidation Approval
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                حتمی تصفیہ، فائنل آڈٹ رپورٹ اور شراکت داری کا قانونی خاتمہ۔ براہ کرم ڈیٹا پرنٹ کر کے محفوظ کریں قبل از ڈیلیٹ۔
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* PRINTABLE AUDIT REPORT CONTAINER */}
        <div id="partner-liquidation-report" className="printable-agency-cashmemo p-6 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-6 text-slate-900 dark:text-white">
          
          {/* Official Document Header */}
          <div className="border-b-2 border-slate-300 dark:border-slate-700 pb-4 text-center space-y-1.5 relative">
            <div className="text-[11px] uppercase tracking-widest font-black text-emerald-600 dark:text-emerald-400">
              PHARMIGO CLOUD ERP • ENTERPRISE HEALTHCARE GROUP
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
              PARTNERSHIP DISSOLUTION & FINAL SETTLEMENT AUDIT REPORT
            </h2>
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
              دستاویز برائے حتمی تصفیہ حسابات، اثاثہ جات اور فراغت نامہ برانچ شراکت دار
            </div>
            <div className="text-[11px] font-mono text-slate-500 pt-1">
              Ref No: <span className="font-bold text-slate-800 dark:text-slate-200">LIQ-{agency.code}-{Date.now().toString().slice(-6)}</span> • Audit Date: <span className="font-bold text-slate-800 dark:text-slate-200">{todayStr}</span>
            </div>
          </div>

          {/* Partner & Branch Particulars */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400">Branch Name</div>
              <div className="font-black text-slate-900 dark:text-white text-sm">{agency.name}</div>
              <div className="text-[10px] text-slate-500 font-mono">Branch Code: {agency.code}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400">Partner Full Name</div>
              <div className="font-black text-slate-900 dark:text-white text-sm">{agency.partnerName}</div>
              <div className="text-[10px] text-slate-500">Phone: {agency.phone}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400">CNIC / Legal ID</div>
              <div className="font-mono font-bold text-slate-800 dark:text-slate-200">{agency.partnerCnic || '54400-1234567-1'}</div>
              <div className="text-[10px] text-slate-500">City: {agency.city || 'Quetta'}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400">Date Joined</div>
              <div className="font-mono font-medium text-slate-800 dark:text-slate-200">{agency.dateJoined || '2026-01-01'}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400">Partnership Model</div>
              <div className="font-bold text-indigo-600 dark:text-indigo-400 capitalize">{agency.partnerRoleType?.replace('_', ' ') || 'Operating Branch'}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400">Profit Terms</div>
              <div className="font-bold text-purple-600 dark:text-purple-400">
                {agency.profitShareModel === 'equal' ? 'Equal 25%' : agency.profitShareModel === 'equity_percent' ? `${agency.equityPercent}% Equity` : `${agency.marginPercent}% Margin`}
              </div>
            </div>
          </div>

          {/* Detailed Financial Balance Sheet Table */}
          <div className="space-y-2">
            <h4 className="text-xs font-black uppercase text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <DollarSign className="w-4 h-4 text-emerald-500" />
              <span>Final Liquidation Financial Statement (تفصیلی مالیاتی گوشوارہ)</span>
            </h4>

            <div className="overflow-x-auto rounded-xl border border-slate-300 dark:border-slate-800 text-xs">
              <table className="w-full text-start divide-y divide-slate-200 dark:divide-slate-800">
                <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 font-bold uppercase text-[10px]">
                  <tr>
                    <th className="p-2.5 text-start">Accounting Head / تفاصیل حساب</th>
                    <th className="p-2.5 text-start">Branch Metric / ریکارڈ</th>
                    <th className="p-2.5 text-end">Audit Valuation (PKR)</th>
                    <th className="p-2.5 text-center">Settlement Treatment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-medium">
                  <tr>
                    <td className="p-2.5 font-bold text-slate-900 dark:text-white">1. Initial Capital Invested (اصل سرمایہ کاری)</td>
                    <td className="p-2.5 text-slate-500">Paid at partnership inception</td>
                    <td className="p-2.5 text-end font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      Rs. {formatMoney(audit.initialInv)}
                    </td>
                    <td className="p-2.5 text-center text-[10px] font-bold text-emerald-600">Refundable Capital</td>
                  </tr>

                  <tr>
                    <td className="p-2.5 font-bold text-slate-900 dark:text-white">2. Cumulative Profit Share (منافع حصہ داری)</td>
                    <td className="p-2.5 text-slate-500">Net earned from business operations</td>
                    <td className="p-2.5 text-end font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      Rs. {formatMoney(audit.partnerProfitShare)}
                    </td>
                    <td className="p-2.5 text-center text-[10px] font-bold text-emerald-600">Credit to Partner</td>
                  </tr>

                  <tr>
                    <td className="p-2.5 font-bold text-slate-900 dark:text-white">3. Physical Medicine Stock (موجود اسٹاک مالیت)</td>
                    <td className="p-2.5 text-slate-500">{audit.stockPacks} packs ({audit.productsCount} products)</td>
                    <td className="p-2.5 text-end font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      Rs. {formatMoney(audit.stockValuation)}
                    </td>
                    <td className="p-2.5 text-center text-[10px] font-bold text-indigo-600">Surrendered to Main HQ</td>
                  </tr>

                  <tr>
                    <td className="p-2.5 font-bold text-slate-900 dark:text-white">4. Cash in Safe Vault / Drawer (موجود کیش تجوری)</td>
                    <td className="p-2.5 text-slate-500">Physical drawer cash verified</td>
                    <td className="p-2.5 text-end font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      Rs. {formatMoney(audit.cashInVault)}
                    </td>
                    <td className="p-2.5 text-center text-[10px] font-bold text-cyan-600">Reconciled to Till</td>
                  </tr>

                  <tr>
                    <td className="p-2.5 font-bold text-slate-900 dark:text-white">5. Client Khata Receivables (مارکیٹ ادھار وصولی)</td>
                    <td className="p-2.5 text-slate-500">Outstanding from local doctors & stores</td>
                    <td className="p-2.5 text-end font-mono font-bold text-amber-600 dark:text-amber-400">
                      Rs. {formatMoney(audit.totalCustomerDue)}
                    </td>
                    <td className="p-2.5 text-center text-[10px] font-bold text-amber-600">Transferred to Main HQ</td>
                  </tr>

                  <tr>
                    <td className="p-2.5 font-bold text-slate-900 dark:text-white">6. Branch Staff Salaries Disbursed (ادا شدہ تنخواہیں)</td>
                    <td className="p-2.5 text-slate-500">{audit.employeesCount} staff settled locally</td>
                    <td className="p-2.5 text-end font-mono font-bold text-slate-600 dark:text-slate-400">
                      Rs. {formatMoney(audit.totalSalariesPaid)}
                    </td>
                    <td className="p-2.5 text-center text-[10px] font-bold text-slate-500">Cleared / No Liability</td>
                  </tr>

                  <tr className="bg-emerald-500/10 font-bold border-t-2 border-emerald-500/30">
                    <td className="p-3 text-slate-900 dark:text-white text-sm" colSpan={2}>
                      TOTAL NET SETTLEMENT PAYOUT (صافی قابل ادائیگی / واپسی رقم):
                    </td>
                    <td className="p-3 text-end font-mono font-black text-emerald-700 dark:text-emerald-300 text-base">
                      Rs. {formatMoney(audit.netSettlementBalance)}
                    </td>
                    <td className="p-3 text-center text-[11px] font-black text-emerald-700 dark:text-emerald-300 uppercase">
                      FINAL REFUND
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Legal Handover Statement */}
          <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] space-y-1.5 text-slate-600 dark:text-slate-300 leading-relaxed">
            <div className="font-bold text-slate-800 dark:text-slate-200">Legal Handover & Mutual Clearance (فراغت نامہ):</div>
            <p>
              It is hereby officially certified that the business partnership between <strong>{agency.partnerName}</strong> and <strong>Pharmigo Enterprise Cloud ERP</strong> for the branch <strong>{agency.name} ({agency.code})</strong> has been mutually concluded on this date <strong>{todayStr}</strong>. Physical inventory, medicine batches, active counters, client registers, and safe vault cash have been audited. Neither party holds any remaining undisclosed claims or liabilities against each other.
            </p>
            <p className="font-urdu text-[12px] pt-1">
              تصدیق کی جاتی ہے کہ پارٹنر اور ہیڈ آفس کے مابین تمام حساب کتاب، کیش، ادویات کا اسٹاک اور کھاتہ جات مکمل جانچ کے بعد تصفیہ پا چکے ہیں اور اب کوئی بقایا جات واجب الادا نہیں ہیں۔
            </p>
          </div>

          {/* Signatures Block */}
          <div className="grid grid-cols-3 gap-4 pt-6 border-t border-slate-300 dark:border-slate-700 text-center text-xs">
            <div className="space-y-8">
              <div className="border-b border-dashed border-slate-400 dark:border-slate-600 h-8" />
              <div>
                <div className="font-bold text-slate-900 dark:text-white">HQ Managing Director</div>
                <div className="text-[10px] text-slate-500">دستخط و مہر ہیڈ آفس</div>
              </div>
            </div>

            <div className="space-y-8">
              <div className="border-b border-dashed border-slate-400 dark:border-slate-600 h-8" />
              <div>
                <div className="font-bold text-slate-900 dark:text-white">{agency.partnerName}</div>
                <div className="text-[10px] text-slate-500">دستخط برانچ پارٹنر</div>
              </div>
            </div>

            <div className="space-y-8">
              <div className="border-b border-dashed border-slate-400 dark:border-slate-600 h-8" />
              <div>
                <div className="font-bold text-slate-900 dark:text-white">Senior Legal Auditor</div>
                <div className="text-[10px] text-slate-500">دستخط آڈیٹر و گواہ</div>
              </div>
            </div>
          </div>

        </div>

        {/* Bottom Interactive Controls - Hidden on Print */}
        <div className="no-print space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs">
            <input
              type="checkbox"
              id="confirmLiquidation"
              checked={confirmedCheckbox}
              onChange={(e) => setConfirmedCheckbox(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded text-rose-600 focus:ring-rose-500 cursor-pointer"
            />
            <label htmlFor="confirmLiquidation" className="font-bold text-slate-800 dark:text-slate-200 cursor-pointer">
              I confirm that physical medicine stocks, safe vault cash, and client ledger books have been completely audited, verified, and settled.
              <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400 mt-0.5">
                میں تصدیق کرتا ہوں کہ تمام اسٹاک اور کھاتہ جات آڈٹ ہو چکے ہیں اور اس برانچ کو مکمل طور پر ڈیلیٹ کیا جا سکتا ہے۔
              </span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              onClick={handlePrintReport}
              className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center gap-2 cursor-pointer transition-colors shadow-sm"
            >
              <Printer className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Print Official Liquidation Audit Sheet (پرنٹ رپورٹ)</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                onClick={onClose}
                className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleExecuteLiquidation}
                disabled={!confirmedCheckbox}
                className="py-2.5 px-5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-black text-xs flex items-center gap-1.5 shadow-lg shadow-rose-600/30 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:scale-[1.02]"
              >
                <Trash2 className="w-4 h-4" />
                <span>Confirm & Remove Partner (پارٹنر حتمی حذف کریں)</span>
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
