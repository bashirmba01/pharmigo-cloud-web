import React, { createContext, useContext, useState, useEffect } from 'react';
import { en } from './en.ts';
import { ur } from './ur.ts';
import { ps } from './ps.ts';
import { ar } from './ar.ts';
import { ru, RU_PHRASES } from './ru.ts';
import { UI_PHRASES, translatePhrase } from './phrases.ts';

export type Language = 'en' | 'ur' | 'ps' | 'ar' | 'ru';
export type DisplayMode = 'international' | 'bilingual' | 'urdu';

/**
 * Universal Regex Engine to purge parenthesized Urdu/Arabic, slashed Urdu, and Urdu subtitles
 * while preserving 100% pure English text, Latin characters, numbers, and symbols.
 */
export function cleanPureEnglish(text: string): string {
  if (!text || typeof text !== 'string') return text;
  let str = text;

  // Pattern 1: Urdu before pure-English parentheses: e.g. 'سب ٹوٹل (Subtotal):' -> 'Subtotal:'
  str = str.replace(/([\u0600-\u06FF]+[\u0600-\u06FF\s]*)\s*\(([^)\u0600-\u06FF]*[a-zA-Z][^)\u0600-\u06FF]*)\)/g, (_match, _urduPart, enPart) => {
    return ' ' + enPart.trim();
  });

  // Pattern 2: Any parentheses containing Urdu/Arabic (including mixed examples): strip cleanly.
  // Space-safe: when the parenthetical is wedged between two word characters
  // (e.g. 'Authentication(تصدیق)Required'), leave a space so words never glue.
  str = str.replace(/\s*\([^)]*[\u0600-\u06FF][^)]*\)/g, (match, offset: number, whole: string) => {
    const before = whole[offset - 1] || '';
    const after = whole[offset + match.length] || '';
    return /[A-Za-z0-9]/.test(before) && /[A-Za-z0-9]/.test(after) ? ' ' : '';
  });

  // Pattern 3: English / Urdu: e.g. 'Tokens / ٹوکن بلز' -> 'Tokens'
  str = str.replace(/\s*\/\s*[\u0600-\u06FF][\u0600-\u06FF\s،۔؛!؟-]*/g, ' ');

  // Pattern 4: Urdu / English: e.g. 'ٹوکن بلز / Tokens' -> 'Tokens'
  str = str.replace(/[\u0600-\u06FF]+[\u0600-\u06FF\s،۔؛!؟-]*\s*\/\s*/g, '');

  // Pattern 5: Trailing Urdu after dash, colon, or bullet
  str = str.replace(/\s*[-•:]\s*[\u0600-\u06FF].*$/g, '');

  // Pattern 6: Any remaining Urdu characters mixed with English.
  // Replace Urdu runs with a space (never '') so Latin words on both sides
  // cannot glue together ('3غلطwrong' -> '3 wrong', not '3wrong').
  if (/[a-zA-Z]/.test(str) && /[\u0600-\u06FF]/.test(str)) {
    str = str.replace(/[\u0600-\u06FF]+/g, ' ');
  }

  // Cleanup redundant whitespaces and space-before-punctuation artifacts
  str = str.replace(/\s{2,}/g, ' ');
  str = str.replace(/\s+([,.:;!?%])/g, '$1');
  str = str.replace(/\(\s+/g, '(');
  return str.trim();
}

/**
 * Extract Arabic/Urdu/Pashto text from hardcoded mixed bilingual strings ("English / اردو" or "English (اردو)")
 * when UI_PHRASES has no exact entry for a non-English language.
 */
function extractRtlHalfIfMixed(text: string): string | null {
  if (!text || !/[\u0600-\u06FF]/.test(text) || !/[a-zA-Z]/.test(text)) return null;
  const slashMatch = text.match(/\/\s*([\u0600-\u06FF][\u0600-\u06FF\s،۔؛!؟0-9a-zA-Z-]*)$/);
  if (slashMatch && slashMatch[1]) return slashMatch[1].trim();
  const parenMatch = text.match(/\(([^)]*[\u0600-\u06FF][^)]*)\)\s*$/);
  if (parenMatch && parenMatch[1]) return parenMatch[1].trim();
  return null;
}

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  displayMode: DisplayMode;
  setDisplayMode: (mode: DisplayMode) => void;
  isPureEnglish: boolean;
  currencyCode: string;
  t: (key: keyof typeof en) => string;
  tLabel: (enText: string, urText?: string, bilingualText?: string, psText?: string, arText?: string) => string;
  tr4: (enText: string, urText?: string, psText?: string, arText?: string) => string;
  cleanPureEnglish: (text: string) => string;
  isRTL: boolean;
}

const translations = { en, ur, ps, ar, ru };

// Reverse UI_PHRASES lookup (Urdu/Pashto/Arabic -> English) so pure-Urdu
// hardcoded labels still render in English under EN / Roman Urdu modes
// instead of leaking Urdu script into an English UI.
let reversePhraseCache: Map<string, string> | null = null;
const reversePhrase = (text: string): string | null => {
  if (!reversePhraseCache) {
    reversePhraseCache = new Map();
    for (const [enText, set] of Object.entries(UI_PHRASES)) {
      for (const val of [set.ur, set.ps, set.ar]) {
        if (val && !reversePhraseCache.has(val.trim())) reversePhraseCache.set(val.trim(), enText);
      }
    }
  }
  return reversePhraseCache.get(text.trim()) || null;
};
const originalTextCache = new WeakMap<Node, string>();
const lastAppliedTranslationCache = new WeakMap<Node, string>();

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
      if (saved === 'ur' || saved === 'ps' || saved === 'en' || saved === 'ar' || saved === 'ru') {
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

  // Global DOM Normalizer & 4-Language Phrase Engine
  useEffect(() => {
    if (!document.body) return;

    const shouldSkipElement = (el: HTMLElement | null): boolean => {
      if (!el) return true;
      const tag = el.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'CODE' || tag === 'PRE') {
        return true;
      }
      if (el.closest?.('[data-no-i18n="true"]') || el.closest?.('.no-i18n')) {
        return true;
      }
      return false;
    };

    const transformStringForLang = (rawSource: string): string => {
      if (!rawSource || !rawSource.trim()) return rawSource;
      // Roman Urdu: Latin script, main labels come from t() keys; DOM text
      // stays as authored (English/Roman), only Urdu script is stripped.
      if (language === 'ru') {
        if (/[\u0600-\u06FF]/.test(rawSource) && /[a-zA-Z]/.test(rawSource)) {
          const cleaned = cleanPureEnglish(rawSource);
          return RU_PHRASES[cleaned] || cleaned;
        }
        if (/[\u0600-\u06FF]/.test(rawSource)) {
          return reversePhrase(rawSource) || rawSource;
        }
        // Round 15 (D12): hardcoded English labels -> Roman Urdu.
        const trimmed = rawSource.trim();
        return RU_PHRASES[trimmed] || RU_PHRASES[rawSource] || rawSource;
      }
      if (isPureEnglish) {
        if (/[\u0600-\u06FF]/.test(rawSource) && /[a-zA-Z]/.test(rawSource)) {
          return cleanPureEnglish(rawSource);
        }
        if (/[\u0600-\u06FF]/.test(rawSource)) {
          return reversePhrase(rawSource) || rawSource;
        }
        return rawSource;
      }
      if (language !== 'en') {
        const direct = translatePhrase(rawSource, language);
        if (direct !== rawSource) return direct;
        // Try matching English half of hardcoded bilingual text against UI_PHRASES
        if (/[a-zA-Z]/.test(rawSource)) {
          const cleanedEn = cleanPureEnglish(rawSource);
          const cleanedHit = translatePhrase(cleanedEn, language);
          if (cleanedHit !== cleanedEn) return cleanedHit;
          if (language === 'ur') {
            const rtlHalf = extractRtlHalfIfMixed(rawSource);
            if (rtlHalf) return rtlHalf;
          }
        }
      }
      return rawSource;
    };

    const processTextNode = (node: Text) => {
      if (shouldSkipElement(node.parentElement)) return;
      const cur = node.nodeValue;
      if (!cur) return;

      if (!originalTextCache.has(node)) {
        originalTextCache.set(node, cur);
      } else {
        const prevOrig = originalTextCache.get(node)!;
        const lastApplied = lastAppliedTranslationCache.get(node);
        // Only treat current value as a new React source if it wasn't written by our translator
        if (cur !== prevOrig && cur !== lastApplied && cur !== cleanPureEnglish(prevOrig)) {
          originalTextCache.set(node, cur);
        }
      }

      const source = originalTextCache.get(node) || cur;
      const target = transformStringForLang(source);
      if (target !== cur) {
        node.nodeValue = target;
      }
      lastAppliedTranslationCache.set(node, target);
    };

    const processElement = (el: HTMLElement) => {
      if (el.dataset?.origTitle === undefined && el.title) {
        el.dataset.origTitle = el.title;
      }
      if (el.dataset?.origTitle) {
        const nextTitle = transformStringForLang(el.dataset.origTitle);
        if (el.title !== nextTitle) el.title = nextTitle;
      }

      const inputEl = el as HTMLInputElement;
      if ('placeholder' in inputEl) {
        if (el.dataset?.origPlaceholder === undefined && inputEl.placeholder) {
          el.dataset.origPlaceholder = inputEl.placeholder;
        }
        if (el.dataset?.origPlaceholder) {
          const nextPh = transformStringForLang(el.dataset.origPlaceholder);
          if (inputEl.placeholder !== nextPh) inputEl.placeholder = nextPh;
        }
      }
    };

    const sanitizeNode = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        processTextNode(node as Text);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (shouldSkipElement(el) && el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') {
          return;
        }
        processElement(el);
        if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') {
          node.childNodes.forEach(sanitizeNode);
        }
      }
    };

    sanitizeNode(document.body);

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'characterData' && m.target && m.target.nodeType === Node.TEXT_NODE) {
          processTextNode(m.target as Text);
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
  }, [language, isPureEnglish]);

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
      if (lang === 'en' || lang === 'ru') {
        localStorage.setItem('pharmigo_display_mode', 'international');
        setDisplayModeState('international');
      } else if (lang === 'ur' || lang === 'ps' || lang === 'ar') {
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
    if (mode === 'urdu' && language === 'en') {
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

  const tr4 = (enText: string, urText?: string, psText?: string, arText?: string): string => {
    if (language === 'ru') {
      // Round 15 (D12): Roman Urdu phrase map first, English fallback.
      const cleaned = cleanPureEnglish(enText);
      return RU_PHRASES[enText] || RU_PHRASES[cleaned] || cleaned;
    }
    if (language === 'en') {
      return isPureEnglish ? cleanPureEnglish(enText) : enText;
    }
    if (language === 'ur') {
      return urText || UI_PHRASES[enText]?.ur || enText;
    }
    if (language === 'ps') {
      return psText || UI_PHRASES[enText]?.ps || urText || enText;
    }
    return arText || UI_PHRASES[enText]?.ar || urText || enText;
  };

  const tLabel = (
    enText: string,
    urText?: string,
    bilingualText?: string,
    psText?: string,
    arText?: string
  ): string => {
    if (language !== 'en') {
      return tr4(enText, urText, psText, arText);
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
      tr4,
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
