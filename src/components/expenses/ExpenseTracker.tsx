import React, { useState, useMemo } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { db } from '../../services/db.ts';
import { Expense } from '../../types/pharmacy.ts';
import { formatMoney } from '../../utils/money.ts';
import { getLocalDateKey } from '../../utils/dateTime.ts';
import { Receipt, Plus, Calendar, Tag, X, Building2, Trash2, Search, CheckCircle2, Pencil } from 'lucide-react';

export const ExpenseTracker: React.FC = () => {
  const { t } = useLanguage();
  const { user, selectedAgencyId: globalAgencyId } = useAuth();
  const settings = db.getSettings();

  const isSuperAdmin = user.portalType === 'admin';
  const partnerBranchId = user.agencyId || 'central';
  const [selectedBranch, setSelectedBranch] = useState<string>(() => {
    if (!isSuperAdmin) return partnerBranchId;
    return globalAgencyId || 'central';
  });

  const effectiveBranch = isSuperAdmin ? selectedBranch : partnerBranchId;
  const agencies = useMemo(() => db.getAgencies(), []);

  const [expenses, setExpenses] = useState<Expense[]>(() => db.getExpenses());
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingExp, setEditingExp] = useState<Expense | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>(getLocalDateKey().slice(0, 7));
  const [expSearch, setExpSearch] = useState<string>('');
  // Inline add-category (UI sweep 2026-12-22)
  const [customCategory, setCustomCategory] = useState('');
  const [editCustomCategory, setEditCustomCategory] = useState('');
  const DEFAULT_CATEGORIES = ['Shop Rent', 'Electricity & Utilities', 'Staff Tea & Refreshment', 'Generator Fuel', 'Packaging & Polythene Bags', 'Maintenance & Repairs', 'Software & Stationery', 'Other Miscellaneous'];
  const allCategories = useMemo(() => {
    const extra = expenses.map(e => e.category).filter(c => c && !DEFAULT_CATEGORIES.includes(c));
    return [...DEFAULT_CATEGORIES, ...Array.from(new Set(extra))];
  }, [expenses]);
  const [toastMsg, setToastMsg] = useState<string>('');

  const [newExp, setNewExp] = useState({
    category: 'Electricity & Utilities',
    amount: '',
    spentOn: getLocalDateKey(),
    note: ''
  });

  // Separate operating expenses from supplier/handover settlements (#50/51/53)
  const isSettlementEntry = (cat: string) => {
    const c = (cat || '').toLowerCase();
    return c.includes('handover') || c.includes('distributor payment') || c.includes('supplier payment');
  };

  const scopedExpenses = useMemo(() => {
    let list = (isSuperAdmin && effectiveBranch === 'all')
      ? expenses
      : expenses.filter(e => {
          const eAg = (e.agencyId || 'central').toLowerCase().trim();
          const eff = (effectiveBranch || 'central').toLowerCase().trim();
          if (eff === 'central' || eff === 'ag1') {
            return eAg === 'central' || eAg === 'ag1' || !e.agencyId;
          }
          return eAg === eff;
        });
    if (expSearch.trim()) {
      const q = expSearch.toLowerCase().trim();
      list = list.filter(e =>
        (e.note && e.note.toLowerCase().includes(q)) ||
        (e.category && e.category.toLowerCase().includes(q)) ||
        (e.recordedBy && e.recordedBy.toLowerCase().includes(q))
      );
    }
    return list;
  }, [expenses, effectiveBranch, isSuperAdmin, expSearch]);

  const filteredExpenses = useMemo(() => {
    let operating = scopedExpenses.filter(e => !isSettlementEntry(e.category));
    if (monthFilter !== 'all') {
      operating = operating.filter(e => String(e.spentOn || '').startsWith(monthFilter));
    }
    if (categoryFilter === 'all') return operating;
    return operating.filter(e => e.category === categoryFilter);
  }, [scopedExpenses, categoryFilter, monthFilter]);

  const settlementEntries = useMemo(() => scopedExpenses.filter(e => isSettlementEntry(e.category)), [scopedExpenses]);

  const totalSpent = filteredExpenses.reduce((s, e) => s + e.amount, 0);

  const formatReadableDate = (raw?: string) => {
    if (!raw) return '—';
    // Date-only strings are PKT calendar dates — never TZ-shift them.
    const dateOnly = raw.split('T')[0];
    const d = new Date(`${dateOnly}T12:00:00+05:00`);
    if (isNaN(d.getTime())) return dateOnly;
    return d.toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', day: '2-digit', month: 'short', year: 'numeric' });
  };

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round((parseFloat(newExp.amount) || 0) * 100) / 100;
    if (!newExp.category.trim()) {
      setToastMsg('Category name likhen ya list se select karen.');
      setTimeout(() => setToastMsg(''), 3500);
      return;
    }
    if (amt <= 0) {
      setToastMsg('Expense amount 0 se zyada hona chahiye.');
      setTimeout(() => setToastMsg(''), 3500);
      return;
    }

    const targetBranch = effectiveBranch === 'all' ? 'central' : effectiveBranch;
    const targetAgency = agencies.find(a => a.id === targetBranch);

    const exp: Expense = {
      id: 'exp_' + Date.now(),
      category: newExp.category,
      amount: amt,
      spentOn: newExp.spentOn,
      note: newExp.note || 'Store expense',
      recordedBy: user.fullName || user.username || 'Admin',
      agencyId: targetBranch,
      agencyName: targetAgency?.name || 'Main Branch / Central HQ'
    };

    db.addExpense(exp);
    setExpenses(db.getExpenses());
    setShowAddModal(false);
    setToastMsg(`Expense "${exp.category}" (${formatMoney(exp.amount, settings.currencySymbol)}) recorded.`);
    setTimeout(() => setToastMsg(''), 3500);
    setNewExp({
      category: 'Electricity & Utilities',
      amount: '',
      spentOn: getLocalDateKey(),
      note: ''
    });
  };

  const handleSaveEditExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExp || (Number(editingExp.amount) || 0) <= 0) {
      setToastMsg('Expense amount 0 se zyada hona chahiye.');
      setTimeout(() => setToastMsg(''), 3500);
      return;
    }
    db.saveExpense({ ...editingExp, amount: Math.round(Number(editingExp.amount) * 100) / 100 });
    setExpenses(db.getExpenses());
    setEditingExp(null);
    setToastMsg(`Expense "${editingExp.category}" updated.`);
    setTimeout(() => setToastMsg(''), 3000);
  };

  const handleDeleteExpense = (exp: Expense) => {
    if (!window.confirm(`Delete expense "${exp.category}" (${formatMoney(exp.amount, settings.currencySymbol)})?`)) return;
    db.deleteExpense(exp.id);
    setExpenses(db.getExpenses());
    setToastMsg(`Expense entry deleted.`);
    setTimeout(() => setToastMsg(''), 3000);
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Receipt className="w-6 h-6 text-rose-500" />
            <span>{t('nav_expenses')}</span>
            {effectiveBranch !== 'all' && (
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 font-bold">
                {agencies.find(a => a.id === effectiveBranch)?.name || (effectiveBranch === 'central' || effectiveBranch === 'ag1' ? 'Main Branch / Central HQ' : effectiveBranch)}
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isSuperAdmin
              ? 'Track pharmacy operational expenses across all branches (Shop Rent, Bills, Refreshments, Maintenance).'
              : `Operational expenses ledger strictly isolated to ${user.agencyName || 'Your Franchise Branch'}.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Branch Filter for Admin / Locked Badge for Partner */}
          {isSuperAdmin ? (
            (() => {
              const otherAgencies = agencies.filter(ag => ag.id !== 'central' && ag.id !== 'ag1');
              if (otherAgencies.length === 0) {
                return (
                  <div className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 shadow-sm">
                    <Building2 className="w-3.5 h-3.5 text-rose-500" />
                    <span>🏛️ Main Branch / Central HQ (مرکزی برانچ)</span>
                  </div>
                );
              }
              return (
                <div className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold shadow-sm">
                  <Building2 className="w-3.5 h-3.5 text-rose-500" />
                  <select
                    value={selectedBranch}
                    onChange={e => setSelectedBranch(e.target.value)}
                    className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer"
                  >
                    <option value="central">🏛️ Main Branch / Central HQ (مرکزی برانچ)</option>
                    {otherAgencies.map(ag => (
                      <option key={ag.id} value={ag.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                        {ag.code}: {ag.name} ({ag.city})
                      </option>
                    ))}
                    <option value="all">🏢 All Branches (تمام برانچز کے اخراجات)</option>
                  </select>
                </div>
              );
            })()
          ) : (
            <div className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-purple-500/10 border border-purple-500/30 text-purple-700 dark:text-purple-300 text-xs font-bold shadow-sm">
              <Building2 className="w-3.5 h-3.5 text-purple-500" />
              <span>{user.agencyName || 'Franchise Branch'}</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-purple-500/20 uppercase font-mono">Branch Expenses Only</span>
            </div>
          )}

          <div className="px-4 py-2 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs shadow-sm">
            <span className="text-slate-500 dark:text-slate-400">Total ({monthFilter === 'all' ? 'All time' : monthFilter}): </span>
            <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
              {formatMoney(totalSpent, settings.currencySymbol)}
            </span>
          </div>

          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-rose-500 hover:bg-rose-400 text-white font-black text-xs shadow-lg shadow-rose-500/20 transition-all hover:scale-105"
          >
            <Plus className="w-4 h-4" />
            Add Expense
          </button>
        </div>
      </div>

      {/* Filter & Toast Bar */}
      {toastMsg && (
        <div className="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[160px] sm:min-w-[200px]">
          <Search className="w-4 h-4 absolute start-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search expense note, category, staff..."
            value={expSearch}
            onChange={e => setExpSearch(e.target.value)}
            className="w-full py-2 ps-9 pe-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
          />
        </div>
        <input
          type="month"
          value={monthFilter === 'all' ? '' : monthFilter}
          onChange={e => setMonthFilter(e.target.value || 'all')}
          className="py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
          title="Month filter (clear for all time)"
        />
        <select
          value={categoryFilter}
          onChange={e => setCategoryFilter(e.target.value)}
          className="py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
        >
          <option value="all">All Categories (تمام اخراجات)</option>
          {allCategories.map(c => <option key={c}>{c}</option>)}
        </select>
      </div>

      {/* Expenses Table */}
      <div className="glass-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
        <table className="w-full min-w-[600px] text-xs text-start">
          <thead>
            <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 text-[11px]">
              <th className="pb-3 text-start font-bold">Date</th>
              <th className="pb-3 text-start font-bold">Category</th>
              {isSuperAdmin && effectiveBranch === 'all' && (
                <th className="pb-3 text-start font-bold">Branch (برانچ)</th>
              )}
              <th className="pb-3 text-start font-bold">Description / Note</th>
              <th className="pb-3 text-start font-bold">Recorded By</th>
              <th className="pb-3 text-end font-bold">Amount</th>
              <th className="pb-3 text-center font-bold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
            {filteredExpenses.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-400 italic">
                  No expenses recorded for this branch.
                </td>
              </tr>
            ) : (
              filteredExpenses.map(e => (
                <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                  <td className="py-3 font-mono text-slate-600 dark:text-slate-400">{formatReadableDate(e.spentOn)}</td>
                  <td className="py-3 font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-rose-500" />
                    <span>{e.category}</span>
                  </td>
                  {isSuperAdmin && effectiveBranch === 'all' && (
                    <td className="py-3">
                      <span className="px-2 py-0.5 rounded-lg bg-purple-500/10 text-purple-700 dark:text-purple-300 font-bold text-[10px] font-mono">
                        {e.agencyName || 'Main Branch'}
                      </span>
                    </td>
                  )}
                  <td className="py-3 text-slate-700 dark:text-slate-300">{e.note}</td>
                  <td className="py-3 text-slate-500 dark:text-slate-400">{e.recordedBy}</td>
                  <td className="py-3 text-end font-mono font-bold text-rose-600 dark:text-rose-400">
                    {formatMoney(e.amount, settings.currencySymbol)}
                  </td>
                  <td className="py-3 text-center">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditingExp({ ...e, spentOn: (e.spentOn || '').split('T')[0] })}
                        title="Edit Expense Entry"
                        className="p-1.5 rounded-lg hover:bg-amber-500/15 text-slate-400 hover:text-amber-500 transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteExpense(e)}
                        title="Delete Expense Entry"
                        className="p-1.5 rounded-lg hover:bg-rose-500/15 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Separate Supplier & Handover Settlements Section (#50/51) */}
      {settlementEntries.length > 0 && (
        <div className="glass-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">Supplier Payments & Cash Handovers (Not Operating Expenses)</h3>
              <p className="text-[11px] text-slate-500">Excluded from Operating Expense KPIs to match Financial P&amp;L Reports.</p>
            </div>
            <span className="font-mono font-bold text-xs px-3 py-1 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
              {formatMoney(settlementEntries.reduce((s, e) => s + e.amount, 0), settings.currencySymbol)}
            </span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/50 text-xs">
            {settlementEntries.map(se => (
              <div key={se.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-slate-900 dark:text-white">{se.category}</span>
                  <span className="text-slate-400 mx-2">•</span>
                  <span className="text-slate-600 dark:text-slate-400">{se.note}</span>
                  <span className="text-slate-400 mx-2">•</span>
                  <span className="font-mono text-[11px] text-slate-400">{formatReadableDate(se.spentOn)}</span>
                </div>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                  {formatMoney(se.amount, settings.currencySymbol)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Expense Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-bold text-slate-900 dark:text-white text-base">Record Operational Expense</h3>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-900 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddExpense} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Expense Category *</label>
                <select
                  value={allCategories.includes(newExp.category) ? newExp.category : '__add_new_category__'}
                  onChange={e => {
                    if (e.target.value === '__add_new_category__') { setNewExp({ ...newExp, category: customCategory }); return; }
                    setNewExp({ ...newExp, category: e.target.value });
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold"
                >
                  {allCategories.map(c => <option key={c}>{c}</option>)}
                  <option value="__add_new_category__">+ Nayi Category Add Karein</option>
                </select>
                {!allCategories.includes(newExp.category) && (
                  <input
                    type="text"
                    value={customCategory}
                    autoFocus
                    onChange={e => { setCustomCategory(e.target.value); setNewExp({ ...newExp, category: e.target.value }); }}
                    placeholder="New category name * (e.g. Courier / Delivery)"
                    className="mt-2 w-full py-2 px-3 rounded-xl bg-emerald-500/10 border border-emerald-500/40 text-slate-900 dark:text-white font-semibold focus:outline-none focus:border-emerald-500"
                  />
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Amount (Rs.) *</label>
                  <input
                    type="number"
                    required
                    placeholder="e.g. 2500"
                    value={newExp.amount}
                    onChange={e => setNewExp({ ...newExp, amount: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 font-mono text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Date</label>
                  <input
                    type="date"
                    value={newExp.spentOn}
                    onChange={e => setNewExp({ ...newExp, spentOn: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Particulars / Note</label>
                <input
                  type="text"
                  placeholder="Details of expense..."
                  value={newExp.note}
                  onChange={e => setNewExp({ ...newExp, note: e.target.value })}
                  className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-black text-xs transition-all shadow-lg shadow-rose-500/20 mt-2"
              >
                Record Expense
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Expense Modal (#51) */}
      {editingExp && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-bold text-slate-900 dark:text-white text-base">Edit Expense Entry</h3>
              <button onClick={() => setEditingExp(null)} className="text-slate-400 hover:text-slate-900 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditExpense} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Expense Category *</label>
                <select
                  value={allCategories.includes(editingExp.category) ? editingExp.category : '__add_new_category__'}
                  onChange={e => {
                    if (e.target.value === '__add_new_category__') { setEditingExp({ ...editingExp, category: editCustomCategory }); return; }
                    setEditingExp({ ...editingExp, category: e.target.value });
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold"
                >
                  {allCategories.map(c => <option key={c}>{c}</option>)}
                  <option value="__add_new_category__">+ Nayi Category Add Karein</option>
                </select>
                {!allCategories.includes(editingExp.category) && (
                  <input type="text" value={editCustomCategory} autoFocus
                    onChange={e => { setEditCustomCategory(e.target.value); setEditingExp({ ...editingExp, category: e.target.value }); }}
                    placeholder="New category name *"
                    className="mt-2 w-full py-2 px-3 rounded-xl bg-emerald-500/10 border border-emerald-500/40 text-slate-900 dark:text-white font-semibold focus:outline-none focus:border-emerald-500" />
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Amount (Rs.) *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={editingExp.amount}
                    onChange={e => setEditingExp({ ...editingExp, amount: parseFloat(e.target.value) || 0 })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 font-mono text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Date</label>
                  <input
                    type="date"
                    value={editingExp.spentOn}
                    onChange={e => setEditingExp({ ...editingExp, spentOn: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Particulars / Note</label>
                <input
                  type="text"
                  value={editingExp.note}
                  onChange={e => setEditingExp({ ...editingExp, note: e.target.value })}
                  className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition-all shadow-lg mt-2 cursor-pointer"
              >
                Save Changes
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
