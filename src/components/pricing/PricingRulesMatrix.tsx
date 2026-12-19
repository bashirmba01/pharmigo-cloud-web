import React, { useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { db } from '../../services/db.ts';
import { PricingRule } from '../../types/pharmacy.ts';
import { Tag, Check, Save } from 'lucide-react';

export const PricingRulesMatrix: React.FC = () => {
  const { t } = useLanguage();
  const [rules, setRules] = useState<PricingRule[]>(() => db.getPricingRules());
  const [isSaved, setIsSaved] = useState(false);

  const handleUpdateRule = (id: string, updates: Partial<PricingRule>) => {
    setRules(prev => prev.map(r => r.id === id ? { ...r, ...updates } : r));
    setIsSaved(false);
  };

  const handleSaveAll = () => {
    db.savePricingRules(rules);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 3000);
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

        <button
          onClick={handleSaveAll}
          className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 transition-all hover:scale-105"
        >
          {isSaved ? <Check className="w-4 h-4 stroke-[3]" /> : <Save className="w-4 h-4" />}
          <span>{isSaved ? 'Rules Saved!' : 'Save All Pricing Rules'}</span>
        </button>
      </div>

      {/* Rules Matrix Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {rules.map(rule => (
          <div
            key={rule.id}
            className="glass-card modern-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 hover:border-amber-500/50 dark:hover:border-amber-500/50 transition-all space-y-4 shadow-sm"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">{rule.title}</h3>
                <span className="text-[10px] uppercase font-bold text-amber-600 dark:text-amber-400">
                  Target: {rule.customerType}
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-mono text-xs font-bold">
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
                    {rule.mode === 'mrp_minus_disc' ? 'Discount Percentage (%)' : 'Margin Percentage (%)'}
                  </label>
                  <input
                    type="number"
                    value={rule.value}
                    onChange={e => handleUpdateRule(rule.id, { value: parseFloat(e.target.value) || 0 })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-amber-600 dark:text-amber-400 font-mono font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1 font-semibold">Minimum Packs for Rule</label>
                  <input
                    type="number"
                    value={rule.minQty}
                    onChange={e => handleUpdateRule(rule.id, { minQty: parseInt(e.target.value) || 1 })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>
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
