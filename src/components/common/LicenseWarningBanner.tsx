import React, { useState } from 'react';
import { AlertTriangle, Clock, ShieldAlert, MessageSquare, X, KeyRound } from 'lucide-react';
import { SubscriptionHealth } from '../../services/subscriptionService.ts';

interface LicenseWarningBannerProps {
  health: SubscriptionHealth;
  onOpenLicenseSettings?: () => void;
}

export const LicenseWarningBanner: React.FC<LicenseWarningBannerProps> = ({
  health,
  onOpenLicenseSettings
}) => {
  const [isDismissed, setIsDismissed] = useState(false);

  // If dismissed or fully active and not expiring soon or tampered, don't show
  if (isDismissed) return null;
  if (health.status === 'active' && !health.clockTampered) return null;
  if (health.isLocked) return null; // In locked state, SubscriptionExpiredScreen takes over

  const isGrace = health.status === 'grace_period';
  const isClockTampered = health.clockTampered;

  const whatsappUrl = `https://wa.me/${health.whatsappContact}?text=${encodeURIComponent(
    `Assalam-o-Alaikum, I want to renew my Pharmigo subscription for "${health.tenantName}". Expiry: ${health.expiryDate}.`
  )}`;

  return (
    <aside aria-label="Subscription Status Banner" className={`w-full py-2 px-4 transition-all duration-200 border-b flex items-center justify-between gap-3 text-xs z-30 ${
      isClockTampered || isGrace
        ? 'bg-rose-950/90 text-rose-200 border-rose-800/80'
        : 'bg-amber-950/90 text-amber-200 border-amber-800/80'
    }`}>
      <div className="flex items-center gap-2.5 flex-1 min-w-0">
        <div className={`p-1.5 rounded-lg flex-shrink-0 ${
          isClockTampered || isGrace ? 'bg-rose-900/60 text-rose-300' : 'bg-amber-900/60 text-amber-300'
        }`}>
          {isClockTampered ? (
            <ShieldAlert className="w-4 h-4 text-rose-400" />
          ) : isGrace ? (
            <AlertTriangle className="w-4 h-4 text-rose-400 animate-pulse" />
          ) : (
            <Clock className="w-4 h-4 text-amber-400" />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 truncate">
          <span className="font-extrabold uppercase tracking-wide text-[11px] px-2 py-0.5 rounded bg-black/30 border border-white/10">
            {isClockTampered ? 'Clock Tamper Alert' : isGrace ? 'Grace Period (رعایتی مدت)' : 'Expiring Soon (تجدید ضروری)'}
          </span>
          <span className="font-medium">
            {isClockTampered
              ? 'کمپیوٹر کی تاریخ تبدیل کرنے کا شبہ ہے۔ درست وقت سیٹ کریں۔ (System clock rollback detected. Please fix system date).'
              : isGrace
              ? `سبسکرپشن ختم ہو چکی ہے! رعایتی مدت ${health.graceDaysRemaining} دن باقی ہے۔ (Grace period ends in ${health.graceDaysRemaining} day(s)).`
              : `سبسکرپشن ${health.daysRemaining} دنوں میں ختم ہو رہی ہے (${health.expiryDate})۔ (Subscription expires in ${health.daysRemaining} days).`}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`px-3 py-1 rounded-lg font-bold text-[11px] flex items-center gap-1.5 shadow transition-all cursor-pointer ${
            isClockTampered || isGrace
              ? 'bg-rose-600 hover:bg-rose-500 text-white'
              : 'bg-amber-600 hover:bg-amber-500 text-white'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5 fill-current" />
          <span>Renew via WhatsApp</span>
        </a>

        {onOpenLicenseSettings && (
          <button
            onClick={onOpenLicenseSettings}
            className="px-2.5 py-1 rounded-lg font-semibold text-[11px] bg-white/10 hover:bg-white/20 text-white flex items-center gap-1 cursor-pointer transition-colors"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Enter Key</span>
          </button>
        )}

        <button
          onClick={() => setIsDismissed(true)}
          className="p-1 rounded-lg hover:bg-white/10 text-white/70 hover:text-white transition-colors cursor-pointer"
          title="Dismiss banner for now"
          aria-label="Dismiss banner"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};
