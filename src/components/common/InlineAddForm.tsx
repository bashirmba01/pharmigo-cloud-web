import React, { useState } from 'react';

/**
 * Inline add-record form (hard rule 2026-12-22): every dropdown that
 * picks an existing record offers "＋ Naya/Nayi … Add Karein" so the
 * user never leaves the form. Essential fields only; on save the
 * caller persists + auto-selects, original form values stay intact.
 */
export interface InlineAddField {
  key: string;
  label: string;
  type?: 'text' | 'tel' | 'number';
  placeholder?: string;
  required?: boolean;
}

interface InlineAddFormProps {
  fields: InlineAddField[];
  saveLabel?: string;
  onSave: (values: Record<string, string>) => void;
  onCancel: () => void;
}

export const InlineAddForm: React.FC<InlineAddFormProps> = ({ fields, saveLabel = 'Save & Select', onSave, onCancel }) => {
  const [values, setValues] = useState<Record<string, string>>({});
  const valid = fields.every(f => !f.required || (values[f.key] || '').trim().length > 0);
  return (
    <div className="mt-2 p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
      {fields.map((f, i) => (
        <input
          key={f.key}
          type={f.type || 'text'}
          value={values[f.key] || ''}
          autoFocus={i === 0}
          onChange={e => setValues(prev => ({ ...prev, [f.key]: e.target.value }))}
          onKeyDown={e => { if (e.key === 'Enter' && valid) { e.preventDefault(); onSave(values); } }}
          placeholder={`${f.label}${f.required ? ' *' : ''}${f.placeholder ? ` (${f.placeholder})` : ''}`}
          aria-label={f.label}
          className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
        />
      ))}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={!valid}
          onClick={() => onSave(values)}
          className="flex-1 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-black cursor-pointer"
        >
          {saveLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  );
};

/** Sentinel option value used by record-picker dropdowns. */
export const ADD_NEW_VALUE = '__add_new_record__';
