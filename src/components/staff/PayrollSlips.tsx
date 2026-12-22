import React, { useState, useMemo } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { db } from '../../services/db.ts';
import { Employee, PayrollSlip, VoucherConfig } from '../../types/pharmacy.ts';
import { formatMoney } from '../../utils/money.ts';
import { InlineAddForm } from '../common/InlineAddForm.tsx';
import { 
  Wallet, Printer, CheckCircle2, UserCheck, X, Building2, 
  Receipt, FileText, Check, ShieldCheck, Trash2, Plus 
} from 'lucide-react';

export const PayrollSlips: React.FC = () => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const settings = db.getSettings();
  const voucherConfig = db.getVoucherConfig();
  const [empRefresh, setEmpRefresh] = useState(0);
  const employees = useMemo(() => db.getEmployees(), [empRefresh]);
  const [showAddStaff, setShowAddStaff] = useState(false);

  const monthOptions = useMemo(() => {
    const out: string[] = [];
    const now = new Date();
    for (let i = 0; i < 12; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      out.push(d.toLocaleString('en-US', { month: 'long', year: 'numeric' }));
    }
    return out;
  }, []);

  const [selectedMonth, setSelectedMonth] = useState(() =>
    new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' })
  );
  const [activePrintSlip, setActivePrintSlip] = useState<PayrollSlip | null>(null);
  const [printFormat, setPrintFormat] = useState<'a4' | 'a5' | '80mm_thermal'>(() => voucherConfig.paperFormat || 'a4');
  const [voucherRecipientType, setVoucherRecipientType] = useState<'salary' | 'supplier' | 'expense'>('salary');
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [genEmpId, setGenEmpId] = useState<string>(() => employees[0]?.id || '');
  const [genBonus, setGenBonus] = useState('0');
  const [genDeduction, setGenDeduction] = useState('0');
  const [genMode, setGenMode] = useState<'cash' | 'bank_transfer'>('cash');

  const [slips, setSlips] = useState<PayrollSlip[]>(() => db.getPayrollSlips());

  const handleGenerateSlipSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find(em => em.id === genEmpId) || employees[0];
    if (!emp) return;
    const basicSalary = Number(emp.salary) || 0;
    const bonus = Math.max(0, parseFloat(genBonus) || 0);
    const advanceDeduction = Math.max(0, parseFloat(genDeduction) || 0);
    const netPaid = Math.max(0, basicSalary + bonus - advanceDeduction);
    db.paySalary({
      id: `sal_${Date.now()}`,
      voucherNo: `VCH-${Math.floor(1000 + Math.random() * 9000)}`,
      employeeId: emp.id,
      employeeName: emp.name,
      employeeRole: emp.role,
      agencyId: emp.agencyId || 'central',
      agencyName: emp.agencyName || 'Main Branch / Central HQ',
      month: selectedMonth,
      baseSalary: basicSalary,
      bonus,
      commissionAmount: 0,
      deductions: advanceDeduction,
      netPaid,
      paymentMethod: genMode,
      paidBy: user?.fullName || 'Super Admin',
      paidAt: new Date().toISOString()
    });
    setSlips(db.getPayrollSlips());
    setShowGenerateModal(false);
    setGenBonus('0');
    setGenDeduction('0');
  };

  React.useEffect(() => {
    const handleUpdate = () => {
      setSlips(db.getPayrollSlips());
    };
    window.addEventListener('pharmigo_database_updated', handleUpdate);
    window.addEventListener('pharmigo_remote_sync', handleUpdate);
    return () => {
      window.removeEventListener('pharmigo_database_updated', handleUpdate);
      window.removeEventListener('pharmigo_remote_sync', handleUpdate);
    };
  }, []);

  const handleDeleteSlip = (id: string, name: string) => {
    if (window.confirm(`Delete payroll slip for "${name}"? / کیا آپ واقعی یہ پے رول سلپ حذف کرنا چاہتے ہیں؟`)) {
      db.deletePayrollSlip(id);
      setSlips(db.getPayrollSlips());
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Wallet className="w-6 h-6 text-emerald-500 dark:text-emerald-400" />
            <span>{t('nav_payroll')}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Generate monthly salary vouchers, allowances, deductions, and custom payment slips.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedMonth}
            onChange={e => setSelectedMonth(e.target.value)}
            className="py-2 px-3 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold font-mono shadow-sm cursor-pointer"
          >
            {monthOptions.map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              if (!genEmpId && employees[0]) setGenEmpId(employees[0].id);
              setShowGenerateModal(true);
            }}
            className="px-4 py-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-md flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Generate Slip</span>
          </button>
        </div>
      </div>

      {/* Payroll Slips Cards */}
      {(() => {
        const visibleSlips = slips.filter(s => !selectedMonth || s.month === selectedMonth);
        return visibleSlips.length === 0 ? (
        <div className="text-center py-16 bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-slate-200 dark:border-slate-800 p-8 space-y-3">
          <Wallet className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto" />
          <h3 className="text-base font-bold text-slate-700 dark:text-slate-300">
            No Payroll Slips Found for{' '}{selectedMonth} / کوئی پے رول سلپ موجود نہیں ہے
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Jab staff salaries disburse ki jayengi to unki verified salary vouchers aur payment slips yahan automatically show hongi.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {visibleSlips.map(slip => (
            <div
              key={slip.id}
              className="glass-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 transition-all space-y-4 flex flex-col justify-between shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                  <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-bold">{slip.month}</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                    <CheckCircle2 className="w-3 h-3" />
                    Disbursed
                  </span>
                </div>

                <div className="pt-3">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">{slip.employeeName}</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Mode: {slip.paymentMode}</p>
                </div>

                {/* Salary Breakdown */}
                <div className="space-y-1.5 pt-3 text-xs border-t border-slate-100 dark:border-slate-800 mt-3">
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Basic Salary:</span>
                    <span className="font-mono text-slate-900 dark:text-white font-bold">{formatMoney(slip.basicSalary, settings.currencySymbol)}</span>
                  </div>
                  {slip.bonus > 0 && (
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                      <span>Performance Bonus:</span>
                      <span className="font-mono">+{formatMoney(slip.bonus, settings.currencySymbol)}</span>
                    </div>
                  )}
                  {slip.advanceDeduction > 0 && (
                    <div className="flex justify-between text-rose-600 dark:text-rose-400 font-semibold">
                      <span>Advance Recovery:</span>
                      <span className="font-mono">-{formatMoney(slip.advanceDeduction, settings.currencySymbol)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-black text-slate-900 dark:text-white pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span>Net Disbursed:</span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400 text-sm font-black">
                      {formatMoney(slip.netPaid, settings.currencySymbol)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 mt-3">
                <button
                  onClick={() => {
                    setActivePrintSlip(slip);
                    setPrintFormat(voucherConfig.paperFormat || 'a4');
                    setVoucherRecipientType('salary');
                  }}
                  className="flex-1 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                >
                  <Printer className="w-3.5 h-3.5 text-emerald-500" />
                  Print Voucher
                </button>

                <button
                  onClick={() => handleDeleteSlip(slip.id, slip.employeeName)}
                  title="Delete Slip / سلپ حذف کریں"
                  className="p-2.5 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/20 transition-all cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      );
      })()}

      {/* --- SALARY & PAYMENT VOUCHER PRINT MODAL --- */}
      {activePrintSlip && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 sm:p-6 shadow-2xl space-y-4 my-auto">
            {/* Modal Top Bar (Screen Only) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800 no-print">
              <div>
                <h3 className="font-black text-slate-900 dark:text-white text-base flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-emerald-500" />
                  <span>Customizable Voucher Printer (واؤچر پرنٹر)</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Formatted using your custom Voucher Designer settings.
                </p>
              </div>

              {/* Format Switcher */}
              <div className="flex items-center gap-1.5 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setPrintFormat('a4')}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                    printFormat === 'a4'
                      ? 'bg-emerald-500 text-slate-950 font-black shadow'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  A4
                </button>
                <button
                  type="button"
                  onClick={() => setPrintFormat('a5')}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                    printFormat === 'a5'
                      ? 'bg-emerald-500 text-slate-950 font-black shadow'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  A5 Half
                </button>
                <button
                  type="button"
                  onClick={() => setPrintFormat('80mm_thermal')}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                    printFormat === '80mm_thermal'
                      ? 'bg-emerald-500 text-slate-950 font-black shadow'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  80mm Slip
                </button>
                <button
                  onClick={() => setActivePrintSlip(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white ms-2 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Voucher Paper Container */}
            <div className={`printable-voucher ${printFormat === '80mm_thermal' ? 'print-receipt-80mm max-w-[340px] mx-auto' : printFormat === 'a5' ? 'printable-voucher-a5 max-w-xl mx-auto' : 'w-full'} bg-white text-slate-950 p-5 sm:p-7 rounded-2xl border-2 border-slate-300 shadow-md space-y-4 font-sans text-xs`}>
              {/* Header */}
              <div className="text-center border-b-2 border-slate-900 pb-3 space-y-1">
                <h1 className="text-base font-black tracking-tight text-slate-950 uppercase">
                  {voucherConfig.organizationName || settings.businessName}
                </h1>
                {voucherConfig.organizationSubtitle && (
                  <p className="text-[10px] text-slate-600 font-medium">
                    {voucherConfig.organizationSubtitle}
                  </p>
                )}
                <p className="text-[9px] text-slate-500">
                  {voucherConfig.address || settings.address} • Ph: {voucherConfig.phone || settings.phone} {voucherConfig.ntn && `• ${voucherConfig.ntn}`}
                </p>

                <div className="mt-2 py-1 px-3 bg-slate-950 text-white rounded-lg inline-block">
                  <span className="text-[11px] font-black tracking-wider uppercase">
                    {voucherConfig.titleEn || 'SALARY PAYMENT VOUCHER'}
                  </span>
                  <span className="mx-1.5 text-slate-400 font-normal">|</span>
                  <span className="text-[11px] font-urdu font-bold">
                    {voucherConfig.titleUr || 'تنخواہ ادائیگی واؤچر'}
                  </span>
                </div>
              </div>

              {/* Payee Info */}
              <div className="grid grid-cols-2 gap-2 text-[10px] py-1 border-b border-slate-200">
                <div>
                  <div><strong>Voucher Ref:</strong> <span className="font-mono font-bold">VCH-{activePrintSlip.id.toUpperCase()}</span></div>
                  <div><strong>Payee Name:</strong> <span className="font-bold">{activePrintSlip.employeeName}</span></div>
                  <div><strong>Billing Month:</strong> <span>{activePrintSlip.month}</span></div>
                </div>
                <div className="text-end">
                  <div><strong>Disbursement Date:</strong> <span className="font-mono">{activePrintSlip.paidOn}</span></div>
                  <div><strong>Payment Mode:</strong> <span className="font-bold font-mono uppercase">{activePrintSlip.paymentMode}</span></div>
                  <div><strong>Branch / Agency:</strong> <span>Main Quetta Branch</span></div>
                </div>
              </div>

              {/* Items Breakdown Table */}
              <table className="w-full border-collapse border border-slate-900 text-[10px]">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-900 font-bold">
                    <th className="border border-slate-900 py-1 px-2 text-start">Particulars / Details (تفصیل)</th>
                    <th className="border border-slate-900 py-1 px-2 text-end">Amount ({settings.currencySymbol})</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-slate-900 py-1 px-2 font-medium">Basic Monthly Remuneration ({activePrintSlip.month})</td>
                    <td className="border border-slate-900 py-1 px-2 text-end font-mono font-bold">{formatMoney(activePrintSlip.basicSalary, settings.currencySymbol)}</td>
                  </tr>
                  {activePrintSlip.bonus > 0 && (
                    <tr>
                      <td className="border border-slate-900 py-1 px-2 font-medium text-emerald-800">Performance Incentive & Bonus</td>
                      <td className="border border-slate-900 py-1 px-2 text-end font-mono font-bold text-emerald-800">+{formatMoney(activePrintSlip.bonus, settings.currencySymbol)}</td>
                    </tr>
                  )}
                  {activePrintSlip.advanceDeduction > 0 && (
                    <tr>
                      <td className="border border-slate-900 py-1 px-2 font-medium text-rose-800">Advance Salary Adjustment / Recovery</td>
                      <td className="border border-slate-900 py-1 px-2 text-end font-mono font-bold text-rose-800">-{formatMoney(activePrintSlip.advanceDeduction, settings.currencySymbol)}</td>
                    </tr>
                  )}
                  <tr className="bg-slate-100 font-bold border-t-2 border-slate-900">
                    <td className="border border-slate-900 py-1.5 px-2 text-start font-black">NET DISBURSED AMOUNT (صاف ادا شدہ رقم)</td>
                    <td className="border border-slate-900 py-1.5 px-2 text-end font-mono font-black text-sm text-slate-950">
                      {formatMoney(activePrintSlip.netPaid, settings.currencySymbol)}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Urdu Declaration */}
              {voucherConfig.showUrduDeclaration && (
                <div dir="rtl" className="p-2 rounded-lg bg-slate-50 border border-slate-300 text-end font-urdu text-[11px] leading-relaxed text-slate-800">
                  <p className="whitespace-pre-wrap break-words">{voucherConfig.urduDeclarationText}</p>
                </div>
              )}

              {/* Signature Blocks */}
              <div className="pt-6 grid grid-cols-4 gap-2 text-[9px] text-center font-bold text-slate-700">
                <div>
                  <div className="border-b border-slate-900 mb-1"></div>
                  <span>{voucherConfig.preparedByTitle || 'Prepared By'}</span>
                </div>
                <div>
                  <div className="border-b border-slate-900 mb-1"></div>
                  <span>{voucherConfig.checkedByTitle || 'Checked By'}</span>
                </div>
                <div>
                  <div className="border-b border-slate-900 mb-1"></div>
                  <span>{voucherConfig.approvedByTitle || 'Approved By'}</span>
                </div>
                <div>
                  <div className="border-b border-slate-900 mb-1"></div>
                  <span>{voucherConfig.receivedByTitle || 'Payee Signature'}</span>
                </div>
              </div>
            </div>

            {/* Bottom Actions Bar (Screen Only) */}
            <div className="flex items-center gap-3 pt-2 no-print">
              <button
                type="button"
                onClick={handlePrint}
                className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer transition-all hover:scale-[1.01]"
              >
                <Printer className="w-4 h-4" />
                <span>Print Voucher Now ({printFormat.toUpperCase()})</span>
              </button>

              <button
                type="button"
                onClick={() => setActivePrintSlip(null)}
                className="px-5 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Generate Salary Slip Modal (#60) */}
      {showGenerateModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-black text-slate-900 dark:text-white text-base">Generate Salary Slip ({selectedMonth})</h3>
              <button type="button" onClick={() => setShowGenerateModal(false)} className="text-slate-400 hover:text-slate-900 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleGenerateSlipSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">Select Staff Member *</label>
                <select
                  value={genEmpId}
                  onChange={e => {
                    if (e.target.value === '__add_new_staff__') { setShowAddStaff(true); return; }
                    setGenEmpId(e.target.value);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                >
                  {employees.map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.role}) — Base: {formatMoney(emp.salary || 0, settings.currencySymbol)}
                    </option>
                  ))}
                  <option value="__add_new_staff__">+ Naya Staff Add Karein</option>
                </select>
                {showAddStaff && (
                  <InlineAddForm
                    fields={[
                      { key: 'name', label: 'Staff name', required: true },
                      { key: 'phone', label: 'Phone', type: 'tel', placeholder: '0300-1234567' },
                      { key: 'salary', label: 'Monthly salary (Rs)', type: 'number', required: true },
                    ]}
                    onCancel={() => setShowAddStaff(false)}
                    onSave={v => {
                      const emp: Employee = {
                        id: 'emp_' + Date.now(),
                        name: v.name.trim(),
                        phone: (v.phone || '').trim(),
                        role: 'Counter Sales',
                        salary: Math.max(0, parseFloat(v.salary) || 0),
                        salaryType: 'monthly',
                        canLogin: false,
                        joinDate: new Date().toISOString().split('T')[0],
                        isActive: true,
                        agencyId: user.agencyId,
                      };
                      db.saveEmployee(emp);
                      setEmpRefresh(k => k + 1);
                      setGenEmpId(emp.id);
                      setShowAddStaff(false);
                    }}
                  />
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">Bonus ({settings.currencySymbol})</label>
                  <input
                    type="number"
                    min="0"
                    value={genBonus}
                    onChange={e => setGenBonus(e.target.value)}
                    className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">Deduction ({settings.currencySymbol})</label>
                  <input
                    type="number"
                    min="0"
                    value={genDeduction}
                    onChange={e => setGenDeduction(e.target.value)}
                    className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">Payment Mode</label>
                <select
                  value={genMode}
                  onChange={e => setGenMode(e.target.value as 'cash' | 'bank_transfer')}
                  className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                >
                  <option value="cash">Cash Disbursement</option>
                  <option value="bank_transfer">Bank Transfer</option>
                </select>
              </div>
              <button type="submit" className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer">
                Disburse &amp; Generate Slip
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
