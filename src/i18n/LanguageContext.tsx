import React, { createContext, useContext, useState, useEffect } from 'react';
import { en } from './en.ts';
import { ur } from './ur.ts';
import { ps } from './ps.ts';
import { ar } from './ar.ts';

export type Language = 'en' | 'ur' | 'ps' | 'ar';
export type DisplayMode = 'international' | 'bilingual' | 'urdu';

/**
 * Universal Regex Engine to purge parenthesized Urdu/Arabic, slashed Urdu, and Urdu subtitles
 * while preserving 100% pure English text, Latin characters, numbers, and symbols.
 */
export function cleanPureEnglish(text: string): string {
  if (!text || typeof text !== 'string') return text;
  let str = text;

  // Pattern 1: Urdu before English in parentheses: e.g. 'سب ٹوٹل (Subtotal):' -> 'Subtotal:' or '💵 نقد (Cash)' -> '💵 Cash'
  str = str.replace(/([\u0600-\u06FF]+[\u0600-\u06FF\s]*)\s*\(([^)]*[a-zA-Z][^)]*)\)/g, (_match, _urduPart, enPart) => {
    return ' ' + enPart.trim();
  });

  // Pattern 2: English before Urdu in parentheses: e.g. 'Qty (تعداد)' -> 'Qty'
  str = str.replace(/\s*\([^)]*[\u0600-\u06FF][^)]*\)/g, '');

  // Pattern 3: English / Urdu: e.g. 'Tokens / ٹوکن بلز' -> 'Tokens', 'Next Customer / اگلا گاہک (Enter)' -> 'Next Customer (Enter)'
  str = str.replace(/\s*\/\s*[\u0600-\u06FF][\u0600-\u06FF\s،۔؛!؟-]*/g, ' ');

  // Pattern 4: Urdu / English: e.g. 'ٹوکن بلز / Tokens' -> 'Tokens'
  str = str.replace(/[\u0600-\u06FF]+[\u0600-\u06FF\s،۔؛!؟-]*\s*\/\s*/g, '');

  // Pattern 5: Trailing Urdu after dash, colon, or bullet
  str = str.replace(/\s*[-•:]\s*[\u0600-\u06FF].*$/g, '');

  // Pattern 6: Any remaining Urdu characters mixed with English
  if (/[a-zA-Z]/.test(str) && /[\u0600-\u06FF]/.test(str)) {
    str = str.replace(/[\u0600-\u06FF]+/g, '');
  }

  // Cleanup redundant whitespaces
  str = str.replace(/\s{2,}/g, ' ');
  return str.trim();
}

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  displayMode: DisplayMode;
  setDisplayMode: (mode: DisplayMode) => void;
  isPureEnglish: boolean;
  currencyCode: string;
  t: (key: keyof typeof en) => string;
  tLabel: (enText: string, urText?: string, bilingualText?: string) => string;
  cleanPureEnglish: (text: string) => string;
  isRTL: boolean;
}

const translations = { en, ur, ps, ar };

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const getSavedCurrency = (): string => {
  try {
    const raw = localStorage.getItem('pharmigo_settings');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.currencyCode) return parsed.currencyCode;
    }
  } catch {}
  return 'PKR';
};

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('pharmigo_language');
      if (saved === 'ur' || saved === 'ps' || saved === 'en' || saved === 'ar') {
        return saved as Language;
      }
    } catch {}
    return 'en';
  });

  const [currencyCode, setCurrencyCode] = useState<string>(() => getSavedCurrency());

  const [displayMode, setDisplayModeState] = useState<DisplayMode>(() => {
    try {
      const saved = localStorage.getItem('pharmigo_display_mode');
      if (saved === 'international' || saved === 'bilingual' || saved === 'urdu') {
        return saved as DisplayMode;
      }
      return 'international';
    } catch {
      return 'international';
    }
  });

  const isRTL = language === 'ur' || language === 'ps' || language === 'ar';
  const isPureEnglish = language === 'en' && displayMode !== 'bilingual';

  useEffect(() => {
    try {
      localStorage.setItem('pharmigo_language', language);
    } catch {}
    document.documentElement.lang = language;
    document.documentElement.dir = isRTL ? 'rtl' : 'ltr';
  }, [language, isRTL]);

  // Global DOM Sanitizer: When pure English / international mode is active, scrub residual Urdu from DOM
  useEffect(() => {
    if (!isPureEnglish) return;

    const sanitizeNode = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE && node.nodeValue) {
        if (/[\u0600-\u06FF]/.test(node.nodeValue) && /[a-zA-Z]/.test(node.nodeValue)) {
          const cleaned = cleanPureEnglish(node.nodeValue);
          if (cleaned !== node.nodeValue) {
            node.nodeValue = cleaned;
          }
        }
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (el.title && /[\u0600-\u06FF]/.test(el.title) && /[a-zA-Z]/.test(el.title)) {
          el.title = cleanPureEnglish(el.title);
        }
        const inputEl = el as HTMLInputElement;
        if (inputEl.placeholder && /[\u0600-\u06FF]/.test(inputEl.placeholder) && /[a-zA-Z]/.test(inputEl.placeholder)) {
          inputEl.placeholder = cleanPureEnglish(inputEl.placeholder);
        }
        node.childNodes.forEach(sanitizeNode);
      }
    };

    if (document.body) {
      sanitizeNode(document.body);
    }

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'characterData' && m.target) {
          const val = m.target.nodeValue;
          if (val && /[\u0600-\u06FF]/.test(val) && /[a-zA-Z]/.test(val)) {
            const cleaned = cleanPureEnglish(val);
            if (cleaned !== val) {
              m.target.nodeValue = cleaned;
            }
          }
        } else if (m.type === 'childList') {
          m.addedNodes.forEach(sanitizeNode);
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => observer.disconnect();
  }, [isPureEnglish]);

  useEffect(() => {
    const handleSettingsUpdated = (e: any) => {
      try {
        const newCode = e?.detail?.settings?.currencyCode || getSavedCurrency();
        setCurrencyCode(newCode);
        if (newCode && newCode !== 'PKR') {
          const currentMode = localStorage.getItem('pharmigo_display_mode');
          if (currentMode !== 'urdu') {
            setDisplayModeState('international');
            localStorage.setItem('pharmigo_display_mode', 'international');
          }
        }
      } catch {}
    };
    window.addEventListener('pharmigo_settings_updated', handleSettingsUpdated);
    return () => {
      window.removeEventListener('pharmigo_settings_updated', handleSettingsUpdated);
    };
  }, []);

  const setLanguage = (lang: Language) => {
    try {
      localStorage.setItem('pharmigo_language', lang);
      if (lang === 'en') {
        localStorage.setItem('pharmigo_display_mode', 'international');
        setDisplayModeState('international');
      } else if (lang === 'ur') {
        localStorage.setItem('pharmigo_display_mode', 'urdu');
        setDisplayModeState('urdu');
      }
    } catch {}
    setLanguageState(lang);
  };

  const setDisplayMode = (mode: DisplayMode) => {
    try {
      localStorage.setItem('pharmigo_display_mode', mode);
    } catch {}
    setDisplayModeState(mode);
    if (mode === 'urdu' && language !== 'ur') {
      setLanguage('ur');
    } else if (mode === 'international' && language !== 'en') {
      setLanguage('en');
    }
  };

  const t = (key: keyof typeof en): string => {
    const dict = translations[language] || translations.en;
    // @ts-ignore
    const raw = dict[key] || translations.en[key] || key;
    if (language === 'en' && isPureEnglish && typeof raw === 'string') {
      return cleanPureEnglish(raw);
    }
    return raw;
  };

  const tLabel = (enText: string, urText?: string, bilingualText?: string): string => {
    if (language === 'ur' || language === 'ps' || language === 'ar') {
      return urText || enText;
    }
    if (isPureEnglish) {
      return cleanPureEnglish(enText);
    }
    return bilingualText || (urText ? `${enText} (${urText})` : enText);
  };

  return (
    <LanguageContext.Provider value={{ 
      language, 
      setLanguage, 
      displayMode, 
      setDisplayMode, 
      isPureEnglish, 
      currencyCode, 
      t, 
      tLabel, 
      cleanPureEnglish, 
      isRTL 
    }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = (): LanguageContextType => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
