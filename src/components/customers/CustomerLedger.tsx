import React, { useState, useMemo } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { db } from '../../services/db.ts';
import { Customer, CustomerType } from '../../types/pharmacy.ts';
import { formatMoney } from '../../utils/money.ts';
import { formatDatePK } from '../../utils/dateTime.ts';
import { buildDueReminderWhatsAppUrl } from '../../utils/whatsapp.ts';
import { sound } from '../../services/soundService.ts';
import { ConfirmModal } from '../common/ModalShell.tsx';

// Round 15 (D20): the system Walk-in customer can never be deleted.
const isSystemWalkIn = (c: Customer) =>
  c.id === 'c1' || c.name.trim().toLowerCase().includes('walk-in') || c.name.trim().toLowerCase().includes('walk in');
import { 
  Users, UserPlus, Phone, MapPin, Wallet, 
  MessageSquare, ArrowDownCircle, History, X, Check, Building2,
  Pencil, Trash2, Crown, Award 
} from 'lucide-react';

export const CustomerLedger: React.FC = () => {
  const { t } = useLanguage();
  const { user, selectedAgencyId, setSelectedAgencyId } = useAuth();
  const settings = db.getSettings();
  const agencies = db.getAgencies();

  const isSuperAdmin = user.portalType === 'admin';
  const activeBranchFilter = isSuperAdmin ? selectedAgencyId : user.agencyId;

  const [customers, setCustomers] = useState<Customer[]>(() => db.getCustomers());

  React.useEffect(() => {
    const handleUpdate = () => {
      setCustomers(db.getCustomers());
      setSelectedCustomer(prev => prev ? (db.getCustomers().find(c => c.id === prev.id) || null) : null);
    };
    window.addEventListener('pharmigo_database_updated', handleUpdate);
    window.addEventListener('pharmigo_remote_sync', handleUpdate);
    return () => {
      window.removeEventListener('pharmigo_database_updated', handleUpdate);
      window.removeEventListener('pharmigo_remote_sync', handleUpdate);
    };
  }, []);

  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentNote, setPaymentNote] = useState('');

  // Customer Edit State
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [showEditCustomerModal, setShowEditCustomerModal] = useState(false);

  const [deleteCustomerTarget, setDeleteCustomerTarget] = useState<Customer | null>(null);

  const handleDeleteCustomer = (c: Customer) => {
    if (isSystemWalkIn(c)) return;
    setDeleteCustomerTarget(c);
  };

  const confirmDeleteCustomer = () => {
    if (!deleteCustomerTarget || isSystemWalkIn(deleteCustomerTarget)) return;
    const removed = db.deleteCustomer(deleteCustomerTarget.id);
    if (!removed) {
      alert(`"${deleteCustomerTarget.name}" delete nahi ho sakta — khata balance ${formatMoney(deleteCustomerTarget.currentDue || 0)} baqi hai. Pehle balance clear karen.`);
      setDeleteCustomerTarget(null);
      return;
    }
    sound.playSuccessChime();
    setCustomers(db.getCustomers());
    setDeleteCustomerTarget(null);
  };

  const handleSaveEditCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;
    db.saveCustomer(editingCustomer);
    sound.playSuccessChime();
    setShowEditCustomerModal(false);
    setEditingCustomer(null);
    setCustomers(db.getCustomers());
  };

  const [newCustomer, setNewCustomer] = useState({
    name: '',
    phone: '',
    type: 'retail' as CustomerType,
    creditLimit: 20000,
    address: '',
    doctorName: '',
    doctorClinic: '',
    dcNo: '',
    customDiscountPercent: 0,
    isVip: false,
    loyaltyPoints: 0
  });

  const displayedCustomers = useMemo(() => {
    if (activeBranchFilter === 'all' || !activeBranchFilter) return customers;
    // Unassigned customers (legacy / POS inline-created) belong to the
    // central shop — hiding them under the Central filter made khata
    // accounts vanish (UI sweep 2026-12-22).
    return customers.filter(c => c.agencyId === activeBranchFilter || c.id === 'c1' || (!c.agencyId && (activeBranchFilter === 'central' || activeBranchFilter === 'ag1')));
  }, [customers, activeBranchFilter]);

  const totalOutstandingAll = displayedCustomers.reduce((sum, c) => sum + c.currentDue, 0);

  const handleReceivePayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    const amt = parseFloat(paymentAmount) || 0;
    if (amt <= 0) return;

    db.receiveCustomerPayment(selectedCustomer.id, amt, paymentNote);
    setCustomers(db.getCustomers());
    setSelectedCustomer(db.getCustomers().find(c => c.id === selectedCustomer.id) || null);
    setShowPaymentModal(false);
    setPaymentAmount('');
    setPaymentNote('');
  };

  const handleCreateCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomer.name) return;

    const assignedAgencyId = (isSuperAdmin ? (selectedAgencyId !== 'all' ? selectedAgencyId : 'ag1') : user.agencyId) || 'ag1';
    const assignedAgency = agencies.find(a => a.id === assignedAgencyId);

    const cust: Customer = {
      id: 'c_' + Date.now(),
      name: newCustomer.name,
      phone: newCustomer.phone,
      type: newCustomer.type,
      creditLimit: Number(newCustomer.creditLimit) || 0,
      currentDue: 0,
      address: newCustomer.address,
      doctorName: newCustomer.doctorName,
      doctorClinic: newCustomer.doctorClinic || newCustomer.doctorName,
      dcNo: newCustomer.dcNo || (assignedAgency ? `DC-${assignedAgency.code}-${Date.now().toString().slice(-3)}` : undefined),
      customDiscountPercent: Number(newCustomer.customDiscountPercent) || 0,
      agencyId: assignedAgencyId,
      agencyName: assignedAgency?.name,
      isVip: newCustomer.isVip,
      loyaltyPoints: Number(newCustomer.loyaltyPoints) || 0,
      isActive: true
    };

    db.saveCustomer(cust);
    setCustomers(db.getCustomers());
    setShowAddModal(false);
  };

  const handleSendWhatsApp = (cust: Customer) => {
    const url = buildDueReminderWhatsAppUrl(cust, settings);
    window.open(url, '_blank');
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-6 h-6 text-emerald-500 dark:text-emerald-400" />
            <span>{t('nav_customers')}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage regular patients, clinics, hospitals, and credit khata accounts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Branch Filter for Super Admin */}
          {isSuperAdmin && (() => {
            const otherAgencies = agencies.filter(ag => ag.id !== 'central' && ag.id !== 'ag1');
            if (otherAgencies.length === 0) {
              return (
                <div className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 text-xs font-bold text-slate-700 dark:text-slate-300 shadow-sm">
                  <Building2 className="w-4 h-4 text-emerald-500" />
                  <span>🏛️ Main Branch / Central HQ (مرکزی برانچ)</span>
                </div>
              );
            }
            return (
              <div className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 text-xs font-bold shadow-sm">
                <Building2 className="w-4 h-4 text-emerald-500" />
                <select
                  value={selectedAgencyId}
                  onChange={e => setSelectedAgencyId(e.target.value)}
                  className="bg-transparent text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer text-xs font-bold"
                >
                  <option value="central" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                    🏛️ Main Branch / Central HQ (مرکزی برانچ)
                  </option>
                  {otherAgencies.map(ag => (
                    <option key={ag.id} value={ag.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                      🏢 {ag.code}: {ag.name} ({ag.city})
                    </option>
                  ))}
                  <option value="all" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                    🌐 All Franchises (تمام برانچز)
                  </option>
                </select>
              </div>
            );
          })()}

          <div className="px-4 py-2 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs">
            <span className="text-slate-600 dark:text-slate-400">Total Khata Outstanding: </span>
            <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
              {formatMoney(totalOutstandingAll, settings.currencySymbol)}
            </span>
          </div>
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 transition-all hover:scale-105"
          >
            <UserPlus className="w-4 h-4" />
            Add Customer
          </button>
        </div>
      </div>

      {/* Grid of Customers */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {displayedCustomers.map(cust => (
          <div
            key={cust.id}
            className="glass-card modern-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 transition-all space-y-3 flex flex-col justify-between shadow-sm"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">{cust.name}</h3>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[10px] font-bold uppercase">
                      {cust.type}
                    </span>
                    {cust.dcNo && (
                      <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[10px] font-mono font-bold">
                        {cust.dcNo}
                      </span>
                    )}
                    {cust.agencyName && (
                      <span className="inline-block px-1.5 py-0.5 rounded text-[10px] bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 font-semibold">
                        {cust.agencyName.split(' ')[0]}
                      </span>
                    )}
                    {cust.isVip && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-[10px] font-black">
                        <Crown className="w-3 h-3 text-amber-500" />
                        <span>VIP</span>
                      </span>
                    )}
                    {settings.enableVipCustomerLoyaltyPoints && (cust.loyaltyPoints || 0) > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30 text-[10px] font-mono font-bold">
                        <Award className="w-3 h-3 text-purple-500" />
                        <span>{cust.loyaltyPoints} Pts</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-end shrink-0">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">Khata Due</div>
                  <div className={`text-base font-black font-mono whitespace-nowrap ${cust.currentDue > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {formatMoney(cust.currentDue, settings.currencySymbol)}
                  </div>
                </div>
              </div>

              <div className="space-y-1 pt-2 text-xs text-slate-400">
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{cust.phone}</span>
                </div>
                {cust.address && (
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 text-slate-500" />
                    <span className="truncate">{cust.address}</span>
                  </div>
                )}
                {(cust.doctorClinic || cust.doctorName) && (
                  <div className="text-[11px] text-indigo-300">
                    Ref: {cust.doctorClinic || cust.doctorName}
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
              <button
                onClick={() => {
                  setSelectedCustomer(cust);
                  setShowPaymentModal(true);
                }}
                disabled={cust.currentDue <= 0}
                className="flex-1 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-slate-950 disabled:opacity-30 disabled:cursor-not-allowed border border-emerald-500/30 text-xs font-black transition-all flex items-center justify-center gap-1.5"
              >
                <ArrowDownCircle className="w-3.5 h-3.5" />
                Receive Pay
              </button>

              {cust.currentDue > 0 && (
                <button
                  onClick={() => handleSendWhatsApp(cust)}
                  title="Send WhatsApp Due Reminder"
                  className="p-2 rounded-xl bg-teal-600/20 hover:bg-teal-600 text-teal-300 hover:text-white border border-teal-500/30 transition-all"
                >
                  <MessageSquare className="w-4 h-4" />
                </button>
              )}

              <button
                onClick={() => setSelectedCustomer(cust)}
                title="View Statement / Ledger"
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-all cursor-pointer"
              >
                <History className="w-4 h-4" />
              </button>

              {!isSystemWalkIn(cust) && (
                <>
                  <button
                    onClick={() => {
                      setEditingCustomer({ ...cust });
                      setShowEditCustomerModal(true);
                    }}
                    title="Edit Customer / گاہک تبدیل کریں"
                    className="p-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/25 text-amber-400 border border-amber-500/20 transition-all cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => handleDeleteCustomer(cust)}
                    title="Delete Customer / گاہک حذف کریں"
                    className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/25 text-rose-400 border border-rose-500/20 transition-all cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* --- STATEMENT OF ACCOUNT / LEDGER MODAL --- */}
      {selectedCustomer && !showPaymentModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-3xl bg-slate-900 border border-slate-700 p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="font-bold text-white text-base">Statement of Account (کھاتہ اسٹیٹمنٹ)</h3>
                <p className="text-xs text-slate-400">{selectedCustomer.name} • {selectedCustomer.phone}</p>
              </div>
              <button onClick={() => setSelectedCustomer(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto table-scroll custom-scrollbar">
              {db.getCustomerLedger(selectedCustomer.id).length === 0 ? (
                <div className="text-center py-10 text-slate-500 text-xs">
                  No historical ledger entries for this customer.
                </div>
              ) : (
                <table className="w-full min-w-[520px] sticky-first-col text-xs text-start">
                  <thead>
                    <tr className="text-slate-400 border-b border-slate-800">
                      <th className="pb-2 text-start font-bold">Date</th>
                      <th className="pb-2 text-start font-bold">Particulars / Note</th>
                      <th className="pb-2 text-end font-bold">Debit (Sale)</th>
                      <th className="pb-2 text-end font-bold">Credit (Paid)</th>
                      <th className="pb-2 text-end font-bold">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50">
                    {[...db.getCustomerLedger(selectedCustomer.id)].reverse().map(entry => (
                      <tr key={entry.id}>
                        <td className="py-2.5 text-slate-400 font-mono text-[11px]">
                          {formatDatePK(entry.date)}
                        </td>
                        <td className="py-2.5 text-slate-200">{entry.note || entry.referenceInvoice || 'Khata entry'}</td>
                        <td className="py-2.5 text-end font-mono text-rose-400 font-bold">
                          {entry.debit > 0 ? formatMoney(entry.debit, '') : '-'}
                        </td>
                        <td className="py-2.5 text-end font-mono text-emerald-400 font-bold">
                          {entry.credit > 0 ? formatMoney(entry.credit, '') : '-'}
                        </td>
                        <td className="py-2.5 text-end font-mono text-white font-bold">
                          {formatMoney(entry.balance, settings.currencySymbol)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="p-3 rounded-2xl bg-slate-800/80 border border-slate-700 flex justify-between items-center text-xs">
              <span className="font-bold text-slate-400">Current Outstanding:</span>
              <span className="text-base font-black text-amber-400 font-mono">
                {formatMoney(selectedCustomer.currentDue, settings.currencySymbol)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* --- RECEIVE PAYMENT MODAL --- */}
      {showPaymentModal && selectedCustomer && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-3xl bg-slate-900 border border-slate-700 p-4 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-bold text-white text-base">Receive Khata Payment</h3>
              <button onClick={() => setShowPaymentModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-slate-800/50 border border-slate-700/60 text-xs">
              <div className="flex justify-between font-bold">
                <span className="text-slate-400">Customer:</span>
                <span className="text-white">{selectedCustomer.name}</span>
              </div>
              <div className="flex justify-between text-amber-400 font-semibold mt-1">
                <span>Total Due:</span>
                <span className="font-mono">{formatMoney(selectedCustomer.currentDue, settings.currencySymbol)}</span>
              </div>
            </div>

            <form onSubmit={handleReceivePayment} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Payment Amount (Rs.) *</label>
                <input
                  type="number"
                  required
                  placeholder="e.g. 5000"
                  value={paymentAmount}
                  onChange={e => setPaymentAmount(e.target.value)}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Remarks / Receipt Note</label>
                <input
                  type="text"
                  placeholder="e.g. Cash received at counter"
                  value={paymentNote}
                  onChange={e => setPaymentNote(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition-all shadow-lg shadow-emerald-500/20"
              >
                Record Payment
              </button>
            </form>
          </div>
        </div>
      )}

      {/* --- ADD CUSTOMER MODAL --- */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-slate-900 border border-slate-700 p-4 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-bold text-white text-base">Register New Customer</h3>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCustomer} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Full Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Dr. Asad Ullah"
                  value={newCustomer.name}
                  onChange={e => setNewCustomer({ ...newCustomer, name: e.target.value })}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Phone Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="0300-1234567"
                    value={newCustomer.phone}
                    onChange={e => setNewCustomer({ ...newCustomer, phone: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Customer Category</label>
                  <select
                    value={newCustomer.type}
                    onChange={e => setNewCustomer({ ...newCustomer, type: e.target.value as CustomerType })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                  >
                    <option value="retail">Retail / Patient</option>
                    <option value="doctor">Doctor / Clinic</option>
                    <option value="hospital">Hospital / NGO</option>
                    <option value="distributor">Wholesale Partner</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Credit Limit (Rs.)</label>
                  <input
                    type="number"
                    value={newCustomer.creditLimit}
                    onChange={e => setNewCustomer({ ...newCustomer, creditLimit: parseFloat(e.target.value) || 0 })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Custom Discount (%)</label>
                  <input
                    type="number"
                    value={newCustomer.customDiscountPercent}
                    onChange={e => setNewCustomer({ ...newCustomer, customDiscountPercent: parseFloat(e.target.value) || 0 })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Doctor Reference (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Dr. Tariq Tareen Clinic"
                  value={newCustomer.doctorName}
                  onChange={e => setNewCustomer({ ...newCustomer, doctorName: e.target.value })}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Address</label>
                <input
                  type="text"
                  placeholder="Street / Area, City"
                  value={newCustomer.address}
                  onChange={e => setNewCustomer({ ...newCustomer, address: e.target.value })}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                />
              </div>

              {/* VIP & Loyalty Points */}
              <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-slate-800/50 border border-slate-700/60 items-center">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newCustomer.isVip}
                    onChange={e => setNewCustomer({ ...newCustomer, isVip: e.target.checked })}
                    className="w-4 h-4 rounded text-emerald-500 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span className="font-bold text-slate-200 flex items-center gap-1">
                    <Crown className="w-3.5 h-3.5 text-amber-400" />
                    <span>VIP Customer</span>
                  </span>
                </label>

                <div>
                  <label className="block text-slate-400 mb-1 font-semibold text-[11px]">Loyalty Points</label>
                  <input
                    type="number"
                    value={newCustomer.loyaltyPoints}
                    onChange={e => setNewCustomer({ ...newCustomer, loyaltyPoints: parseInt(e.target.value) || 0 })}
                    className="w-full py-1 px-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono text-xs"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition-all shadow-lg shadow-emerald-500/20 mt-2 cursor-pointer"
              >
                Register Customer
              </button>
            </form>
          </div>
        </div>
      )}

      {/* --- EDIT CUSTOMER MODAL --- */}
      {showEditCustomerModal && editingCustomer && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-700 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-bold text-white text-base">Edit Customer (گاہک میں ترمیم کریں)</h3>
              <button 
                onClick={() => {
                  setShowEditCustomerModal(false);
                  setEditingCustomer(null);
                }} 
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditCustomer} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Customer / Party Name *</label>
                <input
                  type="text"
                  required
                  value={editingCustomer.name}
                  onChange={e => setEditingCustomer({ ...editingCustomer, name: e.target.value })}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Phone Number *</label>
                  <input
                    type="text"
                    required
                    value={editingCustomer.phone}
                    onChange={e => setEditingCustomer({ ...editingCustomer, phone: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Customer Type</label>
                  <select
                    value={editingCustomer.type}
                    onChange={e => setEditingCustomer({ ...editingCustomer, type: e.target.value as CustomerType })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                  >
                    <option value="retail">Retail Counter</option>
                    <option value="doctor">Doctor / Clinic</option>
                    <option value="hospital">Hospital / NGO</option>
                    <option value="distributor">Wholesale / Agency</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Credit Limit (PKR)</label>
                  <input
                    type="number"
                    value={editingCustomer.creditLimit}
                    onChange={e => setEditingCustomer({ ...editingCustomer, creditLimit: Number(e.target.value) || 0 })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Outstanding Due (PKR) — ledger se</label>
                  {/* Master sweep: due is ledger-derived; direct edits broke
                      statement arithmetic. Corrections go through Receive
                      Payment / adjustment entries. */}
                  <input
                    type="number"
                    value={editingCustomer.currentDue}
                    readOnly
                    title="Balance ledger se banta hai — tabdeeli Receive Payment ya adjustment entry se karen"
                    className="w-full py-2 px-3 rounded-xl bg-slate-900 border border-slate-700 text-rose-400 font-mono font-bold opacity-70 cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Doctor Reference</label>
                  <input
                    type="text"
                    value={editingCustomer.doctorClinic || editingCustomer.doctorName || ''}
                    onChange={e => setEditingCustomer({ 
                      ...editingCustomer, 
                      doctorClinic: e.target.value,
                      doctorName: e.target.value 
                    })}
                    placeholder="e.g. Dr. Tariq Tareen"
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Special Discount %</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={editingCustomer.customDiscountPercent || 0}
                    onChange={e => setEditingCustomer({ ...editingCustomer, customDiscountPercent: Number(e.target.value) || 0 })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-emerald-400 font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Address / Area</label>
                <input
                  type="text"
                  value={editingCustomer.address || ''}
                  onChange={e => setEditingCustomer({ ...editingCustomer, address: e.target.value })}
                  placeholder="Street / Area, City"
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                />
              </div>

              {/* VIP & Loyalty Points */}
              <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-slate-800/50 border border-slate-700/60 items-center">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingCustomer.isVip || false}
                    onChange={e => setEditingCustomer({ ...editingCustomer, isVip: e.target.checked })}
                    className="w-4 h-4 rounded text-emerald-500 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span className="font-bold text-slate-200 flex items-center gap-1 text-xs">
                    <Crown className="w-3.5 h-3.5 text-amber-400" />
                    <span>VIP Customer</span>
                  </span>
                </label>

                <div>
                  <label className="block text-slate-400 mb-1 font-semibold text-[11px]">Loyalty Points</label>
                  <input
                    type="number"
                    value={editingCustomer.loyaltyPoints || 0}
                    onChange={e => setEditingCustomer({ ...editingCustomer, loyaltyPoints: parseInt(e.target.value) || 0 })}
                    className="w-full py-1 px-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowEditCustomerModal(false);
                    setEditingCustomer(null);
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
      <ConfirmModal
        open={!!deleteCustomerTarget}
        title="Customer Delete Karen?"
        message={deleteCustomerTarget ? <>Kya aap waqai customer <strong>"{deleteCustomerTarget.name}"</strong> delete karna chahte hain? Is ka khata account permanently remove ho jayega.</> : ''}
        confirmLabel="Delete Customer"
        cancelLabel="Cancel"
        onConfirm={confirmDeleteCustomer}
        onCancel={() => setDeleteCustomerTarget(null)}
      />
    </div>
  );
};
