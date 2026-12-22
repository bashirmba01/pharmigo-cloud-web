import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { db } from '../../services/db.ts';
import { Supplier } from '../../types/pharmacy.ts';
import { formatMoney } from '../../utils/money.ts';
import { Truck, Plus, Phone, MapPin, Building, X, Pencil, Trash2, Banknote } from 'lucide-react';
import { sound } from '../../services/soundService.ts';

export const SupplierDirectory: React.FC = () => {
  const { t } = useLanguage();
  const settings = db.getSettings();
  const [suppliers, setSuppliers] = useState<Supplier[]>(() => db.getSuppliers());
  const [showAddModal, setShowAddModal] = useState(false);

  // Edit Supplier State
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);

  // Pay Supplier State
  const [payingSupplier, setPayingSupplier] = useState<Supplier | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');

  const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
  const [supplierPayments, setSupplierPayments] = useState<Array<{ id: string; supplierId: string; supplierName: string; amount: number; date: string; note: string }>>(() => db.getSupplierPayments());

  useEffect(() => {
    const syncSupps = () => {
      setSuppliers(db.getSuppliers());
      setSupplierPayments(db.getSupplierPayments());
    };
    window.addEventListener('pharmigo_database_updated', syncSupps);
    window.addEventListener('pharmigo_remote_sync', syncSupps);
    return () => {
      window.removeEventListener('pharmigo_database_updated', syncSupps);
      window.removeEventListener('pharmigo_remote_sync', syncSupps);
    };
  }, []);

  const handlePaySupplierSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingSupplier) return;
    const amt = r2(parseFloat(payAmount) || 0);
    if (amt <= 0) return;
    const updatedPayable = Math.max(0, r2(payingSupplier.currentPayable - amt));
    db.updateSupplier({ ...payingSupplier, currentPayable: updatedPayable });
    const entry = {
      id: `spay_${Date.now()}`,
      supplierId: payingSupplier.id,
      supplierName: payingSupplier.name,
      amount: amt,
      date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }),
      note: payNote.trim() || 'Distributor Balance Payment',
    };
    db.addSupplierPayment(entry);
    setSupplierPayments(db.getSupplierPayments());
    sound.playSuccessChime();
    setPayingSupplier(null);
    setPayAmount('');
    setPayNote('');
    setSuppliers(db.getSuppliers());
  };

  const handleDeleteSupplier = (sup: Supplier) => {
    if (window.confirm(`Are you sure you want to delete distributor "${sup.name}"? This cannot be undone.`)) {
      db.deleteSupplier(sup.id);
      sound.playSuccessChime();
      setSuppliers(db.getSuppliers());
    }
  };

  const handleSaveEditSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSupplier) return;
    db.updateSupplier(editingSupplier);
    sound.playSuccessChime();
    setShowEditModal(false);
    setEditingSupplier(null);
    setSuppliers(db.getSuppliers());
  };

  const [newSupplier, setNewSupplier] = useState({
    name: '',
    phone: '',
    company: '',
    address: '',
    contactPerson: '',
    ntn: ''
  });

  const totalPayables = suppliers.reduce((s, sup) => s + sup.currentPayable, 0);

  const handleCreateSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSupplier.name) return;

    const sup: Supplier = {
      id: 's_' + Date.now(),
      name: newSupplier.name,
      phone: newSupplier.phone,
      company: newSupplier.company,
      address: newSupplier.address,
      contactPerson: newSupplier.contactPerson,
      ntn: newSupplier.ntn,
      currentPayable: 0,
      isActive: true
    };

    db.saveSupplier(sup);
    setSuppliers(db.getSuppliers());
    setShowAddModal(false);
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-white flex items-center gap-2">
            <Truck className="w-6 h-6 text-emerald-400" />
            <span>{t('nav_suppliers')}</span>
          </h2>
          <p className="text-xs text-slate-400">
            Pharma distributors, wholesale companies, and pending accounts payable.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="px-4 py-2 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs whitespace-nowrap">
            <span className="text-slate-400">Total Accounts Payable: </span>
            <span className="font-mono font-bold text-rose-400">
              {formatMoney(totalPayables, settings.currencySymbol)}
            </span>
          </div>
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 transition-all hover:scale-105 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Supplier
          </button>
        </div>
      </div>

      {/* Suppliers Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {suppliers.map(sup => (
          <div
            key={sup.id}
            className="glass-card rounded-3xl p-5 border border-slate-800 hover:border-slate-700 transition-all space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-black text-white">{sup.name}</h3>
                <div className="text-xs text-emerald-400 font-semibold">{sup.company}</div>
              </div>
              <div className="text-end flex flex-col items-end gap-1">
                <div>
                  <div className="text-[10px] text-slate-400 font-bold">Payable</div>
                  <div className="text-sm font-black text-rose-400 font-mono whitespace-nowrap">
                    {formatMoney(sup.currentPayable, settings.currencySymbol)}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {sup.currentPayable > 0 && (
                    <button
                      onClick={() => {
                        setPayingSupplier(sup);
                        setPayAmount((Math.round(sup.currentPayable * 100) / 100).toFixed(2));
                        setPayNote('');
                      }}
                      title="Record Payment / سپلائر ادائیگی"
                      className="px-2.5 min-h-[40px] rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/30 text-[11px] font-black transition-all cursor-pointer flex items-center gap-1"
                    >
                      <Banknote className="w-3 h-3" />
                      <span>Pay</span>
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setEditingSupplier({ ...sup });
                      setShowEditModal(true);
                    }}
                    title="Edit Distributor / ڈسٹری بیوٹر تبدیل کریں"
                    className="min-w-[40px] min-h-[40px] grid place-items-center rounded-lg bg-amber-500/10 hover:bg-amber-500/25 text-amber-400 border border-amber-500/20 transition-all cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDeleteSupplier(sup)}
                    title="Delete Distributor / حذف کریں"
                    className="min-w-[40px] min-h-[40px] grid place-items-center rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-400 border border-rose-500/20 transition-all cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-1 pt-1 text-xs text-slate-400">
              {sup.phone?.trim() && (
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-emerald-400" />
                  <span dir="ltr" className="tabular-nums">{sup.phone}</span>
                </div>
              )}
              {sup.contactPerson?.trim() && (
                <div className="flex items-center gap-2">
                  <Building className="w-3.5 h-3.5 text-slate-500" />
                  <span>Contact: {sup.contactPerson}</span>
                </div>
              )}
              {sup.address && (
                <div className="flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-slate-500" />
                  <span className="truncate">{sup.address}</span>
                </div>
              )}
              {sup.ntn && (
                <div className="text-[10px] text-slate-500 font-mono">
                  NTN: {sup.ntn}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Supplier Payment Ledger / History (#44) */}
      <div className="glass-card rounded-3xl p-5 border border-slate-800 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Banknote className="w-4 h-4 text-emerald-400" />
              <span>Supplier Payment History &amp; Settlement Ledger</span>
            </h3>
            <p className="text-[11px] text-slate-400">Complete audit trail of payments made to distributors and wholesalers.</p>
          </div>
          <span className="px-3 py-1 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-mono font-bold text-xs">
            {supplierPayments.length} Payments
          </span>
        </div>
        {supplierPayments.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 italic">
            No supplier payments recorded yet. Click "Pay" on any supplier above to log a settlement.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-xs text-start">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800 text-[11px]">
                  <th className="pb-2.5 text-start font-bold">Date</th>
                  <th className="pb-2.5 text-start font-bold">Distributor / Supplier</th>
                  <th className="pb-2.5 text-start font-bold">Reference / Note</th>
                  <th className="pb-2.5 text-end font-bold">Amount Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {supplierPayments.map(p => (
                  <tr key={p.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 font-mono text-slate-400">
                      {new Date(p.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </td>
                    <td className="py-2.5 font-bold text-white">{p.supplierName}</td>
                    <td className="py-2.5 text-slate-300">{p.note}</td>
                    <td className="py-2.5 text-end font-mono font-black text-emerald-400">
                      {formatMoney(p.amount, settings.currencySymbol)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Supplier Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-700 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-bold text-white text-base">Add Distributor / Supplier</h3>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSupplier} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Distributor Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Allied Pharma Distributors"
                  value={newSupplier.name}
                  onChange={e => setNewSupplier({ ...newSupplier, name: e.target.value })}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Pharma Parent Co.</label>
                  <input
                    type="text"
                    placeholder="e.g. GlaxoSmithKline"
                    value={newSupplier.company}
                    onChange={e => setNewSupplier({ ...newSupplier, company: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Phone Number</label>
                  <input
                    type="text"
                    placeholder="081-2840001"
                    value={newSupplier.phone}
                    onChange={e => setNewSupplier({ ...newSupplier, phone: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Contact Person</label>
                  <input
                    type="text"
                    placeholder="Sales Rep Name"
                    value={newSupplier.contactPerson}
                    onChange={e => setNewSupplier({ ...newSupplier, contactPerson: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">NTN Number</label>
                  <input
                    type="text"
                    placeholder="1234567-1"
                    value={newSupplier.ntn}
                    onChange={e => setNewSupplier({ ...newSupplier, ntn: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Warehouse / Office Address</label>
                <input
                  type="text"
                  placeholder="Street / Plaza Address"
                  value={newSupplier.address}
                  onChange={e => setNewSupplier({ ...newSupplier, address: e.target.value })}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition-all shadow-lg shadow-emerald-500/20 mt-2"
              >
                Register Supplier
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Pay Supplier Modal */}
      {payingSupplier && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-emerald-500/30 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="font-bold text-white text-base">Pay Distributor / سپلائر ادائیگی</h3>
                <p className="text-[11px] text-slate-400">{payingSupplier.name} — Pending: {formatMoney(payingSupplier.currentPayable, settings.currencySymbol)}</p>
              </div>
              <button onClick={() => setPayingSupplier(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePaySupplierSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Payment Amount *</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={payAmount}
                  onChange={e => setPayAmount(e.target.value)}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-800 border border-slate-700 text-emerald-400 font-mono font-bold text-sm"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Receipt / Reference Note</label>
                <input
                  type="text"
                  placeholder="e.g. Bank Transfer / Cheque # or Cash"
                  value={payNote}
                  onChange={e => setPayNote(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button type="button" onClick={() => setPayingSupplier(null)} className="py-2 px-4 rounded-xl bg-slate-800 text-slate-300 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="py-2 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black shadow-lg cursor-pointer">
                  Confirm Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Supplier Modal */}
      {showEditModal && editingSupplier && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-700 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-bold text-white text-base">Edit Distributor / Supplier</h3>
              <button 
                onClick={() => {
                  setShowEditModal(false);
                  setEditingSupplier(null);
                }} 
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditSupplier} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Distributor Name *</label>
                <input
                  type="text"
                  required
                  value={editingSupplier.name}
                  onChange={e => setEditingSupplier({ ...editingSupplier, name: e.target.value })}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-bold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Pharma Company</label>
                  <input
                    type="text"
                    value={editingSupplier.company}
                    onChange={e => setEditingSupplier({ ...editingSupplier, company: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Phone Number *</label>
                  <input
                    type="text"
                    required
                    value={editingSupplier.phone}
                    onChange={e => setEditingSupplier({ ...editingSupplier, phone: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Contact Person</label>
                  <input
                    type="text"
                    value={editingSupplier.contactPerson}
                    onChange={e => setEditingSupplier({ ...editingSupplier, contactPerson: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">NTN Number</label>
                  <input
                    type="text"
                    value={editingSupplier.ntn || ''}
                    onChange={e => setEditingSupplier({ ...editingSupplier, ntn: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Current Payable (Rs.)</label>
                <input
                  type="number"
                  value={editingSupplier.currentPayable}
                  onChange={e => setEditingSupplier({ ...editingSupplier, currentPayable: Number(e.target.value) || 0 })}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-rose-400 font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Warehouse / Office Address</label>
                <input
                  type="text"
                  value={editingSupplier.address || ''}
                  onChange={e => setEditingSupplier({ ...editingSupplier, address: e.target.value })}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowEditModal(false);
                    setEditingSupplier(null);
                  }}
                  className="py-2 px-4 rounded-xl bg-slate-800 text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black shadow-lg shadow-emerald-500/20 cursor-pointer"
                >
                  Save Changes / محفوظ کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
