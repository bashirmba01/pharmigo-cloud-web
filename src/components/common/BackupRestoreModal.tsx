import React, { useState, useRef } from 'react';
import { db } from '../../services/db.ts';
import { sound } from '../../services/soundService.ts';
import { 
  Database, Download, Upload, RefreshCw, CheckCircle2, 
  AlertTriangle, X, ShieldCheck
} from 'lucide-react';

interface BackupRestoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRestoreSuccess?: () => void;
  branchName?: string;
}

export const BackupRestoreModal: React.FC<BackupRestoreModalProps> = ({
  isOpen,
  onClose,
  onRestoreSuccess,
  branchName
}) => {
  const [activeTab, setActiveTab] = useState<'backup' | 'restore'>('backup');
  const [downloadSuccess, setDownloadSuccess] = useState<string | null>(null);
  const [restoreJson, setRestoreJson] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [parsedPreview, setParsedPreview] = useState<{
    productsCount?: number;
    salesCount?: number;
    customersCount?: number;
    employeesCount?: number;
    agenciesCount?: number;
    ordersCount?: number;
    isValid: boolean;
    error?: string;
  } | null>(null);
  const [restoreSuccess, setRestoreSuccess] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  // Real-time Database Snapshot Counts
  const stats = {
    products: db.getProducts().length,
    batches: db.getBatches().length,
    sales: db.getSales().length,
    customers: db.getCustomers().length,
    employees: db.getEmployees().length,
    agencies: db.getAgencies().length,
    orders: db.getAgencyOrders().length,
    expenses: db.getExpenses().length,
    salaries: db.getSalaryPayments().length,
    counters: db.getBranchCounters().length
  };

  const handleDownloadBackup = () => {
    try {
      setIsProcessing(true);
      const backupJson = db.exportFullBackup();
      const now = new Date();
      const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `pharmigo_erp_backup_${branchName ? branchName.toLowerCase().replace(/[^a-z0-9]/g, '_') + '_' : ''}${timestamp}.json`;

      const blob = new Blob([backupJson], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      sound.playNotificationChime();
      setDownloadSuccess(`Backup downloaded successfully as "${filename}" (${(blob.size / 1024).toFixed(1)} KB)`);
      setTimeout(() => setDownloadSuccess(null), 8000);
    } catch (e) {
      console.error('Backup generation failed:', e);
      alert('Failed to generate backup: ' + (e as Error).message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      setRestoreJson(content);
      validateAndPreviewJson(content);
    };
    reader.readAsText(file);
  };

  const validateAndPreviewJson = (jsonString: string) => {
    try {
      if (!jsonString.trim()) {
        setParsedPreview(null);
        return;
      }
      const data = JSON.parse(jsonString);
      if (typeof data !== 'object' || data === null) {
        setParsedPreview({ isValid: false, error: 'File does not contain valid JSON object.' });
        return;
      }

      const productsCount = Array.isArray(data.pharmigo_products) ? data.pharmigo_products.length : 0;
      const salesCount = Array.isArray(data.pharmigo_sales) ? data.pharmigo_sales.length : 0;
      const customersCount = Array.isArray(data.pharmigo_customers) ? data.pharmigo_customers.length : 0;
      const employeesCount = Array.isArray(data.pharmigo_employees) ? data.pharmigo_employees.length : 0;
      const agenciesCount = Array.isArray(data.pharmigo_agencies) ? data.pharmigo_agencies.length : 0;
      const ordersCount = Array.isArray(data.pharmigo_agency_orders) ? data.pharmigo_agency_orders.length : 0;

      setParsedPreview({
        productsCount,
        salesCount,
        customersCount,
        employeesCount,
        agenciesCount,
        ordersCount,
        isValid: true
      });
    } catch (err) {
      setParsedPreview({
        isValid: false,
        error: 'Invalid JSON format: ' + (err as Error).message
      });
    }
  };

  const handleConfirmRestore = () => {
    if (!parsedPreview?.isValid || !restoreJson) {
      alert('Please upload or paste a valid JSON backup file first.');
      return;
    }

    const confirmMsg = 'WARNING: Restoring will overwrite current local database with this backup snapshot. All existing sales, stock and ledger records will be updated. Are you sure you want to proceed? / کیا آپ واقعی ڈیٹا بحال کرنا چاہتے ہیں؟';
    if (!window.confirm(confirmMsg)) return;

    setIsProcessing(true);
    try {
      const success = db.importBackup(restoreJson);
      if (success) {
        sound.playNotificationChime();
        setRestoreSuccess(true);
        setTimeout(() => {
          if (onRestoreSuccess) onRestoreSuccess();
          window.location.reload();
        }, 1500);
      } else {
        alert('Failed to restore backup. Invalid structure.');
      }
    } catch (e) {
      console.error('Restore error:', e);
      alert('Error during restore: ' + (e as Error).message);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 sm:p-6 max-w-2xl w-full max-h-[92dvh] overflow-y-auto shadow-2xl space-y-5 my-4 sm:my-8">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center text-slate-950 shadow-md shadow-emerald-500/30">
              <Database className="w-5 h-5 stroke-[2.5]" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 dark:text-white text-lg flex items-center gap-2">
                <span>1-Click Database Auto Backup & Disaster Recovery</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                مکمل بیک اپ ڈاؤنلوڈ کریں یا خراب ہارڈ ڈسک / گمشدہ ڈیٹا ایک کلک سے بحال کریں
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 p-1.5 bg-slate-100 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs font-bold">
          <button
            onClick={() => setActiveTab('backup')}
            className={`flex-1 py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === 'backup'
                ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Download className="w-4 h-4" />
            <span>Download Full Backup (بیک اپ فائل ڈاؤنلوڈ کریں)</span>
          </button>
          <button
            onClick={() => setActiveTab('restore')}
            className={`flex-1 py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === 'restore'
                ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>1-Click Restore Data (ڈیٹا بحال کریں)</span>
          </button>
        </div>

        {/* TAB 1: DOWNLOAD BACKUP */}
        {activeTab === 'backup' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs space-y-2">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold text-sm">
                <ShieldCheck className="w-4 h-4" />
                <span>Instant Enterprise Snapshot Ready</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                Clicking the button below will instantly download a consolidated, encrypted-ready JSON snapshot of your entire ERP database. Keep this file safe on a USB drive, Google Drive, or email to safeguard against hard drive failure.
              </p>
            </div>

            {/* Snapshot Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold">Medicines & Batches</div>
                <div className="text-base font-black font-mono text-slate-900 dark:text-white mt-0.5">
                  {stats.products} items ({stats.batches} btc)
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold">Sales & Invoices</div>
                <div className="text-base font-black font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {stats.sales} bills
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold">Clients & Khata</div>
                <div className="text-base font-black font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">
                  {stats.customers} accounts
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold">Staff & Payroll</div>
                <div className="text-base font-black font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                  {stats.employees} staff ({stats.salaries} vouchers)
                </div>
              </div>
            </div>

            {downloadSuccess && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                <span>{downloadSuccess}</span>
              </div>
            )}

            <button
              onClick={handleDownloadBackup}
              disabled={isProcessing}
              className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-xl shadow-emerald-500/25 transition-all hover:scale-[1.01] cursor-pointer disabled:opacity-50"
            >
              <Download className="w-5 h-5 stroke-[2.5]" />
              <span>{isProcessing ? 'Generating Snapshot...' : 'Download Full Backup File (.json) / بیک اپ ڈاؤنلوڈ کریں'}</span>
            </button>
          </div>
        )}

        {/* TAB 2: RESTORE BACKUP */}
        {activeTab === 'restore' && (
          <div className="space-y-4 text-xs">
            {restoreSuccess ? (
              <div className="p-6 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <h4 className="font-black text-emerald-700 dark:text-emerald-400 text-base">
                  Database Restored Successfully! / ڈیٹا کامیابی سے بحال ہو گیا ہے
                </h4>
                <p className="text-slate-600 dark:text-slate-300 text-xs">
                  Reloading system and applying restored records...
                </p>
              </div>
            ) : (
              <>
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-slate-700 dark:text-amber-200/90 text-xs flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
                  <p>
                    <strong>Disaster Recovery Warning:</strong> Upload your previously saved <code className="font-mono font-bold text-amber-600 dark:text-amber-300">pharmigo_erp_backup_*.json</code> file. If a hard disk failed or data was wiped, this will immediately restore all inventory, customer ledger dues, counters, and invoices.
                  </p>
                </div>

                {/* File Upload Box */}
                <div 
                  onClick={() => fileInputRef.current?.click()}
                  className="p-6 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-500 dark:hover:border-indigo-400 bg-slate-50 dark:bg-slate-950/60 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors text-center"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div className="font-bold text-slate-800 dark:text-slate-200">
                    {fileName ? `Selected: ${fileName}` : 'Click to Browse & Upload Backup JSON File'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Supports all Pharmigo Cloud ERP JSON backup archives
                  </div>
                </div>

                {/* Or Paste JSON Text */}
                <details className="text-slate-600 dark:text-slate-400">
                  <summary className="cursor-pointer font-bold hover:text-slate-900 dark:hover:text-white">
                    Or click here to paste backup JSON code manually
                  </summary>
                  <div className="pt-2">
                    <textarea
                      rows={3}
                      value={restoreJson}
                      onChange={(e) => {
                        setRestoreJson(e.target.value);
                        validateAndPreviewJson(e.target.value);
                      }}
                      placeholder='Paste {"pharmigo_products": [...], ...} here'
                      className="w-full p-3 font-mono text-[11px] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-none"
                    />
                  </div>
                </details>

                {/* Preview of loaded file */}
                {parsedPreview && (
                  <div className={`p-4 rounded-2xl border text-xs space-y-2 ${
                    parsedPreview.isValid 
                      ? 'bg-indigo-500/10 border-indigo-500/30' 
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400'
                  }`}>
                    {parsedPreview.isValid ? (
                      <>
                        <div className="font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                          <span>Valid Backup Archive Detected:</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 font-mono text-[11px] pt-1 text-slate-700 dark:text-slate-300">
                          <div>📦 Products: <strong>{parsedPreview.productsCount}</strong></div>
                          <div>🧾 Sales Invoices: <strong>{parsedPreview.salesCount}</strong></div>
                          <div>👥 Customers: <strong>{parsedPreview.customersCount}</strong></div>
                          <div>👔 Staff Members: <strong>{parsedPreview.employeesCount}</strong></div>
                          <div>🏢 Partner Branches: <strong>{parsedPreview.agenciesCount}</strong></div>
                          <div>📋 Field Orders: <strong>{parsedPreview.ordersCount}</strong></div>
                        </div>
                      </>
                    ) : (
                      <div>{parsedPreview.error}</div>
                    )}
                  </div>
                )}

                <button
                  onClick={handleConfirmRestore}
                  disabled={!parsedPreview?.isValid || isProcessing}
                  className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-black text-sm flex items-center justify-center gap-2 shadow-xl shadow-indigo-500/25 transition-all hover:scale-[1.01] cursor-pointer disabled:opacity-40 disabled:hover:scale-100"
                >
                  <RefreshCw className={`w-4 h-4 ${isProcessing ? 'animate-spin' : ''}`} />
                  <span>{isProcessing ? 'Restoring Database...' : '⚡ 1-Click Restore Full Database / فوری ڈیٹا بحال کریں'}</span>
                </button>
              </>
            )}
          </div>
        )}

      </div>
    </div>
  );
};
