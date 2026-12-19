import React from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { db } from '../../services/db.ts';
import { NavTab } from './Sidebar.tsx';
import { Search, Pill, Users, Truck, X } from 'lucide-react';

// Round 8: topbar global search over REAL db records (medicines, customers,
// suppliers). Ctrl+K focuses the box; arrows + Enter navigate; click opens
// the relevant screen and broadcasts the selected record for that screen.

interface SearchResult {
  kind: 'product' | 'customer' | 'supplier';
  id: string;
  title: string;
  sub: string;
  tab: NavTab;
}

const KIND_ICON = {
  product: <Pill className="w-3.5 h-3.5 text-emerald-400" />,
  customer: <Users className="w-3.5 h-3.5 text-amber-400" />,
  supplier: <Truck className="w-3.5 h-3.5 text-cyan-400" />
};

export { isGlobalSearchShortcut } from '../../utils/shortcuts.ts';
import { isGlobalSearchShortcut } from '../../utils/shortcuts.ts';

export const GlobalSearch: React.FC<{ onNavigate: (tab: NavTab) => void }> = ({ onNavigate }) => {
  const { tr4 } = useLanguage();
  const [query, setQuery] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [activeIdx, setActiveIdx] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const mobileInputRef = React.useRef<HTMLInputElement>(null);
  const boxRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    // Round 11: capture phase on document so the shortcut fires even
    // when focus sits in the POS search box or another input whose
    // handlers might swallow the bubble-phase event. preventDefault
    // also stops the browser's own Ctrl+K address-bar search.
    const onKey = (e: KeyboardEvent) => {
      if (isGlobalSearchShortcut(e)) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(true);
        // On phones the inline box is hidden; open the mobile search panel.
        if (window.innerWidth < 640) {
          setMobileOpen(true);
          requestAnimationFrame(() => mobileInputRef.current?.select());
          return;
        }
        const input = inputRef.current;
        if (input) {
          input.focus();
          input.select();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);

  React.useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const results = React.useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const out: SearchResult[] = [];
    for (const p of db.getProducts()) {
      if (p.name.toLowerCase().includes(q) || (p.salt || '').toLowerCase().includes(q) || (p.company || '').toLowerCase().includes(q)) {
        out.push({ kind: 'product', id: p.id, title: p.name, sub: [p.salt, p.company].filter(Boolean).join(' • '), tab: 'inventory' });
        if (out.length >= 18) break;
      }
    }
    for (const c of db.getCustomers()) {
      if (c.name.toLowerCase().includes(q) || (c.phone || '').includes(q)) {
        out.push({ kind: 'customer', id: c.id, title: c.name, sub: c.phone || '', tab: 'customers' });
        if (out.length >= 24) break;
      }
    }
    for (const s of db.getSuppliers()) {
      if (s.name.toLowerCase().includes(q) || (s.company || '').toLowerCase().includes(q)) {
        out.push({ kind: 'supplier', id: s.id, title: s.name, sub: s.company || '', tab: 'suppliers' });
        if (out.length >= 30) break;
      }
    }
    return out.slice(0, 12);
  }, [query]);

  React.useEffect(() => { setActiveIdx(0); }, [query]);

  const choose = (r: SearchResult) => {
    try { sessionStorage.setItem('pharmigo_search_target', JSON.stringify({ kind: r.kind, id: r.id })); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent('pharmigo_global_search_select', { detail: { kind: r.kind, id: r.id } }));
    onNavigate(r.tab);
    setOpen(false);
    setMobileOpen(false);
    setQuery('');
    inputRef.current?.blur();
    mobileInputRef.current?.blur();
  };

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx(i => Math.min(results.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIdx(i => Math.max(0, i - 1)); }
    else if (e.key === 'Enter' && results[activeIdx]) { e.preventDefault(); choose(results[activeIdx]); }
    else if (e.key === 'Escape') { setOpen(false); setMobileOpen(false); inputRef.current?.blur(); mobileInputRef.current?.blur(); }
  };

  const kindLabel = (k: SearchResult['kind']) =>
    k === 'product'
      ? tr4('Medicine', 'دوا', 'درمل', 'دواء')
      : k === 'customer'
        ? tr4('Customer', 'گاہک', 'پېرودونکی', 'عميل')
        : tr4('Supplier', 'سپلائر', 'سپلائر', 'مورد');

  const resultsList = (
    <>
      {results.length === 0 ? (
        <div className="px-4 py-5 text-xs font-semibold text-slate-500 dark:text-slate-400 text-center">
          {tr4('Nothing found for', 'کچھ نہیں ملا:', 'هیڅ ونه موندل شو:', 'لا نتائج لـ')} “{query.trim()}”
        </div>
      ) : (
        <div className="max-h-[340px] overflow-y-auto custom-scrollbar p-1.5">
          {results.map((r, i) => (
            <button
              key={`${r.kind}-${r.id}`}
              type="button"
              onMouseEnter={() => setActiveIdx(i)}
              onClick={() => choose(r)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-start cursor-pointer transition-colors ${i === activeIdx ? 'bg-emerald-500/15 dark:bg-emerald-500/20' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
            >
              <span className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0">{KIND_ICON[r.kind]}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold text-slate-800 dark:text-slate-100 truncate">{r.title}</span>
                {r.sub && <span className="block text-[10px] text-slate-400 truncate">{r.sub}</span>}
              </span>
              <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 shrink-0">{kindLabel(r.kind)}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );

  return (
    <>
    {/* Mobile: search collapses to an icon; tapping opens a full-width panel */}
    <button
      type="button"
      onClick={() => { setMobileOpen(true); setOpen(true); requestAnimationFrame(() => mobileInputRef.current?.focus()); }}
      aria-label={tr4('Search medicine, customer…', 'دوا یا گاہک تلاش کریں…', 'درمل یا پېرودونکی ولټوئ…', 'ابحث عن دواء أو عميل…')}
      className="sm:hidden p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/60 cursor-pointer shrink-0"
    >
      <Search className="w-4 h-4" />
    </button>
    {mobileOpen && (
      <div className="sm:hidden fixed inset-x-3 top-[4.25rem] z-50 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-100 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={mobileInputRef}
            value={query}
            onChange={e => { setQuery(e.target.value); setOpen(true); }}
            onKeyDown={onInputKey}
            placeholder={tr4('Search medicine, customer…', 'دوا یا گاہک تلاش کریں…', 'درمل یا پېرودونکی ولټوئ…', 'ابحث عن دواء أو عميل…')}
            className="w-full bg-transparent text-sm font-semibold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none"
            aria-label="Global search"
          />
          <button type="button" onClick={() => { setMobileOpen(false); setQuery(''); }} aria-label="Close search" className="p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
        {query.trim().length >= 2 && resultsList}
      </div>
    )}

    <div ref={boxRef} className="relative hidden sm:block w-44 md:w-56 lg:w-72 shrink-0">
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/60 focus-within:border-emerald-500/60 focus-within:ring-2 focus-within:ring-emerald-500/20 transition-all">
        <Search className="w-4 h-4 text-slate-400 shrink-0" />
        <input
          ref={inputRef}
          value={query}
          onChange={e => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onInputKey}
          placeholder={tr4('Search medicine, customer…', 'دوا یا گاہک تلاش کریں…', 'درمل یا پېرودونکی ولټوئ…', 'ابحث عن دواء أو عميل…')}
          className="w-full bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none"
          aria-label="Global search"
        />
        {query ? (
          <button type="button" onClick={() => { setQuery(''); inputRef.current?.focus(); }} className="text-slate-400 hover:text-rose-400 cursor-pointer shrink-0" title="Clear">
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <kbd className="hidden lg:inline-flex px-1.5 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 text-[9px] font-black text-slate-500 dark:text-slate-300 shrink-0">Ctrl K</kbd>
        )}
      </div>

      {open && query.trim().length >= 2 && (
        <div className="absolute start-0 mt-2 w-[340px] max-w-[90vw] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
          {resultsList}
        </div>
      )}
    </div>
    </>
  );
};
