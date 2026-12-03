import { MedicineBatch } from '../types/pharmacy.ts';

export interface ExpiryAnalysis {
  daysLeft: number;
  status: 'expired' | 'critical' | 'warning' | 'safe';
  badgeColor: string;
  badgeTextUr: string;
  badgeTextEn: string;
}

export const analyzeBatchExpiry = (expiryDateStr: string): ExpiryAnalysis => {
  const today = new Date();
  const expDate = new Date(expiryDateStr);
  const diffTime = expDate.getTime() - today.getTime();
  const daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (daysLeft <= 0) {
    return {
      daysLeft,
      status: 'expired',
      badgeColor: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
      badgeTextUr: 'ایکسپائر شدہ',
      badgeTextEn: 'Expired'
    };
  }
  if (daysLeft <= 30) {
    return {
      daysLeft,
      status: 'critical',
      badgeColor: 'bg-amber-500/20 text-amber-400 border-amber-500/30 animate-pulse',
      badgeTextUr: `${daysLeft} دن باقی`,
      badgeTextEn: `${daysLeft}d Left`
    };
  }
  if (daysLeft <= 90) {
    return {
      daysLeft,
      status: 'warning',
      badgeColor: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
      badgeTextUr: `${daysLeft} دن باقی`,
      badgeTextEn: `${daysLeft}d Left`
    };
  }
  return {
    daysLeft,
    status: 'safe',
    badgeColor: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    badgeTextUr: 'محفوظ',
    badgeTextEn: 'Safe'
  };
};

export const sortBatchesFEFO = (batches: MedicineBatch[]): MedicineBatch[] => {
  return [...batches].sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime());
};
