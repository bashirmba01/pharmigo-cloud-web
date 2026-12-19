import React from 'react';
import { StoreSettings } from '../../types/pharmacy.ts';
import { logoHeightPx } from '../../utils/logoImage.ts';

interface BrandLogoProps {
  settings: Pick<StoreSettings, 'logoDataUrl' | 'logoScale' | 'logoPosition' | 'businessName'>;
  /** Base height (px) this surface renders the logo at 100% scale. */
  baseHeight?: number;
  /** Rendered when no logo is set (existing text/cross branding). */
  fallback?: React.ReactNode;
  className?: string;
  /** Wrap in a block aligned per logoPosition (print headers). */
  block?: boolean;
}

/**
 * Store logo with the owner's scale setting applied. Every surface
 * (header, sidebar, login, receipts, invoices) renders through this so
 * the 50–200% scale behaves identically everywhere. With no logo set
 * it renders the fallback, keeping the current text branding intact.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  settings,
  baseHeight = 40,
  fallback = null,
  className = '',
  block = false,
}) => {
  const logo = settings.logoDataUrl;
  if (!logo) return <>{fallback}</>;

  const img = (
    <img
      src={logo}
      alt={settings.businessName ? `${settings.businessName} logo` : 'Store logo'}
      className={`brand-logo-img ${className}`}
      style={{
        height: `${logoHeightPx(baseHeight, settings.logoScale)}px`,
        width: 'auto',
        maxWidth: '100%',
        objectFit: 'contain',
      }}
      draggable={false}
    />
  );

  if (!block) return img;
  return (
    <div style={{ textAlign: settings.logoPosition === 'left' ? 'left' : 'center' }}>
      {img}
    </div>
  );
};
