import React from 'react';
import { Keyboard } from 'lucide-react';
import { ModalShell } from '../common/ModalShell.tsx';

// POS keyboard-shortcut reference (UI/UX premium pass). Cashiers run the
// counter keyboard-first; every shortcut the terminal listens to is
// listed here so the flow is discoverable without training.

export interface PosShortcut {
  keys: string;
  actionEn: string;
  actionUr: string;
}

export const POS_SHORTCUTS: PosShortcut[] = [
  { keys: 'F2', actionEn: 'Focus medicine search', actionUr: 'دوا سرچ پر جائیں' },
  { keys: '↑ / ↓', actionEn: 'Move in search suggestions', actionUr: 'سرچ فہرست میں اوپر نیچے' },
  { keys: 'PgUp / PgDn', actionEn: 'Jump 5 suggestions', actionUr: '5 تجاویز آگے پیچھے' },
  { keys: 'Enter', actionEn: 'Add highlighted medicine / go to payment', actionUr: 'دوا شامل کریں / ادائیگی پر جائیں' },
  { keys: 'Esc', actionEn: 'Clear search (again: leave search)', actionUr: 'سرچ صاف کریں' },
  { keys: 'F7', actionEn: 'Focus invoice discount %', actionUr: 'رعایت % پر جائیں' },
  { keys: 'F8', actionEn: 'Focus Paid Amount', actionUr: 'وصول شدہ رقم پر جائیں' },
  { keys: 'F9', actionEn: 'Hold current cart', actionUr: 'موجودہ بل روک کر رکھیں' },
  { keys: 'F6', actionEn: 'Recall held carts', actionUr: 'روکے ہوئے بل واپس لائیں' },
  { keys: 'F4', actionEn: 'Complete sale & print memo', actionUr: 'فروخت مکمل + پرنٹ' },
  { keys: '?', actionEn: 'This shortcuts help', actionUr: 'یہ مدد کھولیں' },
];

export const ShortcutsHelp: React.FC<{
  open: boolean;
  onClose: () => void;
  tLabel: (en: string, ur: string) => string;
}> = ({ open, onClose, tLabel }) => (
  <ModalShell
    open={open}
    onClose={onClose}
    title={tLabel('Keyboard Shortcuts', 'کی بورڈ شارٹ کٹس')}
    subtitle={tLabel('Run the counter without touching the mouse', 'ماؤس چھوئے بغیر کاؤنٹر چلائیں')}
    icon={(
      <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
        <Keyboard className="w-5 h-5" />
      </div>
    )}
    maxWidthClass="max-w-md"
  >
    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
      {POS_SHORTCUTS.map(s => (
        <li key={s.keys} className="flex items-center justify-between gap-3 py-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{tLabel(s.actionEn, s.actionUr)}</span>
          <kbd className="shrink-0 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 border-b-2 font-mono text-[11px] font-black text-slate-800 dark:text-slate-100">
            {s.keys}
          </kbd>
        </li>
      ))}
    </ul>
    <p className="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
      {tLabel(
        'Tip: scan a barcode anytime — the scanner works even while you type. After adding a medicine, quantity is selected so you can type the count and press Enter.',
        'مشورہ: بارکوڈ کسی بھی وقت اسکین کریں۔ دوا شامل ہونے پر تعداد خود منتخب ہو جاتی ہے — گنتی لکھ کر Enter دبائیں۔'
      )}
    </p>
  </ModalShell>
);
