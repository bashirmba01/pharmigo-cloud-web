import React, { createContext, useContext, useEffect, useState } from 'react';

export type AppTheme = 'light' | 'dark' | 'navy' | 'emerald' | 'warm';

export interface ThemeOption {
  id: AppTheme;
  nameEn: string;
  nameUr: string;
  namePs: string;
  nameAr: string;
  dotColor: string;
  badgeBg: string;
  icon: string;
  isDarkBase: boolean;
}

export const THEME_OPTIONS: ThemeOption[] = [
  { id: 'light', nameEn: 'Clean Light', nameUr: 'روشن موڈ', namePs: 'روښانه حالت', nameAr: 'الوضع الفاتح', dotColor: '#0284c7', badgeBg: 'bg-sky-500', icon: '☀️', isDarkBase: false },
  { id: 'dark', nameEn: 'Awais Charcoal', nameUr: 'چارکول ڈارک', namePs: 'چارکول تیاره', nameAr: 'الفحمي الداكن', dotColor: '#d4af37', badgeBg: 'bg-emerald-500', icon: '🌙', isDarkBase: true },
  { id: 'navy', nameEn: 'Royal Navy', nameUr: 'شاہی نیوی', namePs: 'شاهي نیلي', nameAr: 'الأزرق الملكي', dotColor: '#38bdf8', badgeBg: 'bg-blue-600', icon: '🌊', isDarkBase: true },
  { id: 'emerald', nameEn: 'Medical Emerald', nameUr: 'زمردی فارمیسی', namePs: 'شنه فارمسي', nameAr: 'الزمرد الطبي', dotColor: '#34d399', badgeBg: 'bg-emerald-600', icon: '🌿', isDarkBase: true },
  { id: 'warm', nameEn: 'Warm Sand', nameUr: 'آرام دہ کاغذی', namePs: 'ګرم کاغذي', nameAr: 'الرملي الدافئ', dotColor: '#d97706', badgeBg: 'bg-amber-600', icon: '📜', isDarkBase: false }
];

interface ThemeContextType {
  theme: AppTheme;
  setTheme: (t: AppTheme) => void;
  toggleTheme: () => void;
  isDark: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<AppTheme>(() => {
    const saved = localStorage.getItem('pharmigo_theme') as AppTheme;
    const valid: AppTheme[] = ['light', 'dark', 'navy', 'emerald', 'warm'];
    return valid.includes(saved) ? saved : 'dark';
  });

  const isDark = theme === 'dark' || theme === 'navy' || theme === 'emerald';

  useEffect(() => {
    localStorage.setItem('pharmigo_theme', theme);
    document.documentElement.setAttribute('data-theme', theme);

    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme, isDark]);

  const toggleTheme = () => {
    setTheme(prev => {
      if (prev === 'dark') return 'light';
      if (prev === 'light') return 'navy';
      if (prev === 'navy') return 'emerald';
      if (prev === 'emerald') return 'warm';
      return 'dark';
    });
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme, isDark }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within ThemeProvider');
  return context;
};

