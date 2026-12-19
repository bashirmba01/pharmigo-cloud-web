// Logo settings helpers — upload validation, client-side downscale and
// scale math for the store logo (Settings → Branding).
//
// The logo is stored as a data URL inside StoreSettings, so it persists
// with settings and rides the normal settings cloud sync. Large images
// are downscaled in the browser before storage so a multi-MB PNG from a
// phone camera never bloats the settings record or sync payload.

export const LOGO_MAX_DIMENSION = 1024;
export const LOGO_MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB source cap
export const LOGO_ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const LOGO_SCALE_MIN = 50;
export const LOGO_SCALE_MAX = 200;
export const LOGO_SCALE_DEFAULT = 100;

export interface LogoFileLike {
  type?: string;
  size?: number;
  name?: string;
}

export interface LogoValidation {
  ok: boolean;
  error?: string;
}

/** Validate an upload candidate. Rejects non-images and oversize files. */
export function validateLogoFile(file: LogoFileLike | null | undefined): LogoValidation {
  if (!file) return { ok: false, error: 'No file selected.' };
  const type = (file.type || '').toLowerCase();
  if (!(LOGO_ACCEPTED_TYPES as readonly string[]).includes(type)) {
    return { ok: false, error: 'Sirf PNG, JPG ya WebP image upload karen. (Only PNG, JPG or WebP images are allowed.)' };
  }
  if (typeof file.size === 'number' && file.size > LOGO_MAX_FILE_BYTES) {
    return { ok: false, error: 'Image bohat bari hai (max 15 MB). (Image is too large — max 15 MB.)' };
  }
  if (typeof file.size === 'number' && file.size <= 0) {
    return { ok: false, error: 'File khali hai. (File is empty.)' };
  }
  return { ok: true };
}

/** Aspect-preserving fit inside maxDim × maxDim. Never upscales. */
export function computeScaledSize(
  width: number,
  height: number,
  maxDim: number = LOGO_MAX_DIMENSION,
): { width: number; height: number } {
  const w = Math.max(1, Math.round(width) || 1);
  const h = Math.max(1, Math.round(height) || 1);
  if (w <= maxDim && h <= maxDim) return { width: w, height: h };
  const ratio = Math.min(maxDim / w, maxDim / h);
  return {
    width: Math.max(1, Math.round(w * ratio)),
    height: Math.max(1, Math.round(h * ratio)),
  };
}

/** Clamp a user scale percentage into the supported 50–200 range. */
export function clampLogoScale(scale: unknown): number {
  const n = typeof scale === 'number' ? scale : Number(scale);
  if (!Number.isFinite(n)) return LOGO_SCALE_DEFAULT;
  return Math.min(LOGO_SCALE_MAX, Math.max(LOGO_SCALE_MIN, Math.round(n)));
}

/** Rendered logo height (px) for a surface's base height at the user scale. */
export function logoHeightPx(baseHeight: number, scale: unknown): number {
  return Math.max(1, Math.round(baseHeight * (clampLogoScale(scale) / 100)));
}

/**
 * Downscale an image File to a data URL (max 1024px on the long side).
 * PNG/WebP sources stay PNG so transparency survives; JPEG stays JPEG.
 * Browser-only (uses Image + canvas).
 */
export function downscaleImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const validation = validateLogoFile(file);
    if (!validation.ok) {
      reject(new Error(validation.error || 'Invalid logo file.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('File parhi nahi ja saki. (Could not read the file.)'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Image load nahi hui — file corrupt ho sakti hai. (Image failed to load.)'));
      img.onload = () => {
        try {
          const { width, height } = computeScaledSize(img.naturalWidth || img.width, img.naturalHeight || img.height);
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas available nahi. (Canvas unavailable.)'));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const keepAlpha = file.type === 'image/png' || file.type === 'image/webp';
          resolve(keepAlpha ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9));
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Image process nahi hui.'));
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
