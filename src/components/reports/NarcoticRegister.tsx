import React, { useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { db } from '../../services/db.ts';
import { NarcoticLog } from '../../types/pharmacy.ts';
import { ShieldAlert, Search, Printer, FileCheck2, User, Stethoscope } from 'lucide-react';

export const NarcoticRegister: React.FC = () => {
  const { t } = useLanguage();
  const settings = db.getSettings();
  const [logs] = useState<NarcoticLog[]>(() => db.getNarcoticLogs());
  const [search, setSearch] = useState('');

  const filteredLogs = logs.filter(l => 
    l.patientName.toLowerCase().includes(search.toLowerCase()) ||
    l.patientCnic.includes(search) ||
    l.doctorName.toLowerCase().includes(search.toLowerCase()) ||
    l.medicineName.toLowerCase().includes(search.toLowerCase())
  );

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

        <button
          onClick={() => window.print()}
          className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-lg shadow-indigo-600/20 transition-all no-print"
        >
          <Printer className="w-4 h-4" />
          Print Inspection Register
        </button>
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
      <div className="glass-card rounded-3xl p-5 border border-slate-800 overflow-x-auto">
        <div className="print-only text-center mb-6 hidden">
          <h1 className="text-xl font-bold">{settings.businessName}</h1>
          <p className="text-xs">Controlled / Narcotic Drug Dispensing Inspection Register</p>
          <p className="text-[10px]">Drug Sale License: {settings.drugLicenseNo}</p>
        </div>

        <table className="w-full text-xs text-start">
          <thead>
            <tr className="text-slate-400 border-b border-slate-800 text-[11px]">
              <th className="pb-3 text-start font-bold">Date & Time</th>
              <th className="pb-3 text-start font-bold">Invoice #</th>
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
                <td className="py-3">
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <span>{log.medicineName}</span>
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
                  <div className="text-[10px] text-slate-500 font-mono">{log.doctorPmdc}</div>
                </td>
                <td className="py-3">
                  <div className="font-bold text-slate-200 flex items-center gap-1">
                    <User className="w-3.5 h-3.5 text-amber-400" />
                    <span>{log.patientName}</span>
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    CNIC: {log.patientCnic} • {log.patientPhone}
                  </div>
                </td>
                <td className="py-3 text-slate-300 font-medium">
                  {log.dispensedBy}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
