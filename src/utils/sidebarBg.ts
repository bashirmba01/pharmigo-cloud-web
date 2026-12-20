// Sidebar-background settings — what sits BEHIND the glass sidebar
// (desktop rail + mobile drawer). The owner picks one of five modes:
//
//   default  the Awais mortar & herbs artwork (public/sidebar-art.webp)
//   custom   an uploaded image (downscaled ≤1024px, stored as data URL)
//   logo     the store logo, large and subtle at the sidebar bottom
//   brand    the brand/business name as a large watermark text
//   none     plain glass — gradient overlay only, no artwork
//
// A visibility slider (0–100%) scales the art layer opacity. The dark
// gradient overlay (::after in index.css) is mode-independent and
// always stays, so nav text remains AA-readable at any visibility.
// Missing custom image / missing logo fall back to the default art so
// the sidebar never ends up with a broken/blank background.

import { StoreSettings } from '../types/pharmacy.ts';

export type SidebarBgMode = 'default' | 'custom' | 'logo' | 'brand' | 'none';

export const SIDEBAR_BG_MODES: SidebarBgMode[] = ['default', 'custom', 'logo', 'brand', 'none'];
export const SIDEBAR_BG_MODE_DEFAULT: SidebarBgMode = 'default';

export const SIDEBAR_BG_VISIBILITY_MIN = 0;
export const SIDEBAR_BG_VISIBILITY_MAX = 100;
export const SIDEBAR_BG_VISIBILITY_DEFAULT = 100;

export const SIDEBAR_DEFAULT_ART = '/sidebar-art.webp';

export type SidebarBgSettings = Pick<
  StoreSettings,
  'businessName' | 'brandName' | 'logoDataUrl' | 'sidebarBgMode' | 'sidebarBgImageDataUrl' | 'sidebarBgVisibility'
>;

export interface ResolvedSidebarBg {
  /** Mode the owner selected (normalized). */
  mode: SidebarBgMode;
  /** Mode actually rendered after fallbacks (custom/logo missing → default). */
  effectiveMode: SidebarBgMode;
  /** Image for the art layer ('' when none / brand mode). */
  imageSrc: string;
  showImage: boolean;
  /** Brand watermark text (brand mode only). */
  brandText: string;
  /** Visibility 0–100 (%). */
  visibility: number;
  /** Art-layer opacity 0–1 derived from visibility. */
  opacity: number;
  /** Watermark text opacity 0–1 (kept subtle even at 100% visibility). */
  watermarkOpacity: number;
  /** Logo mode selected but no store logo uploaded → fell back to default art. */
  logoMissing: boolean;
  /** Custom mode selected but no image uploaded → fell back to default art. */
  customMissing: boolean;
}

/** Clamp a visibility percentage into the supported 0–100 range. */
export function clampSidebarBgVisibility(visibility: unknown): number {
  const n = typeof visibility === 'number' ? visibility : Number(visibility);
  if (!Number.isFinite(n)) return SIDEBAR_BG_VISIBILITY_DEFAULT;
  return Math.min(SIDEBAR_BG_VISIBILITY_MAX, Math.max(SIDEBAR_BG_VISIBILITY_MIN, Math.round(n)));
}

/** Normalize a stored mode value; unknown/absent → the default art. */
export function normalizeSidebarBgMode(mode: unknown): SidebarBgMode {
  return (SIDEBAR_BG_MODES as string[]).includes(mode as string)
    ? (mode as SidebarBgMode)
    : SIDEBAR_BG_MODE_DEFAULT;
}

/**
 * Resolve the effective sidebar background for the current settings.
 * Pure + total: any settings shape yields a renderable background.
 */
export function resolveSidebarBg(settings: SidebarBgSettings): ResolvedSidebarBg {
  const mode = normalizeSidebarBgMode(settings.sidebarBgMode);
  const logo = (settings.logoDataUrl || '').trim();
  const custom = (settings.sidebarBgImageDataUrl || '').trim();
  const brandText = (settings.brandName || '').trim() || (settings.businessName || '').trim() || 'PHARMIGO';
  const visibility = clampSidebarBgVisibility(settings.sidebarBgVisibility);
  const opacity = visibility / 100;

  let effectiveMode: SidebarBgMode = mode;
  let imageSrc = '';
  let logoMissing = false;
  let customMissing = false;

  if (mode === 'default') {
    imageSrc = SIDEBAR_DEFAULT_ART;
  } else if (mode === 'custom') {
    if (custom) {
      imageSrc = custom;
    } else {
      imageSrc = SIDEBAR_DEFAULT_ART;
      effectiveMode = 'default';
      customMissing = true;
    }
  } else if (mode === 'logo') {
    if (logo) {
      imageSrc = logo;
    } else {
      imageSrc = SIDEBAR_DEFAULT_ART;
      effectiveMode = 'default';
      logoMissing = true;
    }
  }
  // brand → watermark text only; none → plain glass. Both imageSrc ''.

  return {
    mode,
    effectiveMode,
    imageSrc,
    showImage: imageSrc.length > 0,
    brandText: mode === 'brand' ? brandText : '',
    visibility,
    opacity,
    watermarkOpacity: Math.round(0.16 * opacity * 1000) / 1000,
    logoMissing,
    customMissing,
  };
}

/**
 * CSS custom properties driving the .glass-sidebar art layer
 * (::before in index.css). The dark gradient overlay is separate and
 * unaffected, so contrast holds at every visibility.
 */
export function sidebarBgCssVars(resolved: ResolvedSidebarBg): Record<string, string> {
  const isLogo = resolved.effectiveMode === 'logo' && resolved.showImage;
  return {
    '--sidebar-art-image': resolved.showImage ? `url("${resolved.imageSrc}")` : 'none',
    '--sidebar-art-opacity': String(resolved.opacity),
    // Logo: large but contained at the bottom corner; art/custom: cover.
    '--sidebar-art-size': isLogo ? 'min(82%, 230px) auto' : 'cover',
    '--sidebar-art-position': isLogo ? 'right 14px bottom 14px' : 'right bottom',
    '--sidebar-art-position-rtl': isLogo ? 'left 14px bottom 14px' : 'left bottom',
  };
}
