import React, { useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { db } from '../../services/db.ts';
import { NarcoticLog } from '../../types/pharmacy.ts';
import { ShieldAlert, Search, Printer, FileCheck2, User, Stethoscope, Plus, X, AlertTriangle, Scale } from 'lucide-react';
import { buildControlledReconciliation, controlledLogMissingFields } from '../../utils/advancedPharmacy.ts';
import { getLocalDateKey } from '../../utils/dateTime.ts';

export const NarcoticRegister: React.FC = () => {
  const { t, tr4 } = useLanguage();
  const settings = db.getSettings();
  const [logs, setLogs] = useState<NarcoticLog[]>(() => db.getNarcoticLogs());
  const [search, setSearch] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [formError, setFormError] = useState('');
  const [newLog, setNewLog] = useState({
    prescriptionNo: '',
    doctorName: '',
    doctorPmdc: '',
    patientName: '',
    patientCnic: '',
    patientPhone: '',
    medicineName: '',
    batchNo: '',
    quantityDispensed: 1,
    dispensedBy: 'Pharmacist / Staff',
    batchId: '',
    deductStock: true
  });
  const [movements, setMovements] = useState(() => db.getControlledMovements());
  const controlledBatches = db.getBatches().filter(b => db.getProducts().find(prod => prod.id === b.productId)?.isNarcotic);
  const reconciliation = buildControlledReconciliation(db.getBatches(), db.getProducts(), logs, movements);
  const incompleteCount = logs.filter(l => controlledLogMissingFields(l).length > 0).length;

  const handleAddManualLog = (e: React.FormEvent) => {
    e.preventDefault();
    const batch = controlledBatches.find(b => b.id === newLog.batchId);
    const qty = Number(newLog.quantityDispensed) || 0;
    if (!batch) { setFormError('Narcotic batch select karna lazmi hai.'); return; }
    if (!newLog.prescriptionNo.trim() || !newLog.doctorName.trim() || !newLog.doctorPmdc.trim() || !newLog.patientName.trim() || !newLog.patientCnic.trim()) {
      setFormError('Prescription, doctor, PMDC, patient aur CNIC sab lazmi hain.');
      return;
    }
    if (qty <= 0 || (newLog.deductStock && qty > batch.stockQty)) { setFormError(`Quantity 1-${batch.stockQty} packs ke darmiyan honi chahiye.`); return; }
    const entry: NarcoticLog = {
      id: 'narc_' + Date.now(),
      date: new Date().toISOString(),
      invoiceNo: 'MANUAL-' + Date.now().toString().slice(-8),
      prescriptionNo: newLog.prescriptionNo.trim(),
      doctorName: newLog.doctorName.trim(),
      doctorPmdc: newLog.doctorPmdc.trim(),
      patientName: newLog.patientName.trim(),
      patientCnic: newLog.patientCnic.trim(),
      patientPhone: newLog.patientPhone.trim(),
      medicineName: batch.productName,
      batchNo: batch.batchNo,
      quantityDispensed: qty,
      dispensedBy: newLog.dispensedBy.trim() || 'Pharmacist',
      productId: batch.productId,
      batchId: batch.id,
      unitType: 'pack',
    };
    const result = db.recordManualControlledDispensing(entry, newLog.deductStock);
    if (!result.success) { setFormError(result.message); return; }
    setLogs(db.getNarcoticLogs());
    setMovements(db.getControlledMovements());
    setShowAddModal(false);
    setFormError('');
    setNewLog({
      prescriptionNo: '',
      doctorName: '',
      doctorPmdc: '',
      patientName: '',
      patientCnic: '',
      patientPhone: '',
      medicineName: '',
      batchNo: '',
      quantityDispensed: 1,
      dispensedBy: 'Pharmacist / Staff',
      batchId: '',
      deductStock: true
    });
  };

  const q = search.toLowerCase().trim();
  const filteredLogs = logs.filter(l => !q || [l.patientName, l.patientCnic, l.doctorName, l.doctorPmdc, l.prescriptionNo, l.medicineName, l.batchNo, l.invoiceNo, l.dispensedBy].some(v => String(v || '').toLowerCase().includes(q)));
  const printLogs = logs;
  const handlePrintRegister = () => {
    const w = window.open('', '_blank', 'width=900,height=700');
    if (!w) { window.print(); return; }
    const rows = printLogs.map(l => `<tr><td>${getLocalDateKey(l.date)}</td><td>${l.invoiceNo}</td><td>${l.prescriptionNo || ''}</td><td>${l.medicineName} [${l.batchNo}]</td><td>${l.quantityDispensed}</td><td>${l.doctorName} (${l.doctorPmdc || ''})</td><td>${l.patientName} ${l.patientCnic}</td><td>${l.dispensedBy}</td></tr>`).join('');
    w.document.write(`<html><head><title>Narcotic Register</title><style>body{font-family:Arial,sans-serif;font-size:11px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #999;padding:4px}</style></head><body><h2>${settings.businessName}</h2><p>Controlled / Narcotic Drug Dispensing Inspection Register — DSL ${settings.drugLicenseNo || ''}</p><table><thead><tr><th>Date</th><th>Invoice</th><th>Rx</th><th>Medicine</th><th>Qty</th><th>Doctor</th><th>Patient</th><th>Pharmacist</th></tr></thead><tbody>${rows}</tbody></table><script>window.onload=()=>window.print()</script></body></html>`);
    w.document.close();
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl lg:text-2xl font-black text-white flex items-center gap-2">
              <ShieldAlert className="w-6 h-6 text-indigo-400" />
              <span>{t('nav_narcotics')}</span>
            </h2>
            <span className="px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-[10px] font-black">
              DRAP SCHEDULE G
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Statutory inspection register for psychotropic, narcotic, and controlled medicines dispensing.
          </p>
        </div>

        <div className="flex items-center gap-2 no-print">
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ Add Entry</span>
          </button>
          <button
            type="button"
            onClick={handlePrintRegister}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-lg shadow-indigo-600/20 transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Print Inspection Register
          </button>
        </div>
      </div>

      {/* Search & Notice */}
      <div className="glass-card rounded-2xl p-4 border border-slate-800 space-y-3 no-print">
        <div className="relative">
          <Search className="w-4 h-4 absolute inset-y-0 start-3.5 my-auto text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by Patient Name, CNIC, Doctor PMDC, or Medicine..."
            className="w-full ps-10 pe-4 py-2 rounded-xl bg-slate-800/80 border border-slate-700/80 text-white placeholder-slate-400 text-xs focus:outline-none focus:border-indigo-500 font-mono"
          />
        </div>

        <div className="flex items-center gap-2 text-[11px] text-indigo-300 bg-indigo-500/10 p-2.5 rounded-xl border border-indigo-500/20">
          <FileCheck2 className="w-4 h-4 flex-shrink-0" />
          <span>Every transaction includes doctor prescription reference and customer CNIC in full compliance with the Drug Act 1976.</span>
        </div>
      </div>

      {/* Logs Table */}
      {/* Controlled balance summary (Master round) */}
      <div className="glass-card rounded-2xl p-4 border border-slate-800 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <Scale className="w-4 h-4 text-indigo-400" />
          <span className="text-xs font-black text-white">Controlled Batch Balances</span>
          <span className="text-[11px] text-slate-400">physical stock vs controlled ledger — full reconciliation, receipts and adjustments live in Advanced Pharmacy → Controlled Register.</span>
          {incompleteCount > 0 && (
            <span className="ms-auto inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 px-2 py-0.5 text-[11px] font-black">
              <AlertTriangle className="w-3.5 h-3.5" /> {incompleteCount} incomplete entr{incompleteCount === 1 ? 'y' : 'ies'}
            </span>
          )}
        </div>
        {reconciliation.length === 0 ? (
          <p className="text-xs text-slate-500 mt-2">No controlled batches yet — mark a product as Schedule-G / narcotic in Inventory.</p>
        ) : (
          <div className="flex flex-wrap gap-2 mt-3">
            {reconciliation.map(r => (
              <span key={r.batchId} className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold ${r.variance === 0 ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-300'}`}>
                {r.productName} · {r.batchNo}: stock {r.physicalStock} / ledger {r.ledgerBalance}{r.variance !== 0 ? ` (variance ${r.variance > 0 ? '+' : ''}${r.variance})` : ''}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="glass-card rounded-3xl p-5 border border-slate-800 overflow-x-auto">
        <div className="print-only text-center mb-6 hidden">
          <h1 className="text-xl font-bold">{settings.businessName}</h1>
          <p className="text-xs">Controlled / Narcotic Drug Dispensing Inspection Register</p>
          <p className="text-[10px]">Drug Sale License: {settings.drugLicenseNo}</p>
        </div>

        <table className="w-full min-w-[600px] text-xs text-start">
          <thead>
            <tr className="text-slate-400 border-b border-slate-800 text-[11px]">
              <th className="pb-3 text-start font-bold">Date & Time</th>
              <th className="pb-3 text-start font-bold">Invoice #</th>
              <th className="pb-3 text-start font-bold">Rx No</th>
              <th className="pb-3 text-start font-bold">Medicine [Batch]</th>
              <th className="pb-3 text-center font-bold">Qty</th>
              <th className="pb-3 text-start font-bold">Prescribing Doctor</th>
              <th className="pb-3 text-start font-bold">Patient Details</th>
              <th className="pb-3 text-start font-bold">Pharmacist</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/50">
            {filteredLogs.map(log => (
              <tr key={log.id} className="hover:bg-slate-800/30 transition-colors">
                <td className="py-3 text-slate-400 font-mono text-[11px]">
                  {new Date(log.date).toLocaleString()}
                </td>
                <td className="py-3 font-mono font-bold text-emerald-400">
                  {log.invoiceNo}
                </td>
                <td className="py-3 font-mono text-amber-300 text-[11px]">
                  {log.prescriptionNo || '—'}
                </td>
                <td className="py-3">
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <span>{log.medicineName}</span>
                    {controlledLogMissingFields(log).length > 0 && (
                      <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[9px] font-black" title={`Missing: ${controlledLogMissingFields(log).join(', ')}`}>
                        INCOMPLETE
                      </span>
                    )}
                    <span className="px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-300 text-[9px] font-mono">
                      {log.batchNo}
                    </span>
                  </div>
                </td>
                <td className="py-3 text-center font-mono font-bold text-white">
                  {log.quantityDispensed}
                </td>
                <td className="py-3">
                  <div className="font-semibold text-slate-200 flex items-center gap-1">
                    <Stethoscope className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{log.doctorName}</span>
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    {log.doctorPmdc && !/PMDC-VERIFIED|Unverified/i.test(log.doctorPmdc) ? log.doctorPmdc : 'PMDC Pending Entry'}
                  </div>
                </td>
                <td className="py-3">
                  <div className="font-bold text-slate-200 flex items-center gap-1">
                    <User className="w-3.5 h-3.5 text-amber-400" />
                    <span>{log.patientName}</span>
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono" dir="ltr">
                    CNIC: {log.patientCnic}{log.patientPhone ? ` • ${log.patientPhone}` : ''}
                  </div>
                </td>
                <td className="py-3 text-slate-300 font-medium">
                  {log.dispensedBy}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {filteredLogs.length === 0 && (
          <div className="flex flex-col items-center justify-center text-center py-14 px-4 no-print">
            <div className="w-16 h-16 rounded-3xl bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center mb-4">
              <ShieldAlert className="w-8 h-8 text-indigo-400" />
            </div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              {logs.length === 0
                ? tr4('No narcotic dispensing records yet', 'ابھی تک کوئی نارکوٹک اندراج نہیں', 'تر اوسه د نشه یي توکو ثبت نشته', 'لا توجد سجلات صرف مخدرات بعد')
                : tr4('No records match your search', 'آپ کی تلاش سے کوئی ریکارڈ نہیں ملا', 'ستاسو لټون سره هیڅ ریکارډ ونه موندل شو', 'لا توجد سجلات مطابقة لبحثك')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 max-w-md leading-relaxed">
              {logs.length === 0
                ? tr4(
                    'Schedule-G and controlled medicines dispensed at the POS are recorded here automatically with prescription, doctor PMDC and patient CNIC. You can also add a manual entry for past dispensing.',
                    'POS پر دی گئی Schedule-G اور کنٹرولڈ ادویات نسخے، ڈاکٹر PMDC اور مریض CNIC کے ساتھ خودکار طور پر یہاں درج ہوتی ہیں۔ پرانی فراہمی کے لیے دستی اندراج بھی کر سکتے ہیں۔',
                    'په POS کې ورکړل شوي Schedule-G او کنټرول شوي درمل په اوتومات ډول دلته ثبتېږي. د پخوانیو لپاره لاسي ثبت هم کولی شئ.',
                    'تُسجل الأدوية الخاضعة للرقابة المصروفة في نقطة البيع هنا تلقائياً مع الوصفة وبيانات المريض. يمكنك أيضاً إضافة إدخال يدوي.'
                  )
                : tr4(
                    'Try a different patient name, CNIC, doctor or medicine — or clear the search to see the full register.',
                    'کوئی اور مریض نام، CNIC، ڈاکٹر یا دوا آزمائیں — یا مکمل رجسٹر دیکھنے کے لیے تلاش صاف کریں۔',
                    'بل نوم، CNIC، ډاکټر یا درمل وازمویئ — یا لټون پاک کړئ.',
                    'جرّب اسماً أو دواءً آخر — أو امسح البحث لعرض السجل الكامل.'
                  )}
            </p>
            {logs.length === 0 ? (
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="mt-4 flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{tr4('Add First Entry', 'پہلا اندراج شامل کریں', 'لومړی ثبت اضافه کړئ', 'إضافة أول إدخال')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="mt-4 flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-black text-xs transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>{tr4('Clear Search', 'تلاش صاف کریں', 'لټون پاک کړئ', 'مسح البحث')}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Add Manual Narcotic Log Modal (#46) */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-lg rounded-3xl bg-slate-900 border border-slate-700 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-black text-white text-base">Record Schedule-G / Narcotic Entry</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddManualLog} className="space-y-3 text-xs">
              {formError && <div className="p-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 font-bold">{formError}</div>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-bold">Prescription / Rx No *</label>
                  <input
                    type="text"
                    required
                    value={newLog.prescriptionNo}
                    onChange={e => setNewLog({ ...newLog, prescriptionNo: e.target.value })}
                    placeholder="e.g. RX-2026-441"
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-bold">Doctor PMDC No</label>
                  <input
                    type="text"
                    value={newLog.doctorPmdc}
                    onChange={e => setNewLog({ ...newLog, doctorPmdc: e.target.value })}
                    placeholder="e.g. 54321-B"
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-bold">Doctor Name *</label>
                  <input
                    type="text"
                    required
                    value={newLog.doctorName}
                    onChange={e => setNewLog({ ...newLog, doctorName: e.target.value })}
                    placeholder="Doctor name"
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-bold">Patient Name *</label>
                  <input
                    type="text"
                    required
                    value={newLog.patientName}
                    onChange={e => setNewLog({ ...newLog, patientName: e.target.value })}
                    placeholder="Patient full name"
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-bold">Patient CNIC *</label>
                  <input
                    type="text"
                    required
                    value={newLog.patientCnic}
                    onChange={e => setNewLog({ ...newLog, patientCnic: e.target.value })}
                    placeholder="e.g. 54400-1234567-1"
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-bold">Controlled Batch *</label>
                  <select
                    required
                    value={newLog.batchId}
                    onChange={e => setNewLog({ ...newLog, batchId: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                  >
                    <option value="">Select controlled batch…</option>
                    {controlledBatches.map(b => (
                      <option key={b.id} value={b.id}>{b.productName} · {b.batchNo} (Stock {b.stockQty}, Exp {b.expiryDate})</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-bold">Stock</label>
                  <label className="flex items-center gap-2 py-2 text-slate-300 font-semibold">
                    <input type="checkbox" checked={newLog.deductStock} onChange={e => setNewLog({ ...newLog, deductStock: e.target.checked })} />
                    Deduct from batch stock
                  </label>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-bold">Qty Dispensed</label>
                  <input
                    type="number"
                    min="1"
                    value={newLog.quantityDispensed}
                    onChange={e => setNewLog({ ...newLog, quantityDispensed: parseInt(e.target.value) || 1 })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                  />
                </div>
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer">
                Save Register Entry
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
