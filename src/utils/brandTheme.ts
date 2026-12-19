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
    gradientClass: 'from-emerald-400 via-teal-300 to-amber-300',
    crossBgClass: 'from-emerald-600 to-amber-500',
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
    gradientClass: 'from-blue-500 via-indigo-400 to-cyan-400',
    crossBgClass: 'from-blue-600 to-cyan-500',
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
    gradientClass: 'from-purple-500 via-fuchsia-400 to-pink-400',
    crossBgClass: 'from-purple-600 to-pink-500',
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
    gradientClass: 'from-rose-500 via-red-400 to-orange-400',
    crossBgClass: 'from-rose-600 to-red-500',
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
    gradientClass: 'from-amber-500 via-orange-400 to-yellow-400',
    crossBgClass: 'from-amber-600 to-orange-500',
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
    gradientClass: 'from-cyan-500 via-teal-400 to-blue-400',
    crossBgClass: 'from-cyan-600 to-teal-500',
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

export function getBrandStyles(settings?: Partial<StoreSettings> | null): ResolvedBrandStyles {
  const brandName = (settings?.brandName || settings?.businessName || 'PHARMIGO').trim();
  const subtitle = (settings?.businessSubtitle || 'by HS Enterprises').trim();
  const tagline = (settings?.tagline || 'Smart Pharmacy Management Simplified.').trim();

  const themeId = (settings?.brandTheme || 'emerald') as BrandThemeId;

  if (themeId === 'custom') {
    const primary = settings?.brandCustomColor || '#10b981';
    const secondary = settings?.brandCustomColorEnd || '#14b8a6';
    const textAccent = settings?.brandTextColor || primary;

    return {
      isCustom: true,
      brandName,
      subtitle,
      tagline,
      titleGradientClass: '',
      titleInlineStyle: {
        backgroundImage: `linear-gradient(135deg, ${primary}, ${secondary})`,
        WebkitBackgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        backgroundClip: 'text',
      },
      crossBgClass: '',
      crossInlineStyle: {
        backgroundImage: `linear-gradient(135deg, ${primary}, ${secondary})`,
      },
      crossShadowClass: '',
      accentTextClass: 'text-emerald-600 dark:text-emerald-300',
      accentTextInlineStyle: {},
      badgeClass: 'border bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      badgeInlineStyle: {
        borderColor: `${primary}45`,
      },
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
    accentTextClass: '',
    accentTextInlineStyle: {
      color: preset.textAccentHex,
    },
    badgeClass: preset.badgeClass,
    badgeInlineStyle: {},
    primaryColor: preset.primaryHex,
    secondaryColor: preset.secondaryHex,
  };
}
