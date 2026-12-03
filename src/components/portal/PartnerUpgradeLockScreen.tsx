import React from 'react';
import { Building2, ShieldAlert, CheckCircle2, ArrowRight, Phone, MessageSquare, ExternalLink, Sparkles, Layers, Users, Truck } from 'lucide-react';
import { NavTab } from '../layout/Sidebar.tsx';
import { subscriptionService } from '../../services/subscriptionService.ts';

interface Props {
  onNavigate: (tab: NavTab) => void;
}

export const PartnerUpgradeLockScreen: React.FC<Props> = ({ onNavigate }) => {
  const health = subscriptionService.getHealth();
  const fullHwid = subscriptionService.getStandaloneLicense().machineFingerprint;

  const handleWhatsAppUpgrade = () => {
    const text = encodeURIComponent(
      `السلام علیکم MBA Software Hub!\n\n` +
      `مجھے Pharmigo کا **Enterprise Multi-Branch Partner Pack** لائسنس چاہیے:\n` +
      `💻 Machine HWID: ${fullHwid}\n` +
      `🏢 Current Plan: ${health.planName}\n\n` +
      `براہِ کرم اپ گریڈ کی تفصیلات اور لائسنس کی ارسال فرمائیں۔ شکریہ!`
    );
    window.open(`https://wa.me/923037700067?text=${text}`, '_blank');
  };

  return (
    <div className="p-4 sm:p-8 max-w-5xl mx-auto space-y-8 animate-in fade-in duration-300">
      
      {/* Top Banner Card */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0c1e3f] via-[#132c57] to-[#0a1833] border border-blue-200/20 p-6 sm:p-10 shadow-2xl text-white">
        <div className="absolute -top-24 -right-24 w-80 h-80 rounded-full bg-emerald-500/15 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-mono font-black tracking-wider uppercase">
              <span>✦</span>
              <span>Enterprise Business Model</span>
              <span>✦</span>
            </div>
            <span className="px-3 py-1 rounded-xl bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-bold font-mono">
              Current License: {health.planName}
            </span>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-3xl shadow-lg shadow-emerald-500/30">
                🏢
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                  ملٹی برانچ و پارٹنر بزنس نیٹ ورک
                </h1>
                <p className="text-sm font-semibold text-blue-200/80 font-mono mt-0.5">
                  Multi-Branch & Partner Franchise Dashboard (Enterprise Pack Required)
                </p>
              </div>
            </div>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-3xl pt-2 font-medium">
              آپ کا موجودہ لائسنس <strong className="text-white">سنگل شاپ (اکیلی دکان)</strong> کے لیے فعال ہے۔
              یہ ملٹی برانچ پورٹل ان کاروباروں کے لیے ہے جن کے پاس ایک سے زائد برانچز، خاموش سرمایہ کار (Silent Partners)، فیلڈ آرڈر بکرز یا مرکزی گودام (Central Warehouse) ہے۔
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-4 pt-4 border-t border-white/10">
            <button
              onClick={handleWhatsAppUpgrade}
              className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-sm tracking-wide uppercase shadow-xl shadow-emerald-500/25 flex items-center gap-2 cursor-pointer transition-all hover:scale-[1.02]"
            >
              <MessageSquare className="w-4 h-4" />
              <span>اپ گریڈ کے لیے واٹس ایپ رابطہ (+92 303 7700067)</span>
            </button>

            <button
              onClick={() => onNavigate('dashboard')}
              className="px-6 py-3.5 rounded-2xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-white font-bold text-sm flex items-center gap-2 cursor-pointer transition"
            >
              <span>← مین ڈیش بورڈ پر واپس جائیں</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3 Tier Comparison Cards */}
      <div>
        <h2 className="text-lg font-black text-slate-900 dark:text-white mb-4 flex items-center gap-2">
          <span>📦</span>
          <span>Pharmigo 3-Tier Business Editions / بزنس ماڈلز کی تفصیل</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          
          {/* Tier 1: Single PC */}
          <div className="rounded-3xl p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between space-y-4 shadow-sm">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-2xl">🖥️</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold">
                  Basic Pack
                </span>
              </div>
              <h3 className="font-black text-base text-slate-900 dark:text-white">
                Single PC Edition
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                ایک دکان اور ایک کمپیوٹر کے لیے مکمل آف لائن بلنگ، سٹاک اور ادویات کیٹالاگ۔
              </p>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>100% آف لائن بغیر انٹرنیٹ</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>تھرمل 80mm و A4 پرچی پرنٹنگ</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>100,000+ ادویات کیٹالاگ و نارکوٹک</span>
                </div>
              </div>
            </div>
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <span className="block text-[10px] text-slate-400 uppercase font-bold">Lifetime Price</span>
              <span className="text-xl font-black text-slate-900 dark:text-white font-mono">Rs. 25,000</span>
            </div>
          </div>

          {/* Tier 2: Single Shop Cloud + Web */}
          <div className="rounded-3xl p-6 bg-white dark:bg-slate-900 border border-emerald-500/40 flex flex-col justify-between space-y-4 shadow-md relative">
            <span className="absolute -top-3 right-6 bg-emerald-500 text-slate-950 text-[10px] font-black px-3 py-0.5 rounded-full uppercase tracking-wider">
              Popular
            </span>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-2xl">☁️</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/20">
                  Cloud Connected
                </span>
              </div>
              <h3 className="font-black text-base text-slate-900 dark:text-white">
                Single Shop + Web Portal
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                ایک دکان کے ساتھ ساتھ گھر یا موبائل سے لائیو سیلز، ڈیش بورڈ اور ریموٹ ویب پورٹل ایکسس۔
              </p>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>ڈیسک ٹاپ سافٹ ویئر + ویب پورٹل سنک</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>گھر بیٹھے لائیو سیلز اور کیش دیکھنا</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>ایک ہی ہارڈویئر کی سے دونوں جگہ لاگ ان</span>
                </div>
              </div>
            </div>
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <span className="block text-[10px] text-slate-400 uppercase font-bold">Lifetime Price</span>
              <span className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono">Rs. 35,000</span>
            </div>
          </div>

          {/* Tier 3: Partner Multi-Branch Enterprise */}
          <div className="rounded-3xl p-6 bg-gradient-to-br from-indigo-950/20 to-purple-950/20 dark:bg-slate-900 border-2 border-indigo-500/50 flex flex-col justify-between space-y-4 shadow-lg relative">
            <span className="absolute -top-3 right-6 bg-indigo-500 text-white text-[10px] font-black px-3 py-0.5 rounded-full uppercase tracking-wider">
              Unlocked
            </span>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-2xl">🏢</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-400 font-bold border border-indigo-500/30">
                  Enterprise
                </span>
              </div>
              <h3 className="font-black text-base text-slate-900 dark:text-white">
                Enterprise Multi-Branch Network
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                لامحدود برانچز، پارٹنر پرافٹ شیئرنگ، فیلڈ آرڈر بکر ایپ اور سینٹرل ہیڈ آفس کنٹرول۔
              </p>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  <span>تمام برانچز کا الگ الگ لاگ ان و کیش ڈراور</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  <span>فیلڈ آرڈر بکر ایپ برائے میڈیکل ریپ</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  <span>سینٹرل ویئرہاؤس اور انٹر برانچ سٹاک ٹرانسفر</span>
                </div>
              </div>
            </div>
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <span className="block text-[10px] text-slate-400 uppercase font-bold">Lifetime Price</span>
              <span className="text-xl font-black text-indigo-400 font-mono">Rs. 60,000</span>
            </div>
          </div>

        </div>
      </div>

    </div>
  );
};
