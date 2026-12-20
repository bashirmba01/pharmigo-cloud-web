// Slip-header settings — what sits at the TOP of the POS billing slip
// (80mm thermal + A4 cash memo). The owner picks one of four modes:
//
//   logo         store logo only (brand-name text hidden)
//   brand        brand-name text only (no image)
//   logo_name    store logo + brand name (default — the classic look)
//   custom_image a dedicated slip-header image (separate from the
//                store logo used in the app header/sidebar/login)
//
// Brand-name text can be scaled 100–300% and toggled bold; images
// reuse the store-logo 50–200% scale clamp. Every mode falls back to
// the brand name when its image is missing, so a printed slip never
// has a blank top.

import { StoreSettings } from '../types/pharmacy.ts';
import { clampLogoScale } from './logoImage.ts';

export type SlipHeaderMode = 'logo' | 'brand' | 'logo_name' | 'custom_image';

export const SLIP_HEADER_MODES: SlipHeaderMode[] = ['logo', 'brand', 'logo_name', 'custom_image'];
export const SLIP_HEADER_MODE_DEFAULT: SlipHeaderMode = 'logo_name';

export const BRAND_NAME_SCALE_MIN = 100;
export const BRAND_NAME_SCALE_MAX = 300;
export const BRAND_NAME_SCALE_DEFAULT = 100;

export type SlipHeaderSettings = Pick<
  StoreSettings,
  | 'businessName' | 'logoDataUrl' | 'logoScale' | 'logoPosition'
  | 'slipHeaderMode' | 'slipHeaderImageDataUrl' | 'slipHeaderImageScale'
  | 'slipBrandName' | 'slipBrandNameScale' | 'slipBrandNameBold' | 'slipHeaderAlign'
>;

export interface ResolvedSlipHeader {
  mode: SlipHeaderMode;
  /** Image to print at the top ('' when none / brand-only mode). */
  imageSrc: string;
  showImage: boolean;
  /** Image scale 50–200 (%): custom-image scale in custom mode, else store-logo scale. */
  imageScale: number;
  showName: boolean;
  brandName: string;
  /** Brand-name scale 100–300 (%). */
  nameScale: number;
  nameBold: boolean;
  align: 'left' | 'center';
}

/** Clamp a brand-name scale percentage into the supported 100–300 range. */
export function clampBrandNameScale(scale: unknown): number {
  const n = typeof scale === 'number' ? scale : Number(scale);
  if (!Number.isFinite(n)) return BRAND_NAME_SCALE_DEFAULT;
  return Math.min(BRAND_NAME_SCALE_MAX, Math.max(BRAND_NAME_SCALE_MIN, Math.round(n)));
}

/** Rendered brand-name font size (px) for a surface's base size at the user scale. */
export function brandNameFontPx(basePx: number, scale: unknown): number {
  return Math.max(1, Math.round(basePx * (clampBrandNameScale(scale) / 100)));
}

/** Normalize a stored mode value; unknown/absent → the classic logo+name default. */
export function normalizeSlipHeaderMode(mode: unknown): SlipHeaderMode {
  return (SLIP_HEADER_MODES as string[]).includes(mode as string)
    ? (mode as SlipHeaderMode)
    : SLIP_HEADER_MODE_DEFAULT;
}

/**
 * Resolve the effective slip-top rendering for the current settings.
 * Pure + total: any settings shape yields a printable header.
 */
export function resolveSlipHeader(settings: SlipHeaderSettings): ResolvedSlipHeader {
  const mode = normalizeSlipHeaderMode(settings.slipHeaderMode);
  const logo = (settings.logoDataUrl || '').trim();
  const custom = (settings.slipHeaderImageDataUrl || '').trim();
  const brandName = (settings.slipBrandName || '').trim() || (settings.businessName || '').trim();

  let imageSrc = '';
  let showName = true;
  if (mode === 'logo') {
    imageSrc = logo;
    showName = !logo; // no logo uploaded → name keeps the top non-blank
  } else if (mode === 'brand') {
    imageSrc = '';
    showName = true;
  } else if (mode === 'custom_image') {
    imageSrc = custom || logo; // custom image, else store logo
    showName = !imageSrc;
  } else {
    // logo_name
    imageSrc = logo;
    showName = true;
  }

  return {
    mode,
    imageSrc,
    showImage: imageSrc.length > 0,
    imageScale: clampLogoScale(mode === 'custom_image' ? settings.slipHeaderImageScale : settings.logoScale),
    showName,
    brandName,
    nameScale: clampBrandNameScale(settings.slipBrandNameScale),
    nameBold: settings.slipBrandNameBold !== false,
    align: settings.slipHeaderAlign === 'left' || settings.slipHeaderAlign === 'center'
      ? settings.slipHeaderAlign
      : (settings.logoPosition === 'left' ? 'left' : 'center'),
  };
}
