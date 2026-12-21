import React, { useState, useRef } from 'react';
import { 
  FileSpreadsheet, Upload, Download, CheckCircle2, AlertCircle, 
  ArrowRight, RefreshCw, X, Table, ShieldCheck, Layers, Boxes, 
  Sparkles, ClipboardPaste, FileText, Check, ChevronDown
} from 'lucide-react';
import { 
  parseCsv, autoDetectMappings, generateSampleCsv, 
  downloadCsvFile, MAPPABLE_FIELDS, ParsedCsvResult 
} from '../../utils/csvParser.ts';
import { db } from '../../services/db.ts';
import { openingMfgDate } from '../../utils/fefo.ts';
import { Product, MedicineBatch } from '../../types/pharmacy.ts';
import { sound } from '../../services/soundService.ts';

interface BulkProductImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  defaultAgencyId?: string;
}

type ImportStep = 'upload' | 'mapping' | 'processing' | 'success';
type DuplicateStrategy = 'merge' | 'skip' | 'replace';

export const BulkProductImportModal: React.FC<BulkProductImportModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  defaultAgencyId = 'central'
}) => {
  const [step, setStep] = useState<ImportStep>('upload');
  const [inputTab, setInputTab] = useState<'file' | 'paste'>('file');
  const [pastedText, setPastedText] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState('');
  
  // Parsed result
  const [parsedData, setParsedData] = useState<ParsedCsvResult | null>(null);
  const [columnMappings, setColumnMappings] = useState<Record<string, string>>({});
  const [duplicateStrategy, setDuplicateStrategy] = useState<DuplicateStrategy>('merge');
  const [createOpeningBatches, setCreateOpeningBatches] = useState(false);
  const [targetAgency, setTargetAgency] = useState<string>(defaultAgencyId);

  // Ingestion progress state
  const [progress, setProgress] = useState({
    current: 0,
    total: 0,
    percent: 0,
    added: 0,
    updated: 0,
    skipped: 0,
    batchesCreated: 0
  });

  const [importSummary, setImportSummary] = useState<{
    total: number;
    added: number;
    updated: number;
    skipped: number;
    batchesCreated: number;
    durationSec: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const agencies = db.getAgencies();

  if (!isOpen) return null;

  // Handle file drop or selection
  const handleFile = (file: File) => {
    if (!file) return;
    setFileName(file.name);
    setFileSize(`${(file.size / 1024).toFixed(1)} KB`);

    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = evt.target?.result as string;
      if (content) {
        processRawText(content);
      }
    };
    reader.readAsText(file, 'UTF-8');
  };

  const processRawText = (rawText: string) => {
    const result = parseCsv(rawText);
    if (result.rows.length === 0) {
      alert('Could not find valid rows in the selected file / فائل میں کوئی ڈیٹا نہیں ملا');
      return;
    }
    setParsedData(result);
    const detected = autoDetectMappings(result.headers);
    setColumnMappings(detected);
    setStep('mapping');
  };

  const handleDownloadSample = () => {
    const sampleCsv = generateSampleCsv();
    downloadCsvFile('Pharmigo_Medicine_Import_Template.csv', sampleCsv);
    sound.playSuccessChime();
  };

  // 1-Click Load 10,000+ Official Pakistan Medicines (Stock = 0)
  const handleLoadMaster10k = async () => {
    try {
      setStep('processing');
      setProgress({
        current: 0,
        total: 10460,
        percent: 25,
        added: 0,
        updated: 0,
        skipped: 0,
        batchesCreated: 0
      });

      const res = await fetch('/data/master_products.json');
      if (!res.ok) throw new Error('Master products catalog file not accessible');
      const masterList: Product[] = await res.json();

      const startTime = Date.now();
      const result = db.saveProductsBulk(masterList, 'merge');

      setImportSummary({
        total: masterList.length,
        added: result.added,
        updated: result.updated,
        skipped: 0,
        batchesCreated: 0,
        durationSec: Math.max(1, Math.round((Date.now() - startTime) / 1000))
      });

      sound.playSuccessChime();
      setStep('success');
    } catch (err) {
      console.error(err);
      alert('Error loading 10,000 master catalog: ' + String(err));
      setStep('upload');
    }
  };

  const handleDownloadMasterCsv = () => {
    const a = document.createElement('a');
    a.href = '/data/pharmigo_10k_master_medicines.csv';
    a.download = 'pharmigo_10k_master_medicines.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    sound.playSuccessChime();
  };

  // Execute chunked ingestion
  const startIngestion = async () => {
    if (!parsedData || parsedData.rows.length === 0) return;
    setStep('processing');

    const totalRows = parsedData.rows.length;
    const startTime = Date.now();

    const nameCol = columnMappings['name'];
    if (!nameCol) {
      alert('Medicine Name column mapping is required / دوا کا نام منتخب کرنا لازمی ہے');
      setStep('mapping');
      return;
    }

    const saltCol = columnMappings['salt'];
    const companyCol = columnMappings['company'];
    const catCol = columnMappings['category'];
    const packCol = columnMappings['packSize'];
    const unitCol = columnMappings['packSizeUnit'];
    const tpCol = columnMappings['tp'];
    const mrpCol = columnMappings['mrp'];
    const skuCol = columnMappings['sku'];
    const rackCol = columnMappings['rackLocation'];
    const minCol = columnMappings['minStockAlert'];
    const narcCol = columnMappings['isNarcotic'];

    // Opening Stock columns
    const stockCol = columnMappings['initialStock'];
    const batchCol = columnMappings['batchNo'];
    const expCol = columnMappings['expiryDate'];

    // Convert CSV rows into Product and MedicineBatch models in chunks
    const CHUNK_SIZE = 1500;
    let processedCount = 0;
    let totalAdded = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    let totalBatches = 0;

    const parseSigned = (v: string | undefined): number => {
      const raw = String(v || '').replace(/,/g, '').trim();
      const m = raw.match(/-?\d+(?:\.\d+)?/);
      return m ? Number(m[0]) : NaN;
    };
    const stableId = (prefix: string, key: string) => {
      let h = 7;
      for (const ch of key) h = ((h * 31) + ch.charCodeAt(0)) | 0;
      return `${prefix}_${Math.abs(h).toString(36)}`;
    };

    const targetAgencyObj = agencies.find(a => a.id === targetAgency);

    for (let i = 0; i < totalRows; i += CHUNK_SIZE) {
      const chunkRows = parsedData.rows.slice(i, i + CHUNK_SIZE);

      const chunkProducts: Product[] = [];
      const chunkBatches: MedicineBatch[] = [];

      chunkRows.forEach((row, rowIdx) => {
        const prodName = (row[nameCol] || '').trim();
        if (!prodName) {
          totalSkipped++;
          return;
        }

        const tp = parseSigned(row[tpCol]);
        const mrp = parseSigned(row[mrpCol]);
        if (!Number.isFinite(tp) || tp < 0 || !Number.isFinite(mrp) || mrp <= 0 || tp > mrp) {
          totalSkipped++;
          return;
        }
        const packSizeRaw = parseSigned(row[packCol]);
        const packSize = Number.isFinite(packSizeRaw) && packSizeRaw > 0 ? Math.round(packSizeRaw) : 20;
        const rawNarc = (row[narcCol] || '').toLowerCase().trim();
        const isNarcotic = rawNarc === 'yes' || rawNarc === '1' || rawNarc === 'true' || rawNarc.includes('ن');

        const prodId = stableId('p_imp', `${(row[skuCol] || '').trim().toLowerCase()}|${prodName.toLowerCase()}|${(row[companyCol] || '').trim().toLowerCase()}`);

        const product: Product = {
          id: prodId,
          name: prodName,
          salt: (row[saltCol] || '').trim(),
          company: (row[companyCol] || 'General Pharma').trim(),
          category: (row[catCol] || 'Tablets').trim(),
          packSize,
          packSizeUnit: (row[unitCol] || 'Tablets').trim(),
          salePrice: mrp,
          mrp,
          tp,
          sku: (row[skuCol] || '').trim(),
          brand: (row[companyCol] || 'General').trim(),
          rackLocation: (row[rackCol] || 'Shelf A-1').trim(),
          isNarcotic,
          minStockAlert: Math.max(0, Math.round(parseSigned(row[minCol]) || 10)),
          isActive: true,
          agencyId: targetAgency === 'all' ? undefined : targetAgency,
          agencyName: targetAgencyObj ? targetAgencyObj.name : undefined
        };

        chunkProducts.push(product);

        // Check if opening stock batch should be created
        if (createOpeningBatches && stockCol) {
          const stockQty = parseSigned(row[stockCol]);
          if (Number.isFinite(stockQty) && stockQty > 0) {
            const batchNo = (row[batchCol] || '').trim();
            const expiryDate = (row[expCol] || '').trim();
            if (!batchNo || !expiryDate || Number.isNaN(Date.parse(expiryDate))) {
              totalSkipped++;
              return;
            }
            const batch: MedicineBatch = {
              id: stableId('b_opn', `${prodId}|${batchNo.toUpperCase()}|${expiryDate}|${targetAgency}`),
              productId: product.id,
              productName: product.name,
              batchNo: batchNo.toUpperCase(),
              // Unknown MFG: derive a valid date (expiry − 24mo when
              // already expired) instead of today, which would be
              // after expiry for expired opening rows.
              mfgDate: openingMfgDate(expiryDate),
              expiryDate,
              tp,
              mrp,
              salePrice: mrp,
              stockQty,
              freeBonusQty: 0,
              supplierId: 'opening_stock',
              supplierName: 'Opening Balance Inventory',
              agencyId: targetAgency === 'all' ? undefined : targetAgency,
              agencyName: targetAgencyObj ? targetAgencyObj.name : undefined
            };
            chunkBatches.push(batch);
          }
        }
      });

      // Save this chunk via db service
      const res = db.saveProductsBulk(chunkProducts, duplicateStrategy);
      totalAdded += res.added;
      totalUpdated += res.updated;
      totalSkipped += res.skipped;

      if (chunkBatches.length > 0) {
        const finalProducts = db.getProducts();
        const resolvedBatches = chunkBatches.map(b => {
          const final = finalProducts.find(fp => fp.id === b.productId) || finalProducts.find(fp => fp.name.trim().toLowerCase() === b.productName.trim().toLowerCase());
          return final ? { ...b, productId: final.id, productName: final.name } : b;
        }).filter(b => finalProducts.some(fp => fp.id === b.productId));
        const batchesAdded = db.saveBatchesBulk(resolvedBatches);
        totalBatches += batchesAdded;
      }

      processedCount += chunkRows.length;
      setProgress({
        current: processedCount,
        total: totalRows,
        percent: Math.round((processedCount / totalRows) * 100),
        added: totalAdded,
        updated: totalUpdated,
        skipped: totalSkipped,
        batchesCreated: totalBatches
      });

      // Yield thread to prevent UI freezing
      await new Promise(r => setTimeout(r, 10));
    }

    const durationSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
    setImportSummary({
      total: totalRows,
      added: totalAdded,
      updated: totalUpdated,
      skipped: totalSkipped,
      batchesCreated: totalBatches,
      durationSec
    });

    sound.playSuccessChime();
    setStep('success');
  };

  const handleFinish = () => {
    onSuccess();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-hidden">
      <div className="w-full max-w-4xl max-h-[92vh] rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col text-slate-900 dark:text-white overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <span>Excel & CSV Bulk Medicine Migration</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-mono">
                  30,000+ Items Capable
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                بلک ایکسل اور سی ایس وی امپورٹ — چند سیکنڈ میں ہزاروں ادویات اور اوپننگ اسٹاک درج کریں
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 custom-scrollbar">
          
          {/* ================================================================= */}
          {/* STEP 1: UPLOAD OR PASTE                                           */}
          {/* ================================================================= */}
          {step === 'upload' && (
            <div className="space-y-4">
              {/* Official 10,000+ Pakistan Medicine Master Catalog Banner */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-950/80 via-indigo-950/60 to-slate-900 border border-blue-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl">
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center justify-center flex-shrink-0 text-xl font-bold">
                    🇵🇰
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-xs sm:text-sm font-black text-white">
                        Pakistan Official 10,000+ Medicine Master Catalog (0 Stock)
                      </h4>
                      <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-mono text-[10px] font-bold">
                        DRAP + Pharmigrow • 10,607 Items
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Pharmigrow, GSK, Abbott, Getz, Searle, Sami, Hilton, Sanofi سمیت 10,600+ مستند ادویات مع سالٹ و ریٹس (0 اسٹاک پر فوری لوڈ کریں)
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadMasterCsv}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center gap-1.5 transition-all border border-slate-700 hover:border-slate-500 cursor-pointer"
                    title="Download 10,000+ medicines as clean CSV for Excel"
                  >
                    <Download className="w-3.5 h-3.5 text-blue-400" />
                    <span>Download CSV (10k)</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLoadMaster10k}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-xs flex items-center gap-2 cursor-pointer transition-all hover:scale-105 shadow-lg shadow-blue-500/20 whitespace-nowrap"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>⚡ 1-Click Load 10,000+</span>
                  </button>
                </div>
              </div>

              {/* Top Action: Download Sample Template Banner */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950/60 via-slate-800 to-slate-900 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center flex-shrink-0">
                    <Download className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-white">
                      Download Ready-Made Excel / CSV Template (نمونہ ٹیمپلیٹ)
                    </h4>
                    <p className="text-[11px] text-slate-300">
                      Standard column headers matching Pakistani pharmacies (Panadol, Augmentin, Risek pre-filled as examples).
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadSample}
                  className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-105 whitespace-nowrap shadow-md"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Sample (.csv)</span>
                </button>
              </div>

              {/* Input Method Selector Tabs */}
              <div className="flex items-center gap-2 p-1 bg-slate-950 rounded-2xl border border-slate-800 text-xs font-bold w-fit">
                <button
                  type="button"
                  onClick={() => setInputTab('file')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all cursor-pointer ${
                    inputTab === 'file' ? 'bg-emerald-500 text-slate-950 font-black' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload File (.csv / .tsv / .txt)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInputTab('paste')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all cursor-pointer ${
                    inputTab === 'paste' ? 'bg-emerald-500 text-slate-950 font-black' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <ClipboardPaste className="w-4 h-4" />
                  <span>Paste Direct From Excel (کاپی پیسٹ)</span>
                </button>
              </div>

              {/* Tab 1: File Dropzone */}
              {inputTab === 'file' && (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (e.dataTransfer.files?.[0]) handleFile(e.dataTransfer.files[0]);
                  }}
                  className="border-2 border-dashed border-slate-700 hover:border-emerald-500/60 bg-slate-950/60 hover:bg-slate-950 rounded-3xl p-8 sm:p-12 text-center cursor-pointer transition-all group"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv, .tsv, .txt"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.[0]) handleFile(e.target.files[0]);
                    }}
                  />
                  <div className="w-16 h-16 rounded-3xl bg-slate-800 group-hover:bg-emerald-500/20 group-hover:scale-110 flex items-center justify-center mx-auto text-slate-400 group-hover:text-emerald-400 transition-all mb-4 border border-slate-700">
                    <Upload className="w-8 h-8" />
                  </div>
                  <h4 className="text-sm font-black text-white mb-1">
                    Drag and drop your Excel or CSV file here
                  </h4>
                  <p className="text-xs text-slate-400 mb-4">
                    Supports Microsoft Excel Exports, Google Sheets, Candela, MediHealth, QuickPOS CSVs (Up to 30,000+ rows)
                  </p>
                  <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold border border-slate-700 group-hover:border-emerald-500/40">
                    <span>Browse Computer Files</span>
                  </span>
                </div>
              )}

              {/* Tab 2: Paste from Clipboard */}
              {inputTab === 'paste' && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-400">
                    Open your Excel sheet, select all columns and rows (Ctrl+A), copy (Ctrl+C), and paste directly into the box below:
                  </p>
                  <textarea
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder="Paste Excel table data here (e.g. Medicine Name	Salt	Company	TP	MRP	Stock)..."
                    rows={8}
                    className="w-full p-4 rounded-2xl bg-slate-950 border border-slate-700 text-white font-mono text-xs focus:outline-none focus:border-emerald-500 custom-scrollbar"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!pastedText.trim()}
                      onClick={() => processRawText(pastedText)}
                      className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center gap-2 cursor-pointer transition-all"
                    >
                      <span>Process Pasted Data →</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Instructions Callout */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800/80">
                  <div className="font-bold text-emerald-400 mb-1 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Auto-Column Detection</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Header names are automatically matched even if your file uses custom names like "Item", "Formula", or "Cost".
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800/80">
                  <div className="font-bold text-cyan-400 mb-1 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Duplicate Safe</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Choose to update existing rates without breaking sales history, or skip duplicates cleanly.
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800/80">
                  <div className="font-bold text-amber-400 mb-1 flex items-center gap-1.5">
                    <Boxes className="w-3.5 h-3.5" />
                    <span>Opening Stock Batches</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    If your Excel contains current stock and expiry, opening inventory batches will be populated automatically.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* STEP 2: COLUMN MAPPING & CONFIGURATION                            */}
          {/* ================================================================= */}
          {step === 'mapping' && parsedData && (
            <div className="space-y-5">
              {/* File Info Banner */}
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-slate-400">Detected:</span>
                  <strong className="text-white font-mono text-sm">{parsedData.rows.length.toLocaleString()} medicines</strong>
                  <span className="text-slate-500">across</span>
                  <strong className="text-white font-mono">{parsedData.headers.length} columns</strong>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setParsedData(null);
                    setStep('upload');
                  }}
                  className="text-xs text-slate-400 hover:text-white underline cursor-pointer"
                >
                  Choose Different File
                </button>
              </div>

              {/* Preview Table of First 3 Rows */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <Table className="w-4 h-4 text-emerald-400" />
                  <span>Preview of Imported Rows (پہلی 3 قطاروں کا معائنہ)</span>
                </label>
                <div className="overflow-x-auto border border-slate-800 rounded-2xl bg-slate-950 custom-scrollbar">
                  <table className="w-full text-[11px] text-start">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 bg-slate-900/60">
                        <th className="p-2.5 text-center w-10">#</th>
                        {parsedData.headers.map((h) => (
                          <th key={h} className="p-2.5 text-start font-mono text-emerald-300 whitespace-nowrap">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {parsedData.rows.slice(0, 3).map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-800/30">
                          <td className="p-2 text-center text-slate-500 font-mono">{idx + 1}</td>
                          {parsedData.headers.map((h) => (
                            <td key={h} className="p-2 text-slate-300 whitespace-nowrap max-w-[180px] truncate font-mono">
                              {row[h] || '-'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Column Mapping Selectors */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-emerald-400" />
                    <span>Match Fields to Your Columns (کالم میچنگ)</span>
                  </label>
                  <span className="text-[11px] text-slate-400">
                    * Medicine Name is required. All others are optional.
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {MAPPABLE_FIELDS.map((field) => {
                    const selectedCol = columnMappings[field.key] || '';
                    return (
                      <div
                        key={field.key}
                        className={`p-3 rounded-2xl border transition-all ${
                          selectedCol 
                            ? 'bg-slate-950/80 border-emerald-500/40 shadow-sm' 
                            : 'bg-slate-950/40 border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs font-bold text-white flex items-center gap-1">
                            {field.label}
                            {field.required && <span className="text-rose-400 font-black">*</span>}
                          </span>
                          <span className="text-[10px] text-slate-400 font-urdu">{field.urduLabel}</span>
                        </div>

                        <select
                          value={selectedCol}
                          onChange={(e) => {
                            setColumnMappings(prev => ({ ...prev, [field.key]: e.target.value }));
                          }}
                          className="w-full py-1.5 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono cursor-pointer"
                        >
                          <option value="">-- Do Not Import / شامل نہ کریں --</option>
                          {parsedData.headers.map((h) => (
                            <option key={h} value={h}>
                              Column: {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Duplicate Strategy & Opening Stock Options */}
              <div className="p-4 rounded-3xl bg-slate-950 border border-slate-800 space-y-4">
                <h4 className="text-xs font-black text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Import Rules & Duplicate Policy (ڈپلیکیٹ ہینڈلنگ کی پالیسی)</span>
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <label
                    className={`p-3 rounded-2xl border flex items-start gap-2.5 cursor-pointer transition-all ${
                      duplicateStrategy === 'merge' 
                        ? 'bg-emerald-950/30 border-emerald-500 text-emerald-300' 
                        : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="strategy"
                      checked={duplicateStrategy === 'merge'}
                      onChange={() => setDuplicateStrategy('merge')}
                      className="mt-0.5"
                    />
                    <div>
                      <strong className="block font-bold text-white">Update Existing (تجویز کردہ)</strong>
                      <span className="text-[11px] leading-tight block">
                        If medicine exists, update its TP/MRP and details. Preserves historical sales.
                      </span>
                    </div>
                  </label>

                  <label
                    className={`p-3 rounded-2xl border flex items-start gap-2.5 cursor-pointer transition-all ${
                      duplicateStrategy === 'skip' 
                        ? 'bg-emerald-950/30 border-emerald-500 text-emerald-300' 
                        : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="strategy"
                      checked={duplicateStrategy === 'skip'}
                      onChange={() => setDuplicateStrategy('skip')}
                      className="mt-0.5"
                    />
                    <div>
                      <strong className="block font-bold text-white">Skip Duplicates</strong>
                      <span className="text-[11px] leading-tight block">
                        Only adds brand new medicines. Ignores already existing names and barcodes.
                      </span>
                    </div>
                  </label>

                  <label
                    className={`p-3 rounded-2xl border flex items-start gap-2.5 cursor-pointer transition-all ${
                      duplicateStrategy === 'replace' 
                        ? 'bg-rose-950/30 border-rose-500 text-rose-300' 
                        : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="strategy"
                      checked={duplicateStrategy === 'replace'}
                      onChange={() => setDuplicateStrategy('replace')}
                      className="mt-0.5"
                    />
                    <div>
                      <strong className="block font-bold text-white">Replace Entire Catalog</strong>
                      <span className="text-[11px] leading-tight block text-rose-300/80">
                        Wipes existing products and creates fresh catalog from this sheet.
                      </span>
                    </div>
                  </label>
                </div>

                <div className="pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={createOpeningBatches}
                      onChange={(e) => setCreateOpeningBatches(e.target.checked)}
                      className="rounded accent-emerald-500"
                    />
                    <span>
                      Create Opening Stock Batches if Stock Quantity column is mapped (اوپننگ اسٹاک درج کریں)
                    </span>
                  </label>

                  <div className="flex items-center gap-2">
                    <span className="text-slate-400 text-[11px]">Storage Destination:</span>
                    <select
                      value={targetAgency}
                      onChange={(e) => setTargetAgency(e.target.value)}
                      className="py-1 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-emerald-400 font-bold text-xs"
                    >
                      <option value="all">🏢 Central Master HQ (مرکزی گودام)</option>
                      {agencies.map(ag => (
                        <option key={ag.id} value={ag.id}>{ag.code}: {ag.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep('upload')}
                  className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-colors cursor-pointer"
                >
                  ← Back to Upload
                </button>

                <button
                  type="button"
                  onClick={startIngestion}
                  className="px-7 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-xl shadow-emerald-500/25 flex items-center gap-2 cursor-pointer transition-all hover:scale-105"
                >
                  <Sparkles className="w-4 h-4 stroke-[2.5]" />
                  <span>Start Bulk Ingestion ({parsedData.rows.length.toLocaleString()} Medicines)</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* STEP 3: STREAMING INGESTION & PROGRESS BAR                         */}
          {/* ================================================================= */}
          {step === 'processing' && (
            <div className="p-8 text-center space-y-6">
              <div className="w-16 h-16 rounded-3xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/30 animate-pulse">
                <RefreshCw className="w-8 h-8 animate-spin" />
              </div>

              <div className="space-y-2">
                <h3 className="text-xl font-black text-white">
                  Importing Medicines & Building Indexed Catalog...
                </h3>
                <p className="text-xs text-slate-400">
                  Processing high-capacity data stream. Please do not close this window.
                </p>
              </div>

              {/* Progress Bar */}
              <div className="space-y-2 max-w-xl mx-auto">
                <div className="flex justify-between text-xs font-mono">
                  <span className="text-slate-400">
                    Processed: <strong className="text-white">{progress.current.toLocaleString()}</strong> / {progress.total.toLocaleString()}
                  </span>
                  <strong className="text-emerald-400">{progress.percent}%</strong>
                </div>
                <div className="w-full h-3.5 rounded-full bg-slate-800 overflow-hidden p-0.5 border border-slate-700">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-400 transition-all duration-150"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
              </div>

              {/* Live Counters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-xl mx-auto text-xs">
                <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
                  <span className="text-slate-500 text-[10px] block">Added New</span>
                  <strong className="text-emerald-400 font-mono text-base">{progress.added.toLocaleString()}</strong>
                </div>
                <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
                  <span className="text-slate-500 text-[10px] block">Updated</span>
                  <strong className="text-cyan-400 font-mono text-base">{progress.updated.toLocaleString()}</strong>
                </div>
                <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
                  <span className="text-slate-500 text-[10px] block">Skipped</span>
                  <strong className="text-slate-400 font-mono text-base">{progress.skipped.toLocaleString()}</strong>
                </div>
                <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
                  <span className="text-slate-500 text-[10px] block">Stock Batches</span>
                  <strong className="text-amber-400 font-mono text-base">{progress.batchesCreated.toLocaleString()}</strong>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* STEP 4: SUCCESS & SUMMARY REPORT                                  */}
          {/* ================================================================= */}
          {step === 'success' && importSummary && (
            <div className="p-6 text-center space-y-6">
              <div className="w-16 h-16 rounded-3xl bg-emerald-500 text-slate-950 flex items-center justify-center mx-auto shadow-xl shadow-emerald-500/30">
                <Check className="w-8 h-8 stroke-[3]" />
              </div>

              <div className="space-y-1.5">
                <h3 className="text-2xl font-black text-white">
                  Bulk Import Completed Successfully!
                </h3>
                <p className="text-xs text-emerald-400 font-urdu">
                  تمام ادویات اور اسٹاک کامیابی کے ساتھ انوینٹری میں درج ہو گئے ہیں
                </p>
                <p className="text-xs text-slate-400">
                  Completed in <strong className="font-mono text-white">{importSummary.durationSec} seconds</strong> with zero browser freezing.
                </p>
              </div>

              {/* Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-xl mx-auto text-xs">
                <div className="p-4 rounded-2xl bg-slate-950 border border-emerald-500/30">
                  <span className="text-slate-400 text-[10px] block">Total Processed</span>
                  <strong className="text-white font-mono text-lg">{importSummary.total.toLocaleString()}</strong>
                </div>
                <div className="p-4 rounded-2xl bg-slate-950 border border-emerald-500/30">
                  <span className="text-slate-400 text-[10px] block">New Added</span>
                  <strong className="text-emerald-400 font-mono text-lg">+{importSummary.added.toLocaleString()}</strong>
                </div>
                <div className="p-4 rounded-2xl bg-slate-950 border border-cyan-500/30">
                  <span className="text-slate-400 text-[10px] block">Updated</span>
                  <strong className="text-cyan-400 font-mono text-lg">{importSummary.updated.toLocaleString()}</strong>
                </div>
                <div className="p-4 rounded-2xl bg-slate-950 border border-amber-500/30">
                  <span className="text-slate-400 text-[10px] block">Opening Batches</span>
                  <strong className="text-amber-400 font-mono text-lg">{importSummary.batchesCreated.toLocaleString()}</strong>
                </div>
              </div>

              <div className="pt-4 flex justify-center">
                <button
                  type="button"
                  onClick={handleFinish}
                  className="px-8 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-xl shadow-emerald-500/25 flex items-center gap-2 cursor-pointer transition-all hover:scale-105"
                >
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Finish & View Updated Catalog →</span>
                </button>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
};
