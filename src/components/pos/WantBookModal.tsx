import React, { useState, useEffect } from 'react';
import { db } from '../../services/db.ts';
import { WantBookItem } from '../../types/pharmacy.ts';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { 
  BookOpen, Plus, Search, Trash2, CheckCircle2, Clock, Phone, 
  User, Stethoscope, Share2, X, AlertTriangle, PackageCheck
} from 'lucide-react';

interface WantBookModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultMedicineName?: string;
}

export const WantBookModal: React.FC<WantBookModalProps> = ({
  isOpen,
  onClose,
  defaultMedicineName = ''
}) => {
  const { t } = useLanguage();
  const settings = db.getSettings();
  const [wantList, setWantList] = useState<WantBookItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [showAddForm, setShowAddForm] = useState(false);

  // New item form state
  const [medicineName, setMedicineName] = useState(defaultMedicineName);
  const [formulaOrStrength, setFormulaOrStrength] = useState('');
  const [requestedQty, setRequestedQty] = useState(1);
  const [companyOrDistributor, setCompanyOrDistributor] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [prescribingDoctor, setPrescribingDoctor] = useState('');
  const [urgency, setUrgency] = useState<WantBookItem['urgency']>('routine');
  const [orderNotes, setOrderNotes] = useState('');

  useEffect(() => {
    if (isOpen) {
      loadData();
      if (defaultMedicineName) {
        setMedicineName(defaultMedicineName);
        setShowAddForm(true);
      }
    }
  }, [isOpen, defaultMedicineName]);

  const loadData = () => {
    setWantList(db.getWantBook());
  };

  if (!isOpen) return null;

  const handleAddNewDemand = (e: React.FormEvent) => {
    e.preventDefault();
    if (!medicineName.trim()) return;

    db.addWantBookItem({
      medicineName: medicineName.trim(),
      formulaOrStrength: formulaOrStrength.trim() || undefined,
      requestedQty: Number(requestedQty) || 1,
      companyOrDistributor: companyOrDistributor.trim() || undefined,
      customerName: customerName.trim() || undefined,
      customerPhone: customerPhone.trim() || undefined,
      prescribingDoctor: prescribingDoctor.trim() || undefined,
      urgency,
      status: 'pending',
      orderNotes: orderNotes.trim() || undefined
    });

    // Reset form
    setMedicineName('');
    setFormulaOrStrength('');
    setRequestedQty(1);
    setCompanyOrDistributor('');
    setCustomerName('');
    setCustomerPhone('');
    setPrescribingDoctor('');
    setUrgency('routine');
    setOrderNotes('');
    setShowAddForm(false);
    loadData();
  };

  const handleStatusChange = (id: string, status: WantBookItem['status']) => {
    db.updateWantBookStatus(id, status);
    loadData();
  };

  const handleDelete = (id: string) => {
    if (window.confirm('Delete this demand entry from Want Book?')) {
      db.deleteWantBookItem(id);
      loadData();
    }
  };

  const handleSendWhatsAppNotification = (item: WantBookItem) => {
    if (!item.customerPhone) {
      alert('No customer phone number available for this entry.');
      return;
    }
    const cleanPhone = item.customerPhone.replace(/[^0-9]/g, '');
    const intlPhone = cleanPhone.startsWith('0') ? '92' + cleanPhone.slice(1) : cleanPhone;
    const pharmacyName = settings.businessName || settings.brandName || 'Pharmigo Pharmacy';

    const msg = encodeURIComponent(
      `السلام علیکم ${item.customerName || 'محترم کسٹمر'}،\n` +
      `آپ کی مطلوبہ دوا *${item.medicineName}* (${item.requestedQty} عدد) اب *${pharmacyName}* پر دستیاب ہو چکی ہے۔\n` +
      `براہ کرم تشریف لا کر اپنا آرڈر وصول فرما لیں۔\n\n` +
      `شکریہ!\n*${pharmacyName}*\n📞 ${settings.phone || ''}`
    );

    window.open(`https://wa.me/${intlPhone}?text=${msg}`, '_blank');
  };

  const filteredItems = wantList.filter(item => {
    const matchesSearch = 
      item.medicineName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (item.formulaOrStrength && item.formulaOrStrength.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (item.customerName && item.customerName.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (item.customerPhone && item.customerPhone.includes(searchTerm));
    const matchesStatus = filterStatus === 'all' || item.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const pendingCount = wantList.filter(i => i.status === 'pending').length;
  const orderedCount = wantList.filter(i => i.status === 'ordered').length;
  const receivedCount = wantList.filter(i => i.status === 'received_in_stock').length;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-slate-900 border border-slate-700/80 rounded-3xl w-full max-w-4xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden text-slate-100">
        
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between bg-slate-900/80">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-black text-white">Want Book • وانٹ بک</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  {pendingCount} Pending Demands
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Register shortage medicines, out-of-stock customer demands & distributor follow-ups.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowAddForm(!showAddForm)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/20 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{showAddForm ? 'View List' : 'Add Demand (نئی ڈیمانڈ)'}</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Stats Strip */}
        <div className="grid grid-cols-3 gap-2 px-5 py-2.5 bg-slate-950/60 border-b border-slate-800 text-xs">
          <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-900/60 border border-slate-800">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-400" /> Pending Needs:
            </span>
            <span className="font-bold text-amber-400 font-mono">{pendingCount}</span>
          </div>
          <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-900/60 border border-slate-800">
            <span className="text-slate-400 flex items-center gap-1.5">
              <PackageCheck className="w-3.5 h-3.5 text-cyan-400" /> Ordered to Distributor:
            </span>
            <span className="font-bold text-cyan-400 font-mono">{orderedCount}</span>
          </div>
          <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-900/60 border border-slate-800">
            <span className="text-slate-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Stock Received:
            </span>
            <span className="font-bold text-emerald-400 font-mono">{receivedCount}</span>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {showAddForm ? (
            /* Add Demand Form */
            <form onSubmit={handleAddNewDemand} className="bg-slate-850 p-4 sm:p-5 rounded-2xl border border-slate-700/80 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h4 className="font-bold text-sm text-amber-400 flex items-center gap-2">
                  <Plus className="w-4 h-4" /> Add Out-of-Stock Medicine Request
                </h4>
                <span className="text-[11px] text-slate-400">کاؤنٹر پر کمی والی دوا درج کریں</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-300 font-bold mb-1">
                    Medicine / Brand Name <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Panadol CF, Augmentin 625mg..."
                    value={medicineName}
                    onChange={e => setMedicineName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">
                    Formula / Strength / Salt (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Paracetamol + Pseudoephedrine..."
                    value={formulaOrStrength}
                    onChange={e => setFormulaOrStrength(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-300 font-bold mb-1">Quantity Needed</label>
                    <input
                      type="number"
                      min={1}
                      value={requestedQty}
                      onChange={e => setRequestedQty(Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-amber-500 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 font-bold mb-1">Company / Distributor</label>
                    <input
                      type="text"
                      placeholder="e.g. GSK, Muller & Phipps"
                      value={companyOrDistributor}
                      onChange={e => setCompanyOrDistributor(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">Urgency Level</label>
                  <select
                    value={urgency}
                    onChange={e => setUrgency(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="routine">Routine (اگلی سپلائی میں منگوائیں)</option>
                    <option value="urgent">Urgent (آج ہی ضروری ہے)</option>
                    <option value="life_saving">Critical / Life-Saving (ایمرجنسی ضرورت)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">Customer Name (Optional)</label>
                  <input
                    type="text"
                    placeholder="Patient or customer name"
                    value={customerName}
                    onChange={e => setCustomerName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">Customer WhatsApp Phone</label>
                  <input
                    type="text"
                    placeholder="03001234567"
                    value={customerPhone}
                    onChange={e => setCustomerPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">Doctor / Prescriber</label>
                  <input
                    type="text"
                    placeholder="e.g. Dr. Asif Mehmood"
                    value={prescribingDoctor}
                    onChange={e => setPrescribingDoctor(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">Order Notes / Instructions</label>
                  <input
                    type="text"
                    placeholder="e.g. Order urgently with morning delivery"
                    value={orderNotes}
                    onChange={e => setOrderNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20"
                >
                  Save to Want Book (درج کریں)
                </button>
              </div>
            </form>
          ) : null}

          {/* Search & Filter Toolbar */}
          <div className="flex flex-col sm:flex-row gap-2 items-center justify-between">
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search medicine, salt, customer..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex gap-1.5 w-full sm:w-auto overflow-x-auto text-xs">
              {(['all', 'pending', 'ordered', 'received_in_stock'] as const).map(st => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilterStatus(st)}
                  className={`px-3 py-1 rounded-lg font-bold capitalize transition-colors ${
                    filterStatus === st 
                      ? 'bg-amber-500 text-slate-950 shadow-md' 
                      : 'bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {st.replace(/_/g, ' ')}
                </button>
              ))}
            </div>
          </div>

          {/* Table / List */}
          {filteredItems.length === 0 ? (
            <div className="text-center py-12 rounded-2xl bg-slate-950/40 border border-slate-800 text-slate-400 text-xs">
              <BookOpen className="w-8 h-8 mx-auto mb-2 text-slate-600" />
              <p className="font-bold">No demands found in Want Book</p>
              <p className="text-[11px] text-slate-500 mt-1">
                Record customer shortages to never lose a prescription sale.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-800 overflow-x-auto bg-slate-950/30">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 text-[11px] bg-slate-900/60">
                    <th className="py-2.5 px-3">Medicine Demand</th>
                    <th className="py-2.5 px-3">Urgency</th>
                    <th className="py-2.5 px-3">Customer / Doctor</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredItems.map(item => (
                    <tr key={item.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-3">
                        <div className="font-bold text-white text-sm">{item.medicineName}</div>
                        {item.formulaOrStrength && (
                          <div className="text-[11px] text-slate-400 italic">{item.formulaOrStrength}</div>
                        )}
                        <div className="text-[11px] text-amber-400 font-mono mt-0.5">
                          Req: {item.requestedQty} Packs {item.companyOrDistributor ? `• Dist: ${item.companyOrDistributor}` : ''} • Date: {item.recordedAt.split('T')[0]}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          item.urgency === 'life_saving'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30 animate-pulse'
                            : item.urgency === 'urgent'
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            : 'bg-slate-800 text-slate-400'
                        }`}>
                          {item.urgency.replace('_', ' ')}
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        {item.customerName ? (
                          <div className="flex items-center gap-1.5 text-slate-200">
                            <User className="w-3 h-3 text-cyan-400" />
                            <span>{item.customerName}</span>
                          </div>
                        ) : (
                          <span className="text-slate-500">Walk-in Customer</span>
                        )}
                        {item.customerPhone && (
                          <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1 mt-0.5">
                            <Phone className="w-3 h-3 text-emerald-400" />
                            <span>{item.customerPhone}</span>
                          </div>
                        )}
                        {item.prescribingDoctor && (
                          <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <Stethoscope className="w-3 h-3 text-violet-400" />
                            <span>{item.prescribingDoctor}</span>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center">
                        <select
                          value={item.status}
                          onChange={e => handleStatusChange(item.id, e.target.value as any)}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                            item.status === 'received_in_stock'
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                              : item.status === 'ordered'
                              ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30'
                              : item.status === 'cancelled'
                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                          }`}
                        >
                          <option value="pending" className="bg-slate-900 text-amber-300">Pending Demand</option>
                          <option value="ordered" className="bg-slate-900 text-cyan-300">Ordered to Distributor</option>
                          <option value="received_in_stock" className="bg-slate-900 text-emerald-300">Stock Received</option>
                          <option value="cancelled" className="bg-slate-900 text-rose-300">Cancelled</option>
                        </select>
                      </td>

                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {item.customerPhone && (
                            <button
                              type="button"
                              onClick={() => handleSendWhatsAppNotification(item)}
                              title="Notify customer via WhatsApp that medicine has arrived"
                              className="p-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/30 transition-colors"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDelete(item.id)}
                            className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 sm:p-4 border-t border-slate-800 bg-slate-950/70 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span>Real-time Out-of-Stock Ledger</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
};
