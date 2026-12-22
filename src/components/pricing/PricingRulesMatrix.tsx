import React, { useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { db } from '../../services/db.ts';
import { PricingRule } from '../../types/pharmacy.ts';
import { Tag, Check, Save, Plus, Trash2 } from 'lucide-react';

export const PricingRulesMatrix: React.FC = () => {
  const { t } = useLanguage();
  const [rules, setRules] = useState<PricingRule[]>(() => db.getPricingRules());
  const [isSaved, setIsSaved] = useState(false);
  const [savedRuleId, setSavedRuleId] = useState<string | null>(null);

  const handleUpdateRule = (id: string, updates: Partial<PricingRule>) => {
    setRules(prev => prev.map(r => r.id === id ? { ...r, ...updates } : r));
    setIsSaved(false);
  };

  const handleSaveRule = (rule: PricingRule) => {
    db.savePricingRule(rule);
    setRules(db.getPricingRules());
    setSavedRuleId(rule.id);
    setTimeout(() => setSavedRuleId(null), 2500);
  };

  const handleSaveAll = () => {
    // Per-rule upsert: never overwrite the whole pool (portal-created
    // rules absent from this stale local list must survive).
    rules.forEach(r => db.savePricingRule(r));
    setRules(db.getPricingRules());
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 3000);
  };

  const handleAddRule = () => {
    const rule: PricingRule = {
      id: `rule_${Date.now()}`,
      customerType: 'retail',
      title: 'New Pricing Rule',
      mode: 'mrp_minus_disc',
      value: 0,
      minQty: 1,
      description: ''
    };
    setRules(prev => [...prev, rule]);
    setIsSaved(false);
  };

  const handleDeleteRule = (id: string) => {
    db.deletePricingRule(id);
    setRules(prev => prev.filter(r => r.id !== id));
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Tag className="w-6 h-6 text-amber-500 dark:text-amber-400" />
            <span>{t('nav_pricing')}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Define automated tier margins and discounts for walk-in patients, doctors, hospitals, and distributors.
          </p>
        </div>

        <div className="flex items-center gap-2">
        <button
          onClick={handleAddRule}
          className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-black text-xs border border-slate-200 dark:border-slate-700 transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Add Rule</span>
        </button>
        <button
          onClick={handleSaveAll}
          className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 transition-all hover:scale-105"
        >
          {isSaved ? <Check className="w-4 h-4 stroke-[3]" /> : <Save className="w-4 h-4" />}
          <span>{isSaved ? 'Rules Saved!' : 'Save All Pricing Rules'}</span>
        </button>
        </div>
      </div>

      {/* Rules Matrix Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {rules.map(rule => (
          <div
            key={rule.id}
            className="glass-card modern-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 hover:border-amber-500/50 dark:hover:border-amber-500/50 transition-all space-y-4 shadow-sm"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex-1 pe-3 min-w-0">
                <input
                  type="text"
                  value={rule.title}
                  onChange={e => handleUpdateRule(rule.id, { title: e.target.value })}
                  className="w-full bg-transparent text-base font-black text-slate-900 dark:text-white focus:outline-none focus:border-b focus:border-amber-500"
                />
                <select
                  value={rule.customerType}
                  onChange={e => handleUpdateRule(rule.id, { customerType: e.target.value as PricingRule['customerType'] })}
                  className="mt-1 py-1 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] uppercase font-bold text-amber-600 dark:text-amber-400"
                >
                  <option value="retail">Retail / Walk-in</option>
                  <option value="doctor">Doctor</option>
                  <option value="hospital">Hospital</option>
                  <option value="distributor">Distributor / Wholesale</option>
                </select>
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-mono text-xs font-bold shrink-0 whitespace-nowrap">
                Min Qty: {rule.minQty}
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1 font-semibold">Pricing Calculation Mode</label>
                <select
                  value={rule.mode}
                  onChange={e => handleUpdateRule(rule.id, { mode: e.target.value as any })}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold focus:outline-none focus:border-amber-500"
                >
                  <option value="mrp_minus_disc">Standard MRP minus Discount %</option>
                  <option value="cost_plus_margin">Trade Price (TP) plus Margin %</option>
                  <option value="fixed">Fixed Custom Rate</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1 font-semibold">
                    {rule.mode === 'mrp_minus_disc' ? 'Discount Percentage (%)' : rule.mode === 'fixed' ? 'Fixed Rate (Rs/pack)' : 'Margin Percentage (%)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={rule.mode === 'fixed' ? undefined : 100}
                    value={rule.value}
                    onChange={e => {
                      const raw = parseFloat(e.target.value);
                      const bounded = isNaN(raw) ? 0 : rule.mode === 'fixed' ? Math.max(0, raw) : Math.min(100, Math.max(0, raw));
                      handleUpdateRule(rule.id, { value: bounded });
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-amber-600 dark:text-amber-400 font-mono font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1 font-semibold">Minimum Packs for Rule</label>
                  <input
                    type="number"
                    value={rule.minQty}
                    onChange={e => handleUpdateRule(rule.id, { minQty: Math.max(1, parseInt(e.target.value) || 1) })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={() => handleSaveRule(rule)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px]"
                >
                  {savedRuleId === rule.id ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{savedRuleId === rule.id ? 'Saved' : 'Save Rule'}</span>
                </button>
                <button
                  onClick={() => handleDeleteRule(rule.id)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/40 text-rose-600 dark:text-rose-400 font-black text-[11px] border border-rose-200 dark:border-rose-800/60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1 font-semibold">Rule Policy Description</label>
                <input
                  type="text"
                  value={rule.description}
                  onChange={e => handleUpdateRule(rule.id, { description: e.target.value })}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-300 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
