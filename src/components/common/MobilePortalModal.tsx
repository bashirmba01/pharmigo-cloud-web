import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { 
  Smartphone, Monitor, Copy, Check, ExternalLink, X, Wifi, 
  ShieldCheck, ArrowRight, RefreshCw, QrCode
} from 'lucide-react';
import { subscriptionService } from '../../services/subscriptionService.ts';
import { useLanguage } from '../../i18n/LanguageContext.tsx';

interface ServerInfo {
  ok: boolean;
  port: number;
  primaryIp: string;
  ips: { name: string; address: string }[];
  localUrl: string;
  networkUrl: string;
  hwid?: string;
  cleanHwid?: string;
}

interface MobilePortalModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MobilePortalModal: React.FC<MobilePortalModalProps> = ({ isOpen, onClose }) => {
  const { language } = useLanguage();
  const isEn = language === 'en';
  function tr(enText: string, urText: string): string;
  function tr(enText: React.ReactNode, urText: React.ReactNode): React.ReactNode;
  function tr(enText: React.ReactNode, urText: React.ReactNode) {
    return isEn ? enText : urText;
  }
  const fontCls = isEn ? '' : 'font-urdu';
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [selectedIp, setSelectedIp] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const fetchInfo = async () => {
    setLoading(true);
    try {
      // 1. If running on public domain (e.g. pharmigo.mbasofthub.com)
      const isOnlineCloud = typeof window !== 'undefined' && 
        (window.location.protocol === 'https:' || window.location.hostname.includes('mbasofthub.com'));

      if (isOnlineCloud) {
        const publicUrl = window.location.origin;
        setSelectedIp(window.location.hostname);
        setServerInfo({
          ok: true,
          port: 443,
          primaryIp: window.location.hostname,
          ips: [{ name: 'Cloud Web Portal (Official HTTPS)', address: window.location.hostname }],
          localUrl: publicUrl,
          networkUrl: publicUrl
        });
        const qr = await QRCode.toDataURL(publicUrl, {
          width: 260,
          margin: 1.5,
          color: { dark: '#020617', light: '#ffffff' }
        });
        setQrDataUrl(qr);
        setLoading(false);
        return;
      }

      // 2. Local Desktop / LAN mode
      const res = await fetch('/api/server-info').catch(() => null);
      if (res && res.ok) {
        const data: ServerInfo = await res.json();
        setServerInfo(data);
        const lanIp = data.ips?.find(i => i.address.startsWith('192.168.'))?.address 
          || data.ips?.find(i => i.address.startsWith('10.'))?.address 
          || data.primaryIp 
          || (typeof window !== 'undefined' ? window.location.hostname : 'localhost');
        const ip = lanIp;
        setSelectedIp(ip);
        const activeUrl = `http://${ip}:${data.port || 5174}`;
        const qr = await QRCode.toDataURL(activeUrl, {
          width: 260,
          margin: 1.5,
          color: { dark: '#020617', light: '#ffffff' }
        });
        setQrDataUrl(qr);
      } else {
        const port = window.location.port || '5174';
        const hostname = window.location.hostname || 'localhost';
        const fallbackUrl = `http://${hostname}:${port}`;
        setSelectedIp(hostname);
        setServerInfo({
          ok: true,
          port: parseInt(port, 10),
          primaryIp: hostname,
          ips: [{ name: 'Current Host', address: hostname }],
          localUrl: `http://localhost:${port}`,
          networkUrl: fallbackUrl
        });
        const qr = await QRCode.toDataURL(fallbackUrl, {
          width: 260,
          margin: 1.5,
          color: { dark: '#020617', light: '#ffffff' }
        });
        setQrDataUrl(qr);
      }
    } catch (e) {
      console.warn('QR Code load fallback:', e);
      const fallback = typeof window !== 'undefined' ? window.location.origin : 'https://pharmigo.mbasofthub.com';
      QRCode.toDataURL(fallback, { width: 260, margin: 1.5 }).then(setQrDataUrl).catch(() => {});
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchInfo();
    }
  }, [isOpen]);

  const isOnlineCloud = typeof window !== 'undefined' && 
    (window.location.protocol === 'https:' || window.location.hostname.includes('mbasofthub.com'));

  const activePortalUrl = isOnlineCloud 
    ? (typeof window !== 'undefined' ? window.location.origin : 'https://pharmigo.mbasofthub.com')
    : (serverInfo 
        ? `http://${selectedIp || serverInfo.primaryIp}:${serverInfo.port}` 
        : (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5174'));

  const handleCopy = () => {
    navigator.clipboard.writeText(activePortalUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleIpChange = async (newIp: string) => {
    setSelectedIp(newIp);
    const newUrl = `http://${newIp}:${serverInfo?.port || 5174}`;
    try {
      const qr = await QRCode.toDataURL(newUrl, {
        width: 260,
        margin: 1.5,
        color: { dark: '#020617', light: '#ffffff' }
      });
      setQrDataUrl(qr);
    } catch {}
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200 select-none">
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xl text-slate-900 dark:text-white relative max-h-[90dvh] flex flex-col overflow-hidden">
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 pb-3">
        {/* Close Button */}
        <button
          onClick={onClose}
          aria-label="Close modal"
          className="absolute top-4 end-4 z-10 p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Modal Header */}
        <div className="flex items-start gap-3 pb-4 pe-12 border-b border-slate-200 dark:border-slate-800">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-400 text-slate-950 flex items-center justify-center shadow-lg shadow-emerald-500/20 flex-shrink-0">
            <Smartphone className="w-6 h-6 stroke-[2.2]" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className={`text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight ${fontCls}`}>
                {tr('Mobile & Remote Web Portal', 'موبائل اور ریموٹ ویب پورٹل')}
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold border border-emerald-500/30 whitespace-nowrap">
                {tr('LAN Auto-Sync', 'آٹو سنک')}
              </span>
            </div>
            <p className={`text-xs text-slate-600 dark:text-slate-300 mt-0.5 ${fontCls}`}>
              {tr('Open this portal on mobile phone or any networked PC', 'موبائل فون یا دوسرے کمپیوٹر پر سافٹ ویئر چلانے کا ایڈریس')}
            </p>
          </div>
        </div>

        {/* License Synced Alert */}
        <div className="my-3.5 p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-500/30 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-300">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
          <span className={fontCls}>
            {tr(
              <><strong>Auto-Activated:</strong> Mobile and remote browsers share your synced portal session immediately.</>,
              <><strong>آٹو ایکٹیویشن:</strong> آپ کا سافٹ ویئر فعال ہے۔ موبائل اور ریموٹ پورٹل پر بغیر کسی دوبارہ ایکٹیویشن کے فوری کام کرے گا۔</>
            )}
          </span>
        </div>

        {/* QR Code & Direct Link */}
        <div className="bg-slate-50 dark:bg-slate-950/80 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center gap-4">
          {/* QR Code Display */}
          <div className="p-2.5 bg-white rounded-2xl shadow-md flex-shrink-0 flex items-center justify-center">
            {qrDataUrl ? (
              <img 
                src={qrDataUrl} 
                alt="Mobile Portal QR Code" 
                className="w-36 h-36 rounded-lg object-contain" 
              />
            ) : (
              <div className="w-36 h-36 flex items-center justify-center text-slate-400">
                <RefreshCw className="w-6 h-6 animate-spin text-emerald-500" />
              </div>
            )}
          </div>

          {/* Connection Details */}
          <div className="flex-1 min-w-0 space-y-2.5 text-start w-full">
            <div>
              <label className={`block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1 ${fontCls}`}>
                {tr('Direct Portal Address:', 'پورٹل کا براہ راست لنک:')}
              </label>
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-950/90 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-xs sm:text-sm text-emerald-600 dark:text-emerald-400 break-all select-all" dir="ltr">
                  {activePortalUrl}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1 transition-colors cursor-pointer flex-shrink-0 shadow-sm"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-white" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied!' : 'Copy'}</span>
                </button>
              </div>
            </div>

            {/* IP Selector if multiple network adapters exist */}
            {serverInfo && serverInfo.ips && serverInfo.ips.length > 1 && (
              <div>
                <label className={`block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 ${fontCls}`}>
                  {tr('Network Adapter (Wi-Fi or Ethernet):', 'نیٹ ورک ایڈاپٹر (وائی فائی یا ایتھرنیٹ):')}
                </label>
                <select
                  value={selectedIp}
                  onChange={e => handleIpChange(e.target.value)}
                  className="w-full py-1.5 px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer"
                >
                  {serverInfo.ips.map(ip => (
                    <option key={ip.address} value={ip.address}>
                      {ip.name}: {ip.address}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={`text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed ${fontCls}`}>
              <span>{tr('Scan the QR code with your phone camera or open the link in Chrome.', 'موبائل کا کیمرہ کیو آر کوڈ کے سامنے کریں یا لنک موبائل کے کروم براؤزر میں کھولیں۔')}</span>
            </div>
          </div>
        </div>

        {/* Quick Instructions Step Card */}
        <div className={`mt-3.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 space-y-1.5 text-xs text-slate-600 dark:text-slate-300 text-start ${fontCls}`}>
          <div className="font-bold text-slate-800 dark:text-slate-200 text-xs">{tr('How to connect:', 'استعمال کرنے کا آسان طریقہ:')}</div>
          <div className="flex items-start gap-2 text-[11px]">
            <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5">1</span>
            <span>{tr('Ensure your mobile device is online or on the same shop Wi-Fi network.', 'اپنے موبائل کو انٹرنیٹ یا اسی دکان والے وائی فائی (Wi-Fi) سے منسلک رکھیں۔')}</span>
          </div>
          <div className="flex items-start gap-2 text-[11px]">
            <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5">2</span>
            <span>{tr('Scan the QR code above or open the copied URL in your mobile browser.', 'موبائل کیمرے سے اوپر دیا گیا QR کوڈ اسکین کریں یا لنک کھولیں۔')}</span>
          </div>
          <div className="flex items-start gap-2 text-[11px]">
            <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5">3</span>
            <span>{tr('Sales, invoices, and inventory records stay synced in real time.', 'موبائل پر ریئل ٹائم سیلز، ٹوکن اور کاؤنٹر ریکارڈ فوراً سنک ہو جائیں گے۔')}</span>
          </div>
        </div>

        </div>

        {/* Action Button — sticky footer, always visible */}
        <div className="shrink-0 flex items-center justify-between px-5 sm:px-6 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs">
          <a
            href={activePortalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 font-bold flex items-center gap-1 cursor-pointer ${fontCls}`}
          >
            <span>{tr('Open in Browser', 'براؤزر میں کھولیں')}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>

          <button
            onClick={onClose}
            className={`px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-bold transition-colors cursor-pointer ${fontCls}`}
          >
            {tr('Close', 'بند کریں')}
          </button>
        </div>
      </div>
    </div>
  );
};
