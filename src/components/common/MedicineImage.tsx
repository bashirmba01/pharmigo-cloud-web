import React from 'react';
import { ShieldAlert } from 'lucide-react';

export type DosageCategory = 
  | 'Tablets'
  | 'Capsules'
  | 'Syrups & Suspensions'
  | 'Injections'
  | 'Ointments & Creams'
  | 'Eye / Ear Drops'
  | 'Vitamins & Supplements'
  | 'Sachets & Powders'
  | 'Inhalers'
  | 'General';

interface MedicineImageProps {
  product?: {
    name?: string;
    productName?: string;
    category?: string;
    image?: string;
    isNarcotic?: boolean;
  };
  name?: string;
  category?: string;
  image?: string;
  isNarcotic?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export const DOSAGE_PRESETS: { id: DosageCategory; label: string; icon: string; bg: string }[] = [
  { id: 'Tablets', label: 'Tablets (گولیاں)', icon: '⚪', bg: 'from-blue-500/20 to-cyan-500/10 text-cyan-400 border-cyan-500/30' },
  { id: 'Capsules', label: 'Capsules (کیپسول)', icon: '💊', bg: 'from-emerald-500/20 to-teal-500/10 text-emerald-400 border-emerald-500/30' },
  { id: 'Syrups & Suspensions', label: 'Syrup / Liquid (شربت)', icon: '🧪', bg: 'from-amber-500/20 to-orange-500/10 text-amber-400 border-amber-500/30' },
  { id: 'Ointments & Creams', label: 'Cream / Ointment (مرہم)', icon: '🧴', bg: 'from-purple-500/20 to-pink-500/10 text-purple-400 border-purple-500/30' },
  { id: 'Injections', label: 'Injection / Vials (انجکشن)', icon: '💉', bg: 'from-rose-500/20 to-red-500/10 text-rose-400 border-rose-500/30' },
  { id: 'Eye / Ear Drops', label: 'Drops (قطرے)', icon: '💧', bg: 'from-sky-500/20 to-blue-500/10 text-sky-400 border-sky-500/30' },
  { id: 'Vitamins & Supplements', label: 'Vitamins (وٹامنز)', icon: '🍊', bg: 'from-amber-500/20 to-yellow-500/10 text-yellow-400 border-yellow-500/30' },
  { id: 'Sachets & Powders', label: 'Sachets (ساشے)', icon: '📦', bg: 'from-teal-500/20 to-emerald-500/10 text-teal-400 border-teal-500/30' }
];

export const MedicineImage: React.FC<MedicineImageProps> = React.memo(function MedicineImage({
  product,
  name,
  category,
  image,
  isNarcotic,
  size = 'md',
  className = ''
}: MedicineImageProps) {
  const resolvedName = name || product?.name || product?.productName || '';
  const resolvedCategory = category || product?.category || 'Tablets';
  const resolvedImage = image || product?.image;
  const resolvedNarcotic = isNarcotic ?? product?.isNarcotic ?? false;
  const sizeClasses = {
    sm: 'w-9 h-9 text-base rounded-xl',
    md: 'w-12 h-12 text-xl rounded-2xl',
    lg: 'w-16 h-16 text-2xl rounded-2xl',
    xl: 'w-20 h-20 text-3xl rounded-3xl'
  }[size];

  // If a custom image was uploaded or provided as URL
  if (resolvedImage && resolvedImage.trim().length > 0) {
    return (
      <div className={`relative flex-shrink-0 overflow-hidden border border-slate-700/60 shadow-md ${sizeClasses} ${className}`}>
        <img
          src={resolvedImage}
          alt={resolvedName}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover"
          onError={(e) => {
            // fallback if custom image fails to load
            (e.target as HTMLElement).style.display = 'none';
          }}
        />
        {resolvedNarcotic && (
          <div className="absolute top-0.5 end-0.5 p-0.5 rounded bg-indigo-950/90 text-indigo-300 border border-indigo-500/40">
            <ShieldAlert className="w-2.5 h-2.5" />
          </div>
        )}
      </div>
    );
  }

  // Detect dosage form
  const cat = resolvedCategory.toLowerCase();
  let graphic: React.ReactNode;
  let bgGradient: string;

  if (cat.includes('capsule')) {
    // Dual tone capsule
    bgGradient = 'from-emerald-500/20 via-teal-500/15 to-slate-800/60 border-emerald-500/30 text-emerald-400';
    graphic = (
      <svg className="w-3/5 h-3/5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M14.5 4.5L19.5 9.5L12 17L7 12L14.5 4.5Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M7 12L4.5 14.5C3.11929 15.8807 3.11929 18.1193 4.5 19.5C5.88071 20.8807 8.11929 20.8807 9.5 19.5L12 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="currentColor" fillOpacity="0.3"/>
        <line x1="9.5" y1="9.5" x2="14.5" y2="14.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
      </svg>
    );
  } else if (cat.includes('syrup') || cat.includes('suspension') || cat.includes('liquid')) {
    // Medicine bottle
    bgGradient = 'from-amber-500/20 via-orange-500/15 to-slate-800/60 border-amber-500/30 text-amber-400';
    graphic = (
      <svg className="w-3/5 h-3/5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="7" y="7" width="10" height="14" rx="2" stroke="currentColor" strokeWidth="2"/>
        <path d="M9 7V4C9 3.44772 9.44772 3 10 3H14C14.5523 3 15 3.44772 15 4V7" stroke="currentColor" strokeWidth="2"/>
        <line x1="10" y1="12" x2="14" y2="12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
        <line x1="10" y1="15" x2="13" y2="15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
        <rect x="7" y="14" width="10" height="7" rx="1" fill="currentColor" fillOpacity="0.25"/>
      </svg>
    );
  } else if (cat.includes('cream') || cat.includes('ointment') || cat.includes('gel')) {
    // Ointment tube
    bgGradient = 'from-purple-500/20 via-pink-500/15 to-slate-800/60 border-purple-500/30 text-purple-400';
    graphic = (
      <svg className="w-3/5 h-3/5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M5 19L17 7L20 10L8 22L5 19Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        <path d="M17 7L18.5 5.5C19.3284 4.67157 20.6716 4.67157 21.5 5.5C22.3284 6.32843 22.3284 7.67157 21.5 8.5L20 10" stroke="currentColor" strokeWidth="2"/>
        <path d="M7 17L11 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
      </svg>
    );
  } else if (cat.includes('injection') || cat.includes('vial') || cat.includes('ampoule')) {
    // Syringe
    bgGradient = 'from-rose-500/20 via-red-500/15 to-slate-800/60 border-rose-500/30 text-rose-400';
    graphic = (
      <svg className="w-3/5 h-3/5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M18 3L21 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        <path d="M16.5 4.5L19.5 7.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        <path d="M15 6L8 13V16H11L18 9L15 6Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" fill="currentColor" fillOpacity="0.2"/>
        <path d="M8 16L3 21" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        <line x1="10.5" y1="10.5" x2="12.5" y2="8.5" stroke="currentColor" strokeWidth="1.5"/>
      </svg>
    );
  } else if (cat.includes('drop')) {
    // Dropper
    bgGradient = 'from-sky-500/20 via-blue-500/15 to-slate-800/60 border-sky-500/30 text-sky-400';
    graphic = (
      <svg className="w-3/5 h-3/5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M12 2.69141C12 2.69141 5 10.3804 5 15C5 18.866 8.13401 22 12 22C15.866 22 19 18.866 19 15C19 10.3804 12 2.69141 12 2.69141Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" fill="currentColor" fillOpacity="0.25"/>
      </svg>
    );
  } else if (cat.includes('vitamin') || cat.includes('supplement') || cat.includes('cac')) {
    // Effervescent / Vitamin
    bgGradient = 'from-amber-500/20 via-yellow-500/15 to-slate-800/60 border-yellow-500/30 text-yellow-400';
    graphic = (
      <svg className="w-3/5 h-3/5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity="0.2"/>
        <path d="M12 7V17M7 12H17" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        <circle cx="16" cy="8" r="1" fill="currentColor"/>
        <circle cx="8" cy="16" r="1.5" fill="currentColor"/>
      </svg>
    );
  } else {
    // Default: Scored Pharmaceutical Tablet
    bgGradient = 'from-cyan-500/20 via-blue-500/15 to-slate-800/60 border-cyan-500/30 text-cyan-400';
    graphic = (
      <svg className="w-3/5 h-3/5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity="0.2"/>
        <line x1="7" y1="7" x2="17" y2="17" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
      </svg>
    );
  }

  return (
    <div className={`relative flex items-center justify-center flex-shrink-0 bg-gradient-to-tr border shadow-sm ${bgGradient} ${sizeClasses} ${className}`}>
      {graphic}
      {resolvedNarcotic && (
        <div className="absolute -top-1 -end-1 p-0.5 rounded-full bg-indigo-900 text-indigo-300 border border-indigo-500/50 shadow">
          <ShieldAlert className="w-2.5 h-2.5" />
        </div>
      )}
    </div>
  );
});
