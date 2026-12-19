import React from 'react';
import { StoreSettings } from '../types/pharmacy.ts';

export type BrandThemeId = 'emerald' | 'blue' | 'purple' | 'rose' | 'amber' | 'cyan' | 'custom';

export interface BrandColorPreset {
  id: BrandThemeId;
  name: string;
  nameUr: string;
  primaryHex: string;
  secondaryHex: string;
  textAccentHex: string;
  textAccentLightHex: string;
  gradientClass: string;
  crossBgClass: string;
  shadowClass: string;
  badgeClass: string;
  borderClass: string;
}

export const BRAND_COLOR_PRESETS: Record<Exclude<BrandThemeId, 'custom'>, BrandColorPreset> = {
  emerald: {
    id: 'emerald',
    name: 'Awais Emerald & Gold (Signature)',
    nameUr: 'زمردی اور سنہری (ڈیفالٹ)',
    primaryHex: '#059669',
    secondaryHex: '#d4af37',
    textAccentHex: '#34d399',
    textAccentLightHex: '#047857',
    gradientClass: 'from-emerald-700 via-teal-600 to-amber-600 dark:from-emerald-400 dark:via-teal-300 dark:to-amber-300',
    crossBgClass: 'from-emerald-700 to-amber-600',
    shadowClass: 'shadow-emerald-500/25',
    badgeClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
    borderClass: 'border-emerald-500/30'
  },
  blue: {
    id: 'blue',
    name: 'Royal Sapphire Blue',
    nameUr: 'شاہی نیلا',
    primaryHex: '#2563eb',
    secondaryHex: '#06b6d4',
    textAccentHex: '#60a5fa',
    textAccentLightHex: '#1d4ed8',
    gradientClass: 'from-blue-700 via-indigo-600 to-cyan-600 dark:from-blue-500 dark:via-indigo-400 dark:to-cyan-400',
    crossBgClass: 'from-blue-700 to-cyan-600',
    shadowClass: 'shadow-blue-500/25',
    badgeClass: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
    borderClass: 'border-blue-500/30'
  },
  purple: {
    id: 'purple',
    name: 'Electric Violet & Purple',
    nameUr: 'جامنی وائلٹ',
    primaryHex: '#8b5cf6',
    secondaryHex: '#d946ef',
    textAccentHex: '#c084fc',
    textAccentLightHex: '#7e22ce',
    gradientClass: 'from-purple-700 via-fuchsia-600 to-pink-600 dark:from-purple-500 dark:via-fuchsia-400 dark:to-pink-400',
    crossBgClass: 'from-purple-700 to-pink-600',
    shadowClass: 'shadow-purple-500/25',
    badgeClass: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20',
    borderClass: 'border-purple-500/30'
  },
  rose: {
    id: 'rose',
    name: 'Ruby Crimson & Rose',
    nameUr: 'یاقوتی سرخ',
    primaryHex: '#f43f5e',
    secondaryHex: '#fb7185',
    textAccentHex: '#fb7185',
    textAccentLightHex: '#be123c',
    gradientClass: 'from-rose-700 via-red-600 to-orange-600 dark:from-rose-500 dark:via-red-400 dark:to-orange-400',
    crossBgClass: 'from-rose-700 to-red-600',
    shadowClass: 'shadow-rose-500/25',
    badgeClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
    borderClass: 'border-rose-500/30'
  },
  amber: {
    id: 'amber',
    name: 'Golden Amber & Gold',
    nameUr: 'سنہری عنبر',
    primaryHex: '#f59e0b',
    secondaryHex: '#ea580c',
    textAccentHex: '#fbbf24',
    textAccentLightHex: '#b45309',
    gradientClass: 'from-amber-700 via-orange-600 to-yellow-700 dark:from-amber-500 dark:via-orange-400 dark:to-yellow-400',
    crossBgClass: 'from-amber-700 to-orange-600',
    shadowClass: 'shadow-amber-500/25',
    badgeClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
    borderClass: 'border-amber-500/30'
  },
  cyan: {
    id: 'cyan',
    name: 'Ocean Cyan & Teal',
    nameUr: 'سمندری فیروزی',
    primaryHex: '#06b6d4',
    secondaryHex: '#3b82f6',
    textAccentHex: '#22d3ee',
    textAccentLightHex: '#0e7490',
    gradientClass: 'from-cyan-700 via-teal-600 to-blue-600 dark:from-cyan-500 dark:via-teal-400 dark:to-blue-400',
    crossBgClass: 'from-cyan-700 to-teal-600',
    shadowClass: 'shadow-cyan-500/25',
    badgeClass: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/20',
    borderClass: 'border-cyan-500/30'
  }
};

export interface ResolvedBrandStyles {
  isCustom: boolean;
  brandName: string;
  subtitle: string;
  tagline: string;
  titleGradientClass: string;
  titleInlineStyle: React.CSSProperties;
  crossBgClass: string;
  crossInlineStyle: React.CSSProperties;
  crossShadowClass: string;
  accentTextClass: string;
  accentTextInlineStyle: React.CSSProperties;
  badgeClass: string;
  badgeInlineStyle: React.CSSProperties;
  primaryColor: string;
  secondaryColor: string;
}

// Round 10: theme-safe accent colours. Inline hex accents (e.g. #34d399) fail
// contrast on light surfaces, so accent text now flows through CSS vars:
// --brand-accent-light (≥4.5:1 on white) and --brand-accent-dark (on charcoal),
// switched by the .brand-accent-text rule in index.css.
const mixWithBlack = (hex: string, amount: number): string => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => Math.round(v * (1 - amount)));
  return `#${ch.map(v => v.toString(16).padStart(2, '0')).join('')}`;
};

const accentVars = (light: string, dark: string): React.CSSProperties =>
  ({ '--brand-accent-light': light, '--brand-accent-dark': dark } as React.CSSProperties);

export function getBrandStyles(settings?: Partial<StoreSettings> | null): ResolvedBrandStyles {
  const brandName = (settings?.brandName || settings?.businessName || 'PHARMIGO').trim();
  const subtitle = (settings?.businessSubtitle || 'by HS Enterprises').trim();
  const tagline = (settings?.tagline || 'Smart Pharmacy Management Simplified.').trim();

  const themeId = (settings?.brandTheme || 'emerald') as BrandThemeId;

  if (themeId === 'custom') {
    const primary = settings?.brandCustomColor || '#10b981';
    const secondary = settings?.brandCustomColorEnd || '#14b8a6';
    const textAccent = settings?.brandTextColor || primary;

    const lightAccent = mixWithBlack(textAccent, 0.38);
    return {
      isCustom: true,
      brandName,
      subtitle,
      tagline,
      titleGradientClass: 'brand-title-custom',
      titleInlineStyle: {
        '--brand-g1-light': mixWithBlack(primary, 0.32),
        '--brand-g2-light': mixWithBlack(secondary, 0.32),
        '--brand-g1-dark': primary,
        '--brand-g2-dark': secondary,
      } as React.CSSProperties,
      crossBgClass: '',
      crossInlineStyle: {
        backgroundImage: `linear-gradient(135deg, ${mixWithBlack(primary, 0.18)}, ${mixWithBlack(secondary, 0.18)})`,
      },
      crossShadowClass: '',
      accentTextClass: 'brand-accent-text',
      accentTextInlineStyle: accentVars(lightAccent, textAccent),
      badgeClass: 'brand-badge',
      badgeInlineStyle: accentVars(lightAccent, textAccent),
      primaryColor: primary,
      secondaryColor: secondary,
    };
  }

  const preset = BRAND_COLOR_PRESETS[themeId] || BRAND_COLOR_PRESETS.emerald;

  return {
    isCustom: false,
    brandName,
    subtitle,
    tagline,
    titleGradientClass: `bg-gradient-to-r ${preset.gradientClass} bg-clip-text text-transparent`,
    titleInlineStyle: {},
    crossBgClass: `bg-gradient-to-tr ${preset.crossBgClass}`,
    crossInlineStyle: {},
    crossShadowClass: preset.shadowClass,
    accentTextClass: 'brand-accent-text',
    accentTextInlineStyle: accentVars(preset.textAccentLightHex, preset.textAccentHex),
    badgeClass: preset.badgeClass,
    badgeInlineStyle: accentVars(preset.textAccentLightHex, preset.textAccentHex),
    primaryColor: preset.primaryHex,
    secondaryColor: preset.secondaryHex,
  };
}
