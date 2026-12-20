import React from 'react';
import { StoreSettings } from '../../types/pharmacy.ts';
import { logoHeightPx } from '../../utils/logoImage.ts';
import { brandNameFontPx, resolveSlipHeader } from '../../utils/slipHeader.ts';

interface SlipHeaderProps {
  settings: StoreSettings;
  /** Brand-name font size (px) at 100% scale for this surface. */
  baseNamePx?: number;
  /** Header image height (px) at 100% scale for this surface. */
  baseImageHeight?: number;
  /** Extra classes for the brand-name line (tracking/case per surface). */
  nameClassName?: string;
  /** Urdu business name shown under the brand name when the name prints. */
  urduName?: string;
  urduNameClassName?: string;
}

/**
 * Top-of-slip branding (Settings → 80mm Thermal Slip → Slip Header):
 * store logo, brand-name text, logo + name, or a custom header image,
 * with owner-controlled image scale, brand-name size (100–300%),
 * bold toggle and alignment. Used by the thermal receipt, the A4
 * cash memo and both Settings live previews so every surface prints
 * the same slip top.
 */
export const SlipHeader: React.FC<SlipHeaderProps> = ({
  settings,
  baseNamePx = 16,
  baseImageHeight = 36,
  nameClassName = '',
  urduName,
  urduNameClassName = '',
}) => {
  const header = resolveSlipHeader(settings);
  if (!header.showImage && !header.showName) return null;

  return (
    <div style={{ textAlign: header.align }}>
      {header.showImage && (
        <img
          src={header.imageSrc}
          alt={header.brandName ? `${header.brandName} slip header` : 'Slip header'}
          className="brand-logo-img"
          style={{
            height: `${logoHeightPx(baseImageHeight, header.imageScale)}px`,
            width: 'auto',
            maxWidth: '100%',
            objectFit: 'contain',
            display: 'inline-block',
          }}
          draggable={false}
        />
      )}
      {header.showName && header.brandName && (
        <div
          className={nameClassName}
          style={{
            fontSize: `${brandNameFontPx(baseNamePx, header.nameScale)}px`,
            fontWeight: header.nameBold ? 900 : 700,
            lineHeight: 1.1,
            overflowWrap: 'break-word',
          }}
        >
          {header.brandName}
        </div>
      )}
      {header.showName && urduName && (
        <div className={urduNameClassName} dir="rtl">
          {urduName}
        </div>
      )}
    </div>
  );
};
