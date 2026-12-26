import React, { useState, useMemo } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { db } from '../../services/db.ts';
import { StoreSettings, ThermalSlipConfig, A4MemoConfig, PaymentMode, PosTableConfig, VoucherConfig } from '../../types/pharmacy.ts';
import { DEFAULT_THERMAL_SLIP_CONFIG, DEFAULT_A4_MEMO_CONFIG, DEFAULT_POS_TABLE_CONFIG, DEFAULT_VOUCHER_CONFIG, realDrugLicense } from '../../services/seedData.ts';
import { ConfirmModal } from '../common/ModalShell.tsx';
import { formatMoney } from '../../utils/money.ts';
import { useQrCode } from '../../utils/qrCode.ts';
import { 
  DEFAULT_CUSTOMER_WA, DEFAULT_DOCTOR_WA, DEFAULT_CUSTOMER_SMS, DEFAULT_DOCTOR_SMS, renderTemplate 
} from '../../utils/whatsapp.ts';
import { SubscriptionLicensingSettings } from './SubscriptionLicensingSettings.tsx';
import { BRAND_COLOR_PRESETS, getBrandStyles } from '../../utils/brandTheme.ts';
import { downscaleImageToDataUrl, clampLogoScale, logoHeightPx, LOGO_SCALE_MIN, LOGO_SCALE_MAX } from '../../utils/logoImage.ts';
import { clampBrandNameScale, normalizeSlipHeaderMode, BRAND_NAME_SCALE_MIN, BRAND_NAME_SCALE_MAX, SlipHeaderMode } from '../../utils/slipHeader.ts';
import { clampSidebarBgVisibility, normalizeSidebarBgMode, resolveSidebarBg, sidebarBgCssVars, SIDEBAR_BG_VISIBILITY_MIN, SIDEBAR_BG_VISIBILITY_MAX, SidebarBgMode } from '../../utils/sidebarBg.ts';
import { SlipHeader } from '../print/SlipHeader.tsx';
import { BrandLogo } from '../common/BrandLogo.tsx';
import { attemptWhatsAppSend, isWhatsAppCloudReady, type WhatsAppSendResult } from '../../utils/whatsappCloud.ts';
import type { WhatsAppMessageLogEntry } from '../../types/pharmacy.ts';
import { 
  Settings, Save, Download, Upload, Check, Volume2, Monitor, Plus, Trash2, Pencil, 
  Printer, QrCode, Shield, FileText, Sliders, RefreshCw, Sparkles, Building2, 
  Store, DollarSign, AlertCircle, HelpCircle, CheckCircle2, Copy, LayoutGrid, Eye, EyeOff,
  MessageSquare, Smartphone, Send, Receipt, KeyRound, Gift, Clock, Calendar, AlertTriangle, Play, Database, History,
  Globe, Image as ImageIcon, RotateCcw, Users
} from 'lucide-react';
import { autoBackupService, AutoBackupConfig, BackupSnapshot } from '../../services/autoBackupService.ts';
import { SUPPORTED_CURRENCIES, COUNTRY_PRESETS, formatCurrency } from '../../utils/currency.ts';
import { CLOUD_BACKEND_URL, getTenantDomain } from '../../utils/apiConfig.ts';
import { subscriptionService } from '../../services/subscriptionService.ts';
import { RecoveryKeyGateOverlay, RecoveryKeySettingsCard } from '../auth/RecoveryKeyGate.tsx';

type SettingsTab = 'pos_billing' | 'whatsapp_sms' | 'thermal_designer' | 'a4_memo_designer' | 'voucher_designer' | 'business_profile' | 'counters' | 'legal_warranty' | 'erp_preferences' | 'backup' | 'subscription_licensing';

export const StoreSettingsPage: React.FC = () => {
  const { t, tr4, displayMode, setDisplayMode, isPureEnglish, language, setLanguage } = useLanguage();
  const { user, resetAdminPassword } = useAuth();
  const isSuperAdmin = user.portalType === 'admin';
  const agencies = useMemo(() => db.getAgencies(), []);
  const [selectedBranch, setSelectedBranch] = useState<string>(() => {
    return isSuperAdmin ? 'central' : (user.agencyId || 'central');
  });
  const [activeTab, setActiveTab] = useState<SettingsTab>('pos_billing');
  const [msgSubTab, setMsgSubTab] = useState<'customer_wa' | 'doctor_wa' | 'customer_sms' | 'doctor_sms'>('customer_wa');
  // WhatsApp Cloud API card: token input is separate state so the
  // saved token is never rendered; blank input = keep saved token.
  const [waTokenInput, setWaTokenInput] = useState('');
  const [waTestTo, setWaTestTo] = useState('');
  const [waTestMsg, setWaTestMsg] = useState('Test message from Pharmigo — WhatsApp Alerts check.');
  const [waTestResult, setWaTestResult] = useState<WhatsAppSendResult | null>(null);
  const [waSending, setWaSending] = useState(false);
  const [waLog, setWaLog] = useState<WhatsAppMessageLogEntry[]>(() => db.getWhatsAppLog());
  const [settings, setSettings] = useState<StoreSettings>(() => db.getSettings(isSuperAdmin ? 'central' : (user.agencyId || 'central')));
  const [isSaved, setIsSaved] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [newCounterName, setNewCounterName] = useState('');
  const [editingCounterOld, setEditingCounterOld] = useState<string | null>(null);
  const [editingCounterNew, setEditingCounterNew] = useState('');
  const [counterMessage, setCounterMessage] = useState<string | null>(null);
  const [posSubTab, setPosSubTab] = useState<'retail' | 'wholesale'>('retail');

  // Auto Backup & Factory Reset States
  const [autoBackupConfig, setAutoBackupConfig] = useState<AutoBackupConfig>(() => autoBackupService.getConfig());
  const [snapshots, setSnapshots] = useState<BackupSnapshot[]>(() => autoBackupService.getSnapshots());
  const [isBackingUpNow, setIsBackingUpNow] = useState(false);
  const [backupNowMessage, setBackupNowMessage] = useState<string | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetConfirmInput, setResetConfirmInput] = useState('');
  const [resetStatus, setResetStatus] = useState<string | null>(null);
  const heroFileInputRef = React.useRef<HTMLInputElement>(null);
  const [imageUploadStatus, setImageUploadStatus] = useState<string | null>(null);
  const logoFileInputRef = React.useRef<HTMLInputElement>(null);
  const [logoStatus, setLogoStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const slipHeaderImageInputRef = React.useRef<HTMLInputElement>(null);
  const [slipHeaderImageStatus, setSlipHeaderImageStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const sidebarBgImageInputRef = React.useRef<HTMLInputElement>(null);
  const [sidebarBgImageStatus, setSidebarBgImageStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [newAdminPwd, setNewAdminPwd] = useState('');
  const [confirmAdminPwd, setConfirmAdminPwd] = useState('');
  const [pwdUpdateMsg, setPwdUpdateMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [rotatedRecoveryKey, setRotatedRecoveryKey] = useState('');

  const handleChangeAdminPassword = async () => {
    const pwd = newAdminPwd.trim();
    if (pwd.length < 4) {
      setPwdUpdateMsg({ ok: false, text: 'Password must be at least 4 characters.' });
      return;
    }
    if (pwd !== confirmAdminPwd.trim()) {
      setPwdUpdateMsg({ ok: false, text: 'Passwords do not match.' });
      return;
    }
    const res = resetAdminPassword(pwd);
    if (!res.success) {
      setPwdUpdateMsg({ ok: false, text: res.message || 'Could not update password.' });
      return;
    }
    fetch(`${CLOUD_BACKEND_URL}/api/saas/update-tenant-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain: getTenantDomain(), username: 'admin', newPassword: pwd }),
    })
      .then((r) => r.json().catch(() => ({})))
      .then((d) => { if (d?.recoveryKey) setRotatedRecoveryKey(d.recoveryKey); })
      .catch(() => {});
    setNewAdminPwd('');
    setConfirmAdminPwd('');
    setPwdUpdateMsg({ ok: true, text: 'Admin password updated! Use your new password next time you sign in.' });
    setTimeout(() => setPwdUpdateMsg(null), 5000);
  };

  const handleHeroImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please upload a valid image file (JPG, PNG, WebP) / برائے مہربانی صرف تصویر منتخب کریں');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        // Automatically resize and optimize image to max 1200px
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        const maxDim = 1200;

        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          setSettings(prev => ({ ...prev, loginHeroImage: dataUrl }));
          setImageUploadStatus('Custom image loaded! Click "Save Settings" below to apply to the Login Screen / تصویر شامل ہو گئی، لاگ ان اسکرین پر لگانے کے لیے سیٹنگز محفوظ کریں۔');
          setTimeout(() => setImageUploadStatus(null), 5000);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      // Validates type/size and downscales large images to max 1024px
      const dataUrl = await downscaleImageToDataUrl(file);
      setSettings(prev => ({ ...prev, logoDataUrl: dataUrl }));
      setLogoStatus({ ok: true, text: 'Logo load ho gaya! "Save All Settings" dabayen taake POS billing, receipts aur header par lag jaye. (Logo loaded — click Save to apply everywhere.)' });
    } catch (err) {
      setLogoStatus({ ok: false, text: err instanceof Error ? err.message : 'Logo upload nahi hua.' });
    }
    setTimeout(() => setLogoStatus(null), 6000);
  };

  const handleRemoveLogo = () => {
    setSettings(prev => ({ ...prev, logoDataUrl: '' }));
    setLogoStatus({ ok: true, text: 'Logo hata diya — Save karne par text branding wapas aa jayegi. (Logo removed — Save to revert to text branding.)' });
    setTimeout(() => setLogoStatus(null), 5000);
  };

  const handleSlipHeaderImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      // Same pipeline as the store logo: validate + downscale to max 1024px
      const dataUrl = await downscaleImageToDataUrl(file);
      setSettings(prev => ({ ...prev, slipHeaderImageDataUrl: dataUrl }));
      setSlipHeaderImageStatus({ ok: true, text: 'Slip header image load ho gayi! "Save All Settings" dabayen taake thermal aur A4 slip ke top par lag jaye. (Header image loaded — click Save to apply on thermal + A4 slips.)' });
    } catch (err) {
      setSlipHeaderImageStatus({ ok: false, text: err instanceof Error ? err.message : 'Header image upload nahi hui.' });
    }
    setTimeout(() => setSlipHeaderImageStatus(null), 6000);
  };

  const handleRemoveSlipHeaderImage = () => {
    setSettings(prev => ({ ...prev, slipHeaderImageDataUrl: '' }));
    setSlipHeaderImageStatus({ ok: true, text: 'Header image hata di — Save karne par store logo / brand name wapas aa jayega. (Header image removed — Save to fall back to store logo / brand name.)' });
    setTimeout(() => setSlipHeaderImageStatus(null), 5000);
  };

  const handleResetHeroImage = () => {
    setSettings(prev => ({ ...prev, loginHeroImage: '' }));
    setImageUploadStatus('Restored default Pharmigo storefront photo / ڈیفالٹ تصویر بحال ہو گئی۔');
    setTimeout(() => setImageUploadStatus(null), 4000);
  };

  const handleSidebarBgImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      // Same pipeline as the store logo: validate + downscale to max 1024px
      const dataUrl = await downscaleImageToDataUrl(file);
      setSettings(prev => ({ ...prev, sidebarBgImageDataUrl: dataUrl, sidebarBgMode: 'custom' }));
      setSidebarBgImageStatus({ ok: true, text: 'Sidebar background image load ho gayi! "Save All Settings" dabayen taake sidebar par lag jaye. (Background image loaded — click Save to apply to the sidebar.)' });
    } catch (err) {
      setSidebarBgImageStatus({ ok: false, text: err instanceof Error ? err.message : 'Background image upload nahi hui.' });
    }
    setTimeout(() => setSidebarBgImageStatus(null), 6000);
  };

  const handleRemoveSidebarBgImage = () => {
    setSettings(prev => ({ ...prev, sidebarBgImageDataUrl: '' }));
    setSidebarBgImageStatus({ ok: true, text: 'Background image hata di — Save karne par Default Art wapas aa jayega. (Background image removed — Save to fall back to Default Art.)' });
    setTimeout(() => setSidebarBgImageStatus(null), 5000);
  };

  React.useEffect(() => {
    const handleBackupEvt = () => {
      setAutoBackupConfig(autoBackupService.getConfig());
      setSnapshots(autoBackupService.getSnapshots());
    };
    window.addEventListener('pharmigo_autobackup_completed', handleBackupEvt);
    window.addEventListener('pharmigo_autobackup_config_changed', handleBackupEvt);
    return () => {
      window.removeEventListener('pharmigo_autobackup_completed', handleBackupEvt);
      window.removeEventListener('pharmigo_autobackup_config_changed', handleBackupEvt);
    };
  }, []);

  const handleUpdateAutoBackup = (patch: Partial<AutoBackupConfig>) => {
    const updated = autoBackupService.saveConfig(patch);
    setAutoBackupConfig(updated);
  };

  const handleManualBackupNow = () => {
    try {
      setIsBackingUpNow(true);
      const res = autoBackupService.createBackup('manual', true);
      setBackupNowMessage(`Backup successfully created: ${res.filename}`);
      setSnapshots(autoBackupService.getSnapshots());
      setTimeout(() => setBackupNowMessage(null), 6000);
    } catch (err: any) {
      alert('Backup failed: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsBackingUpNow(false);
    }
  };

  const handleRestoreSnapshot = (id: string) => {
    if (window.confirm('Are you sure you want to restore this snapshot? All current data will be replaced by the snapshot data. / کیا آپ واقعی یہ بیک اپ بحال کرنا چاہتے ہیں؟')) {
      const ok = autoBackupService.restoreSnapshot(id);
      if (ok) {
        alert('Backup snapshot restored successfully! / بیک اپ بحال ہو گیا۔');
        window.location.reload();
      } else {
        alert('Failed to restore snapshot.');
      }
    }
  };

  const handleDeleteSnapshot = (id: string) => {
    if (window.confirm('Delete this backup snapshot? / کیا آپ یہ بیک اپ فائل ڈیلیٹ کرنا چاہتے ہیں؟')) {
      autoBackupService.deleteSnapshot(id);
      setSnapshots(autoBackupService.getSnapshots());
    }
  };

  const handleExecuteFactoryReset = () => {
    if (resetConfirmInput.trim().toUpperCase() !== 'RESET') {
      alert('Please type "RESET" to confirm. / تصدیق کے لیے RESET لکھیں۔');
      return;
    }
    const res = db.resetDatabaseForFreshClient();
    setResetStatus(res.message);
    setShowResetModal(false);
    setResetConfirmInput('');
    setTimeout(() => {
      window.location.reload();
    }, 1500);
  };

  React.useEffect(() => {
    setSettings(db.getSettings(selectedBranch));
  }, [selectedBranch]);

  // Active POS Table Configuration
  const posConfig: PosTableConfig = useMemo(() => {
    return settings.posTableConfig || DEFAULT_POS_TABLE_CONFIG;
  }, [settings.posTableConfig]);

  const updatePosConfig = (patch: Partial<PosTableConfig>) => {
    setSettings(prev => ({
      ...prev,
      posTableConfig: {
        ...(prev.posTableConfig || DEFAULT_POS_TABLE_CONFIG),
        ...patch
      }
    }));
  };

  // Active Thermal Slip Configuration
  const thermalConfig: ThermalSlipConfig = useMemo(() => {
    return settings.thermalSlip || DEFAULT_THERMAL_SLIP_CONFIG;
  }, [settings.thermalSlip]);

  const updateThermalConfig = (patch: Partial<ThermalSlipConfig>) => {
    setSettings(prev => ({
      ...prev,
      thermalSlip: {
        ...(prev.thermalSlip || DEFAULT_THERMAL_SLIP_CONFIG),
        ...patch
      }
    }));
  };

  // Active A4 Memo Configuration
  const a4Config: A4MemoConfig = useMemo(() => {
    return settings.a4Memo || DEFAULT_A4_MEMO_CONFIG;
  }, [settings.a4Memo]);

  const updateA4Config = (patch: Partial<A4MemoConfig>) => {
    setSettings(prev => ({
      ...prev,
      a4Memo: {
        ...(prev.a4Memo || DEFAULT_A4_MEMO_CONFIG),
        ...patch
      }
    }));
  };

  // Active Voucher Configuration
  const voucherConfig: VoucherConfig = useMemo(() => {
    return settings.voucherConfig || DEFAULT_VOUCHER_CONFIG;
  }, [settings.voucherConfig]);

  const updateVoucherConfig = (patch: Partial<VoucherConfig>) => {
    setSettings(prev => ({
      ...prev,
      voucherConfig: {
        ...(prev.voucherConfig || DEFAULT_VOUCHER_CONFIG),
        ...patch
      }
    }));
  };

  // Preset loaders for Voucher
  const handleLoadSalaryVoucherPreset = () => {
    updateVoucherConfig({
      voucherType: 'salary',
      titleEn: 'STAFF SALARY PAYMENT VOUCHER',
      titleUr: 'تنخواہ ادائیگی واؤچر',
      organizationName: settings.businessName || 'PHARMIGO PHARMACEUTICALS',
      organizationSubtitle: 'Retail & Multi-Branch Pharmacy Network',
      paperFormat: 'a4',
      showUrduDeclaration: true,
      urduDeclarationText: 'میں تصدیق کرتا/کرتی ہوں کہ مذکورہ بالا تنخواہ و مراعات کی رقم میں نے نقد / بینک ٹرانسفر کے ذریعے مکمل طور پر وصول پائی ہے، اس سلپ کے تحت اب میرا کوئی بقایا، دعویٰ یا مطالبہ باقی نہیں رہا، اور یہ وصولی میری مکمل رضامندی سے درج کی گئی ہے۔',
      preparedByTitle: 'Prepared By (اکاؤنٹس / کیشیئر)',
      checkedByTitle: 'Checked By (آڈیٹر / فارماسسٹ)',
      approvedByTitle: 'Approved By (مینجر / پارٹنر)',
      receivedByTitle: 'Employee Signature (ملازم کے دستخط و انگوٹھا)'
    });
  };

  const handleLoadSupplierVoucherPreset = () => {
    updateVoucherConfig({
      voucherType: 'supplier',
      titleEn: 'SUPPLIER & VENDOR PAYMENT VOUCHER',
      titleUr: 'سپلائر و ڈسٹری بیوٹر ادائیگی واؤچر',
      organizationName: settings.businessName || 'PHARMIGO PHARMACEUTICALS',
      organizationSubtitle: 'Wholesale & Inventory Procurement Division',
      paperFormat: 'a4',
      showUrduDeclaration: true,
      urduDeclarationText: 'میں تصدیق کرتا/کرتی ہوں کہ سپلائی شدہ ادویات کے بل کے عوض مذکورہ بالا رقم میں نے مکمل طور پر وصول پائی ہے، اس بل کے تحت تمام کھاتہ کلیئر ہے اور اب کوئی بقایا یا مطالبہ باقی نہیں رہا۔',
      preparedByTitle: 'Purchase Officer (پرچیز آفیسر)',
      checkedByTitle: 'Auditor / Accountant (اکاؤنٹنٹ)',
      approvedByTitle: 'Managing Partner (پارٹنر دستخط)',
      receivedByTitle: 'Supplier Agent / Stamp (سپلائر نمائندہ دستخط و مہر)'
    });
  };

  const handleLoadExpenseVoucherPreset = () => {
    updateVoucherConfig({
      voucherType: 'expense',
      titleEn: 'PETTY CASH EXPENSE VOUCHER',
      titleUr: 'متفرق کیش اخراجات واؤچر',
      organizationName: settings.businessName || 'PHARMIGO PHARMACEUTICALS',
      organizationSubtitle: 'Pharmacy Operational Expenses',
      paperFormat: '80mm_thermal',
      showUrduDeclaration: true,
      urduDeclarationText: 'میں تصدیق کرتا/کرتی ہوں کہ مذکورہ اخراجات کی ادائیگی مجھے نقد / بینک ٹرانسفر کے ذریعے مکمل طور پر موصول ہوئی ہے اور اس واؤچر کے تحت اب کوئی بقایا یا مطالبہ باقی نہیں رہا۔',
      preparedByTitle: 'Cashier (کاؤنٹر کیشیئر)',
      checkedByTitle: 'Floor Supervisor',
      approvedByTitle: 'Shift Manager',
      receivedByTitle: 'Payee Signature (وصول کنندہ)'
    });
  };

  // Sample data for Live Preview (explicitly labeled SAMPLE)
  const previewSampleInvoice = {
    invoiceNo: 'SAMPLE-0001',
    posNo: thermalConfig.posNumber || 'POS-01',
    fbrInvNo: `${thermalConfig.fbrPosId || 'POS-01'}FTEA0000001`,
    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }),
    cashierName: 'Sample Cashier',
    items: [
      { name: 'Erythrocin Tab 250 MG 10x10\'s', batch: 'SAMPLE-B1', exp: '12/28', rack: 'Shelf A-1', price: 21.80, qty: 5, disc: 0.00, stax: 0.00, total: 109.00 }
    ],
    grossTotalRate: 21.8,
    grossTotalQty: 5,
    grossTotalDisc: 0,
    grossTotalAmount: 109.00,
    fbrFee: thermalConfig.enableFbrIntegration ? (thermalConfig.fbrServicesFee ?? 0) : 0,
    netTotal: 109.00 + (thermalConfig.enableFbrIntegration ? (thermalConfig.fbrServicesFee ?? 0) : 0)
  };

  // QR Code payload for FBR TaxAsaan verification
  const qrPayload = useMemo(() => {
    if (!thermalConfig.enableFbrQrCode) return '';
    if (thermalConfig.fbrQrPayloadType === 'url') {
      return `https://verify.fbr.gov.pk/verify?inv=${previewSampleInvoice.fbrInvNo}&pos=${thermalConfig.fbrPosId || 'POS-01'}&amt=${previewSampleInvoice.netTotal}`;
    }
    return `FBR:${previewSampleInvoice.fbrInvNo}|POS:${thermalConfig.fbrPosId || 'POS-01'}|TOTAL:${previewSampleInvoice.netTotal}|DATE:${previewSampleInvoice.date}`;
  }, [thermalConfig, previewSampleInvoice.fbrInvNo, previewSampleInvoice.netTotal]);

  const previewQrDataUrl = useQrCode(qrPayload, 110);

  const handleSave = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const syncedSettings: StoreSettings = {
      ...settings,
      // WhatsApp token: a freshly typed token replaces the saved one;
      // blank input keeps the saved token (never rendered in the UI).
      waAccessToken: waTokenInput.trim() ? waTokenInput.trim() : settings.waAccessToken,
      thermalSlip: {
        ...(settings.thermalSlip || DEFAULT_THERMAL_SLIP_CONFIG),
        pharmacyName: settings.businessName || settings.thermalSlip?.pharmacyName || '',
        address: settings.address ?? settings.thermalSlip?.address ?? '',
        phone: settings.phone ?? settings.thermalSlip?.phone ?? '',
        ntn: settings.ntn ?? settings.thermalSlip?.ntn ?? '',
        strn: settings.strn ?? settings.thermalSlip?.strn ?? '',
        drugLicenseNo: settings.drugLicenseNo ?? settings.thermalSlip?.drugLicenseNo ?? '',
      },
      a4Memo: {
        ...(settings.a4Memo || DEFAULT_A4_MEMO_CONFIG),
        drugLicenseNo: settings.drugLicenseNo ?? settings.a4Memo?.drugLicenseNo ?? '',
      },
    };
    setSettings(syncedSettings);
    db.saveSettings(syncedSettings, selectedBranch);
    setWaTokenInput('');
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 3500);
  };

  // WhatsApp Cloud API test send — uses the form values (typed token
  // wins, else the saved token) and logs every attempt honestly.
  const handleWaTestSend = async () => {
    if (waSending) return;
    setWaSending(true);
    setWaTestResult(null);
    try {
      const effective: StoreSettings = {
        ...settings,
        waAccessToken: waTokenInput.trim() ? waTokenInput.trim() : settings.waAccessToken,
      };
      const { result, logEntry } = await attemptWhatsAppSend({
        settings: effective,
        toRaw: waTestTo,
        body: waTestMsg,
        kind: 'test',
      });
      db.appendWhatsAppLog(logEntry);
      setWaLog(db.getWhatsAppLog());
      setWaTestResult(result);
    } finally {
      setWaSending(false);
    }
  };

  const handleWaRemoveToken = () => {
    const cleared: StoreSettings = { ...settings, waAccessToken: '' };
    setSettings(cleared);
    setWaTokenInput('');
    db.saveSettings(cleared, selectedBranch);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 3500);
  };

  // A4 Memo Presets
  const handleLoadStandardA4WholesalePreset = () => {
    updateA4Config(DEFAULT_A4_MEMO_CONFIG);
  };

  const handleLoadClinicA4Preset = () => {
    updateA4Config({
      memoTitle: "HOSPITAL & CLINIC SUPPLY CASH MEMO",
      subTitle: "Hospital Supply & Institutional Services",
      showWatermark: true,
      watermarkText: "CLINICAL SUPPLY",
      showDrugLicense: true,
      showWarrantyAct: true,
      showBankDetails: true,
      showSignatures: true,
      preparedByLabel: "Hospital Booker / Officer",
      checkedByLabel: "Clinical Pharmacist",
      receivedByLabel: "Doctor / Purchase Officer Signature",
      showBatchNo: true,
      showExpiryDate: true,
      showTpRate: true,
      showDiscountCol: true,
      showTaxCol: true
    });
  };

  const handleLoadDistributorChallanPreset = () => {
    updateA4Config({
      memoTitle: "GOODS DELIVERY CHALLAN (DC)",
      subTitle: "Depot & Regional Logistics Division",
      showWatermark: true,
      watermarkText: "DELIVERY CHALLAN",
      showDrugLicense: true,
      showWarrantyAct: true,
      showBankDetails: false,
      showSignatures: true,
      preparedByLabel: "Warehouse Dispatcher",
      checkedByLabel: "Quality Checker",
      receivedByLabel: "Storekeeper / Receiver",
      showBatchNo: true,
      showExpiryDate: true,
      showTpRate: false,
      showDiscountCol: false,
      showTaxCol: false
    });
  };

  const [counterError, setCounterError] = useState<string | null>(null);
  // Round 15 (D3): in-app confirm replaces window.confirm.
  const [deleteCounterTarget, setDeleteCounterTarget] = useState<string | null>(null);

  const handleAddCounter = () => {
    const clean = newCounterName.trim();
    // Round 15 (D15): empty/invalid input gets a visible message.
    if (!clean) {
      setCounterError('Counter ka naam likhen — khali naam add nahi ho sakta.');
      return;
    }
    if (clean.length < 2) {
      setCounterError('Counter ka naam kam az kam 2 characters ka ho.');
      return;
    }
    const ok = db.addCounter(clean);
    if (ok) {
      setSettings(db.getSettings());
      setNewCounterName('');
      setCounterError(null);
      setCounterMessage(`Added counter: "${clean}"`);
      setTimeout(() => setCounterMessage(null), 3000);
    } else {
      setCounterError(`Counter "${clean}" pehle se mojood hai ya naam durust nahi.`);
    }
  };

  const handleDeleteCounter = (cName: string) => {
    setDeleteCounterTarget(cName);
  };

  const confirmDeleteCounter = () => {
    if (!deleteCounterTarget) return;
    const ok = db.deleteCounter(deleteCounterTarget);
    setSettings(db.getSettings());
    if (ok) {
      setCounterMessage(`Removed counter: "${deleteCounterTarget}"`);
      setTimeout(() => setCounterMessage(null), 3000);
    } else {
      setCounterError('Aakhri counter delete nahi ho sakta — kam az kam ek counter lazmi hai.');
    }
    setDeleteCounterTarget(null);
  };

  const handleSaveEditCounter = (oldName: string) => {
    const clean = editingCounterNew.trim();
    if (!clean) return;
    const ok = db.updateCounter(oldName, clean);
    if (ok) {
      setSettings(db.getSettings());
      setEditingCounterOld(null);
      setEditingCounterNew('');
      setCounterMessage(`Renamed "${oldName}" to "${clean}"`);
      setTimeout(() => setCounterMessage(null), 3000);
    } else {
      alert('Counter name already exists or invalid');
    }
  };

  const handleExportBackup = () => {
    const backupStr = db.exportFullBackup();
    const blob = new Blob([backupStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pharmigo_backup_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!window.confirm('Backup restore karne se maujooda data replace ho jayega. Pehle maujooda backup download kar liya hai? Continue karen?')) { e.target.value = ''; return; }
    const reader = new FileReader();
    reader.onload = evt => {
      const content = evt.target?.result as string;
      const success = db.importBackup(content);
      e.target.value = '';
      if (success) {
        setImportStatus('Backup restored successfully! Please refresh.');
        setSettings(db.getSettings());
      } else {
        setImportStatus('Failed to import backup file.');
      }
    };
    reader.readAsText(file);
  };

  // Slip Header controls (top of POS billing slip) — shared by the
  // thermal designer and the A4 memo designer; both print surfaces
  // render through SlipHeader, so one block drives both.
  const slipHeaderMode = normalizeSlipHeaderMode(settings.slipHeaderMode);
  const slipHeaderControls = (
    <div className="space-y-3.5 pt-3 border-t border-slate-200 dark:border-slate-800">
      <div>
        <label className="block text-slate-700 dark:text-slate-300 font-bold">
          🧾 Slip Header — Slip ke Top par (Logo / Brand Name / Custom Image)
        </label>
        <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
          Billing slip ke sab se upar kya print ho — store logo, brand name, dono, ya apni custom image. Ye setting thermal (80mm) aur A4 dono slips par lagti hai. (What prints at the very top of the billing slip — applies to both thermal and A4.)
        </p>
      </div>

      {/* Mode select */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {([
          { id: 'logo', label: 'Logo', hint: 'Sirf logo' },
          { id: 'brand', label: 'Brand Name', hint: 'Sirf naam' },
          { id: 'logo_name', label: 'Logo + Name', hint: 'Dono' },
          { id: 'custom_image', label: 'Custom Image', hint: 'Apni image' },
        ] as Array<{ id: SlipHeaderMode; label: string; hint: string }>).map(opt => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setSettings(prev => ({ ...prev, slipHeaderMode: opt.id }))}
            className={`px-2 py-2 rounded-xl text-[11px] font-bold border cursor-pointer transition-colors ${
              slipHeaderMode === opt.id
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
            }`}
          >
            {opt.label}
            <span className="block text-[9px] font-semibold opacity-70">{opt.hint}</span>
          </button>
        ))}
      </div>

      {/* Custom header image (separate from store logo) */}
      {slipHeaderMode === 'custom_image' && (
        <div className="space-y-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="shrink-0 w-full sm:w-48 h-24 rounded-xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center p-2 overflow-hidden">
              {settings.slipHeaderImageDataUrl ? (
                <img
                  src={settings.slipHeaderImageDataUrl}
                  alt="Slip header image preview"
                  style={{ height: `${logoHeightPx(44, settings.slipHeaderImageScale)}px`, width: 'auto', maxWidth: '100%', objectFit: 'contain' }}
                  draggable={false}
                />
              ) : (
                <span className="text-[10px] text-slate-400 font-semibold text-center">Custom image nahi — store logo / naam chalega<br />(No custom image yet)</span>
              )}
            </div>
            <div className="flex-1 space-y-2.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={slipHeaderImageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleSlipHeaderImageUpload}
                />
                <button
                  type="button"
                  onClick={() => slipHeaderImageInputRef.current?.click()}
                  className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" /> Header Image Upload (PNG/JPG/WebP)
                </button>
                {settings.slipHeaderImageDataUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveSlipHeaderImage}
                    className="px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold text-[11px] border border-rose-500/30 flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove Image
                  </button>
                )}
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                Ye image sirf slip ke top ke liye hai (store logo se alag). Bari image khud 1024px tak chhoti ho jati hai. (Slip-top only, separate from the store logo; auto-shrinks to 1024px.)
              </p>
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Header Image Size (سائز)</span>
                  <span className="text-[11px] font-black text-emerald-600 dark:text-emerald-400">{clampLogoScale(settings.slipHeaderImageScale)}%</span>
                </div>
                <input
                  type="range"
                  min={LOGO_SCALE_MIN}
                  max={LOGO_SCALE_MAX}
                  step={5}
                  value={clampLogoScale(settings.slipHeaderImageScale)}
                  onChange={e => setSettings(prev => ({ ...prev, slipHeaderImageScale: clampLogoScale(Number(e.target.value)) }))}
                  className="w-full accent-emerald-500 cursor-pointer"
                  aria-label="Slip header image scale percent"
                />
                <div className="flex justify-between text-[9px] text-slate-400 font-semibold">
                  <span>{LOGO_SCALE_MIN}% chhota</span><span>100% normal</span><span>{LOGO_SCALE_MAX}% bara</span>
                </div>
              </div>
              {slipHeaderImageStatus && (
                <p className={`text-[11px] font-semibold ${slipHeaderImageStatus.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {slipHeaderImageStatus.text}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Brand name text + size + bold */}
      {(slipHeaderMode === 'brand' || slipHeaderMode === 'logo_name') && (
        <div className="space-y-3">
          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
              Brand Name (Slip par naam) — khali chhoda to store name chalega
            </label>
            <input
              type="text"
              value={settings.slipBrandName || ''}
              onChange={e => setSettings(prev => ({ ...prev, slipBrandName: e.target.value }))}
              placeholder={settings.businessName || 'e.g. Life Pharmacy'}
              className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
            />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Brand Name Size (نام کا سائز)</span>
              <span className="text-[11px] font-black text-emerald-600 dark:text-emerald-400">{clampBrandNameScale(settings.slipBrandNameScale)}%</span>
            </div>
            <input
              type="range"
              min={BRAND_NAME_SCALE_MIN}
              max={BRAND_NAME_SCALE_MAX}
              step={10}
              value={clampBrandNameScale(settings.slipBrandNameScale)}
              onChange={e => setSettings(prev => ({ ...prev, slipBrandNameScale: clampBrandNameScale(Number(e.target.value)) }))}
              className="w-full accent-emerald-500 cursor-pointer"
              aria-label="Brand name size percent"
            />
            <div className="flex justify-between text-[9px] text-slate-400 font-semibold">
              <span>{BRAND_NAME_SCALE_MIN}% normal</span><span>200% bara</span><span>{BRAND_NAME_SCALE_MAX}% bohat bara</span>
            </div>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.slipBrandNameBold !== false}
              onChange={e => setSettings(prev => ({ ...prev, slipBrandNameBold: e.target.checked }))}
              className="w-4 h-4 rounded text-emerald-600 cursor-pointer"
            />
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Brand name extra bold (موٹا نام)</span>
          </label>
        </div>
      )}

      {/* Logo scale (logo modes) — same store-logo scale as Branding */}
      {(slipHeaderMode === 'logo' || slipHeaderMode === 'logo_name') && (
        <div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Logo Size on Slip (لوگو سائز)</span>
            <span className="text-[11px] font-black text-emerald-600 dark:text-emerald-400">{clampLogoScale(settings.logoScale)}%</span>
          </div>
          <input
            type="range"
            min={LOGO_SCALE_MIN}
            max={LOGO_SCALE_MAX}
            step={5}
            value={clampLogoScale(settings.logoScale)}
            onChange={e => setSettings(prev => ({ ...prev, logoScale: clampLogoScale(Number(e.target.value)) }))}
            className="w-full accent-emerald-500 cursor-pointer"
            aria-label="Logo scale percent on slip"
          />
          <div className="flex justify-between text-[9px] text-slate-400 font-semibold">
            <span>{LOGO_SCALE_MIN}% chhota</span><span>100% normal</span><span>{LOGO_SCALE_MAX}% bara</span>
          </div>
          {!settings.logoDataUrl && (
            <p className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold mt-1">
              Store logo upload nahi hai — slip par brand name print hoga. Logo Business Profile → Store Logo se upload karen. (No store logo yet — the brand name prints instead.)
            </p>
          )}
        </div>
      )}

      {/* Alignment */}
      <div className="flex items-center gap-2">
        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Slip Top Alignment:</span>
        {(['left', 'center'] as const).map(pos => (
          <button
            key={pos}
            type="button"
            onClick={() => setSettings(prev => ({ ...prev, slipHeaderAlign: pos }))}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
              (settings.slipHeaderAlign || settings.logoPosition || 'center') === pos
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
            }`}
          >
            {pos === 'left' ? 'Left (بائیں)' : 'Center (درمیان)'}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="p-3 lg:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Top Header Bar with Embedded Quick Print Preference & Save Button */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 flex-shrink-0">
            <Settings className="w-5 h-5" />
          </span>
          <div>
            <h2 className="text-lg lg:text-xl font-black text-slate-900 dark:text-white">
              {tr4(
                'Pharmacy System Settings & Slip Designer',
                'فارمیسی سسٹم سیٹنگز اور سلپ ڈیزائنر',
                'د فارمسۍ سیسټم ترتیبات او رسید ډیزاینر',
                'إعدادات نظام الصيدلية ومصمم الإيصالات'
              )}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr4(
                'Customize 80mm thermal slip, FBR digital POS QR code, counters, and warranty policies.',
                '80mm تھرمل سلپ، ایف بی آر QR کوڈ، کاؤنٹرز اور وارنٹی پالیسیاں ترتیب دیں۔',
                'د 80mm حرارتي رسید، ایف بي آر QR کوډ، کاونټرونه او تضمین پالیسۍ تنظیم کړئ.',
                'تخصيص الإيصال الحراري 80 مم ورمز FBR وإدارة الكاونترات وسياسات الضمان.'
              )}
            </p>
          </div>
        </div>

        {/* Header Right Actions: Compact Print Preference Pill + Save Button */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/90 p-1 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs font-bold">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 px-2 flex items-center gap-1">
              <Printer className="w-3.5 h-3.5 text-emerald-500" />
              <span className="hidden sm:inline">{tr4('Print', 'پرنٹ', 'چاپ', 'الطباعة')}:</span>
            </span>
            <button
              type="button"
              onClick={() => setSettings(prev => { const next = { ...prev, defaultPrintFormat: 'thermal' as const }; db.saveSettings(next, selectedBranch); return next; })}
              className={`px-2.5 py-1.5 rounded-xl font-bold transition-all cursor-pointer flex items-center gap-1 text-[11px] ${
                (settings.defaultPrintFormat || 'thermal') === 'thermal'
                  ? 'bg-emerald-500 text-slate-950 font-black shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>🧾 {tr4('80mm Slip', '80mm سلپ', '80mm رسید', 'إيصال 80 مم')}</span>
              {(settings.defaultPrintFormat || 'thermal') === 'thermal' && <Check className="w-3 h-3 stroke-[3]" />}
            </button>
            <button
              type="button"
              onClick={() => setSettings(prev => { const next = { ...prev, defaultPrintFormat: 'a4' as const }; db.saveSettings(next, selectedBranch); return next; })}
              className={`px-2.5 py-1.5 rounded-xl font-bold transition-all cursor-pointer flex items-center gap-1 text-[11px] ${
                settings.defaultPrintFormat === 'a4'
                  ? 'bg-indigo-600 text-white font-black shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>📑 {tr4('A4 Memo', 'A4 میمو', 'A4 بل', 'فاتورة A4')}</span>
              {settings.defaultPrintFormat === 'a4' && <Check className="w-3 h-3 stroke-[3]" />}
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleSave()}
            className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 flex items-center gap-2 transition-all hover:scale-105 cursor-pointer self-start sm:self-auto"
          >
            {isSaved ? <Check className="w-4 h-4 stroke-[3]" /> : <Save className="w-4 h-4" />}
            <span>{isSaved ? tr4('Settings Saved!', 'سیٹنگز محفوظ ہو گئیں!', 'ترتیبات ثبت شول!', 'تم حفظ الإعدادات!') : tr4('Save All Settings', 'تمام سیٹنگز محفوظ کریں', 'ټول ترتیبات ثبت کړئ', 'حفظ جميع الإعدادات')}</span>
          </button>
        </div>
      </div>

      {/* Branch Selector Pill for Settings */}
      {isSuperAdmin ? (
        <div className="preserve-dark flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-slate-900 to-slate-800 p-4 rounded-3xl border border-slate-700 shadow-md">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-emerald-400" />
            <div>
              <span className="text-xs font-black text-white block">
                {tr4('Configure Specific Branch Settings', 'مخصوص برانچ کی سیٹنگز منتخب کریں', 'د ځانګړې څانګې ترتیبات وټاکئ', 'تهيئة إعدادات الفرع المحدد')}
              </span>
              <span className="text-[11px] text-slate-400">
                {tr4('Each branch maintains its own store name, receipt header/footer, phone, and POS layout', 'ہر برانچ کا اپنا اسٹور نام، رسید ہیڈر، فون اور پی او ایس لے آؤٹ الگ محفوظ ہوتا ہے', 'هره څانګه خپل نوم، رسید سرلیک، شمېره او POS ترتیب جلا ساتي', 'يحتفظ كل فرع باسمه الخاص ورأس الإيصال والهاتف وتخطيط الكاونتر')}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedBranch('central')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                selectedBranch === 'central'
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30 ring-2 ring-emerald-400'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`}
            >
              🏛️ {tr4('Central HQ', 'مرکزی ہیڈکوارٹر', 'مرکزي دفتر', 'المقر الرئيسي')}
            </button>
            {agencies.map(ag => (
              <button
                key={ag.id}
                type="button"
                onClick={() => setSelectedBranch(ag.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  selectedBranch === ag.id
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30 ring-2 ring-emerald-400'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
              >
                🏢 {ag.name}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 px-5 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
            <Building2 className="w-4 h-4 text-emerald-500" />
            <span>
              {tr4('Configuring Dedicated Settings for:', 'برانچ سیٹنگز:', 'د څانګې ترتیبات:', 'إعدادات الفرع:')}{' '}
              <strong className="text-slate-900 dark:text-white font-bold">{user?.agencyName || tr4('Branch', 'برانچ', 'څانګه', 'الفرع')}</strong>
            </span>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-mono font-bold border border-emerald-500/30">
            {tr4('Branch Independent', 'آزاد برانچ سیٹنگز', 'خپلواکه څانګه', 'إعدادات مستقلة')}
          </span>
        </div>
      )}

      {/* Smart Framed Settings Navigation Cards Hub */}
      {(() => {
        const tabs: Array<{
          id: SettingsTab;
          title: string;
          desc: string;
          icon: any;
          accent: 'emerald' | 'indigo' | 'amber' | 'cyan';
        }> = [
          {
            id: 'pos_billing',
            title: tr4('POS Billing Table', 'پی او ایس بلنگ ٹیبل', 'د POS جدول ترتیبات', 'جدول نقطة البيع'),
            desc: tr4('Columns, discounts & till', 'کالمز، ڈسکاؤنٹ و بلنگ', 'ستنې، تخفیف او بلینګ', 'الأعمدة والخصومات'),
            icon: Sliders,
            accent: 'emerald'
          },
          {
            id: 'whatsapp_sms',
            title: tr4('WhatsApp & SMS', 'واٹس ایپ اور ایس ایم ایس', 'واټس اپ او پیغامونه', 'واتساب والرسائل'),
            desc: tr4('Auto receipts & alerts', 'خودکار بل اور یاددہانی', 'اتومات رسید او پیغام', 'إرسال الفواتير تلقائياً'),
            icon: MessageSquare,
            accent: 'emerald'
          },
          {
            id: 'thermal_designer',
            title: tr4('80mm Thermal Slip', '80mm تھرمل سلپ', '80mm حرارتي رسید', 'إيصال حراري 80 مم'),
            desc: tr4('Slip layout & FBR QR', 'سلپ ڈیزائن اور QR کوڈ', 'د رسید ډیزاین او FBR', 'تصميم الإيصال وQR'),
            icon: Printer,
            accent: 'emerald'
          },
          {
            id: 'a4_memo_designer',
            title: tr4('A4 Cash Memo & DC', 'A4 کیش میمو و چالان', 'A4 نغدي بل او چالان', 'فاتورة A4 وإشعار'),
            desc: tr4('Wholesale & agency print', 'ہول سیل انوائس پرنٹ', 'عمده بل او بانکي تفصیل', 'فواتير الجملة والتسليم'),
            icon: FileText,
            accent: 'indigo'
          },
          {
            id: 'voucher_designer',
            title: tr4('Payment Vouchers', 'پیمنٹ واؤچرز', 'د تادیې واؤچرونه', 'سندات الصرف'),
            desc: tr4('Salary & expense slips', 'تنخواہ و خرچہ سلپس', 'معاش او لګښت واؤچر', 'سندات الرواتب والمصروف'),
            icon: Receipt,
            accent: 'amber'
          },
          {
            id: 'business_profile',
            title: tr4('Store Profile', 'اسٹور پروفائل و لوگو', 'د درملتون پروفایل', 'ملف الصيدلية'),
            desc: tr4('Name, photo & theme', 'نام، تصویر اور تھیم', 'نوم، انځور او رنګونه', 'الاسم والشعار والمظهر'),
            icon: Building2,
            accent: 'emerald'
          },
          {
            id: 'counters',
            title: `${tr4('Counters', 'کاؤنٹرز', 'کاونټرونه', 'الكاونترات')} (${settings.availableCounters?.length || 0})`,
            desc: tr4('POS stations & desks', 'ٹرمینلز اور سیل ڈیسک', 'د خرڅلاو میزونه', 'أجهزة الكاشير'),
            icon: Monitor,
            accent: 'cyan'
          },
          {
            id: 'legal_warranty',
            title: tr4('Drug Act Warranty', 'ڈرگ ایکٹ وارنٹی', 'د درملو قانون تضمین', 'ضمان قانون الأدوية'),
            desc: tr4('DRAP 2-A & return terms', 'لائسنس اور واپسی شرائط', 'جواز او بېرته ورکړه', 'التراخيص وشروط الإرجاع'),
            icon: Shield,
            accent: 'indigo'
          },
          {
            id: 'erp_preferences',
            title: tr4('POS & Stock Defaults', 'اسٹاک و کرنسی اصول', 'د زېرمې او مالیې اصول', 'إعدادات المخزون'),
            desc: tr4('Currency, VAT & expiry', 'کرنسی، ٹیکس و الرٹس', 'اسعار، مالیه او خبرداری', 'العملة والضريبة والصلاحية'),
            icon: Globe,
            accent: 'emerald'
          },
          ...(isSuperAdmin ? [{
            id: 'backup' as SettingsTab,
            title: tr4('Database Backup', 'ڈیٹابیس بیک اپ', 'د ډیټابیس بیک اپ', 'النسخ الاحتياطي'),
            desc: tr4('Snapshots & factory reset', 'بیک اپ بحالی و ری سیٹ', 'بیک اپ او ری سیټ', 'النسخ والاستعادة'),
            icon: Download,
            accent: 'amber' as const
          }] : []),
          {
            id: 'subscription_licensing',
            title: tr4('Subscription & Licensing', 'سبسکرپشن و لائسنس', 'ګډون او جواز', 'الاشتراك والترخيص'),
            desc: tr4('Trial, plan & license key', 'ٹرائل، پلان و ایکٹیویشن', 'ٹرائل، پلان او کیلي', 'التجربة والخطة والترخيص'),
            icon: KeyRound,
            accent: 'emerald'
          }
        ];

        const activeMeta = tabs.find(tb => tb.id === activeTab) || tabs[0];

        return (
          <div className="bg-white/95 dark:bg-slate-900/95 rounded-3xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-black uppercase tracking-wider text-[10px]">
                  {tabs.length} {tr4('Modules', 'سیٹنگز سیکشنز', 'برخې', 'أقسام')}
                </span>
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  {activeMeta.title}
                </span>
                <span className="hidden sm:inline text-slate-400">— {activeMeta.desc}</span>
              </div>
              <span className="text-[11px] text-slate-400 font-medium">
                {tr4('Select any framed module below to configure its settings', 'سیٹنگز تبدیل کرنے کے لیے نیچے سے متعلقہ باکس منتخب کریں', 'د تنظیم لپاره لاندې اړونده کارډ وټاکئ', 'اختر أي قسم أدناه لتعديل إعداداته')}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2">
              {tabs.map(tabItem => {
                const Icon = tabItem.icon;
                const isActive = activeTab === tabItem.id;
                const activeStyles =
                  tabItem.accent === 'indigo'
                    ? 'bg-indigo-600/15 dark:bg-indigo-500/20 border-indigo-500 text-indigo-700 dark:text-indigo-300 ring-2 ring-indigo-500/20 shadow-sm'
                    : tabItem.accent === 'amber'
                    ? 'bg-amber-500/15 dark:bg-amber-500/20 border-amber-500 text-amber-700 dark:text-amber-300 ring-2 ring-amber-500/20 shadow-sm'
                    : tabItem.accent === 'cyan'
                    ? 'bg-cyan-500/15 dark:bg-cyan-500/20 border-cyan-500 text-cyan-700 dark:text-cyan-300 ring-2 ring-cyan-500/20 shadow-sm'
                    : 'bg-emerald-500/15 dark:bg-emerald-500/20 border-emerald-500 text-emerald-700 dark:text-emerald-300 ring-2 ring-emerald-500/20 shadow-sm';
                const iconBoxStyles = isActive
                  ? tabItem.accent === 'indigo'
                    ? 'bg-indigo-600 text-white'
                    : tabItem.accent === 'amber'
                    ? 'bg-amber-500 text-slate-950'
                    : tabItem.accent === 'cyan'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 group-hover:text-emerald-500';

                return (
                  <button
                    key={tabItem.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tabItem.id);
                      // Round 15 (D8): the Print toggle follows the active
                      // designer module — opening A4 makes A4 the default
                      // print format (persisted immediately), and vice versa.
                      if (tabItem.id === 'a4_memo_designer' || tabItem.id === 'thermal_designer') {
                        const fmt = tabItem.id === 'a4_memo_designer' ? 'a4' : 'thermal';
                        setSettings(prev => {
                          const next = { ...prev, defaultPrintFormat: fmt as 'a4' | 'thermal' };
                          db.saveSettings(next, selectedBranch);
                          return next;
                        });
                      }
                    }}
                    className={`group flex flex-col items-start text-start gap-1.5 p-2.5 rounded-2xl border transition-all cursor-pointer ${
                      isActive
                        ? activeStyles
                        : 'bg-slate-50/70 dark:bg-slate-950/60 border-slate-200/80 dark:border-slate-800 hover:border-emerald-500/40 hover:bg-slate-100 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="w-full flex items-center justify-between gap-2">
                      <span className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 transition-colors ${iconBoxStyles}`}>
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      {isActive && <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#10b981]" />}
                    </div>
                    <div className="min-w-0 w-full">
                      <div className="text-xs font-black leading-tight line-clamp-2 min-h-[2rem]">
                        {tabItem.title}
                      </div>
                      <div className={`text-[10px] truncate mt-0.5 leading-tight ${
                        isActive ? 'opacity-90 font-semibold' : 'text-slate-400 dark:text-slate-500'
                      }`}>
                        {tabItem.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* TAB 0: POS BILLING TABLE & PANEL DESIGNER (CUSTOMIZE POS BILLING COLUMNS)   */}
      {/* ========================================================================= */}
      {activeTab === 'pos_billing' && (
        <div className="space-y-6">
          {/* Dual Sub-Tab Switcher: Simple Retail vs Wholesale / Agency */}
          <div className="p-3 rounded-3xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs shadow-lg">
            <div className="flex items-center gap-2.5 ps-1">
              <span className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
                <Sliders className="w-4 h-4" />
              </span>
              <div>
                <span className="font-extrabold text-white text-xs block">POS Billing Mode Configuration (پی او ایس موڈ و کالمز ترتیبات):</span>
                <span className="text-[11px] text-slate-400">{tr4('Separate columns and auto-cash controls for Retail Medical Store and Wholesale Agency modes', 'ریٹیل میڈیکل اسٹور اور ہول سیل ایجنسی دونوں کے الگ الگ کالمز اور آٹو کیش کنٹرولز')}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-slate-200 dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700/80 shadow-inner">
                <button
                  type="button"
                  onClick={() => setPosSubTab('retail')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    posSubTab === 'retail'
                      ? 'bg-emerald-500 text-slate-950 font-black shadow-md shadow-emerald-500/30 ring-2 ring-emerald-300'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-white/70 dark:hover:bg-slate-700/50'
                  }`}
                >
                  <Store className="w-4 h-4" />
                  <span>⚡ Retail POS (Simple)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPosSubTab('wholesale')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    posSubTab === 'wholesale'
                      ? 'bg-indigo-600 text-white font-black shadow-md shadow-indigo-600/40 ring-2 ring-indigo-300'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-white/70 dark:hover:bg-slate-700/50'
                  }`}
                >
                  <Building2 className="w-4 h-4" />
                  <span>📦 Wholesale & Agency POS</span>
                </button>
              </div>

              {/* Reset Sub-Tab Preset Button */}
              {posSubTab === 'retail' ? (
                <button
                  type="button"
                  onClick={() => {
                    updatePosConfig({
                      showTpColumn: false,
                      showDiscountColumn: false,
                      showBatchColumn: true,
                      showUnitColumn: true,
                      showShelfLocation: true,
                      maxDiscountAllowedPercent: 5,
                      autoFillPaidAmountRetail: true
                    });
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-bold flex items-center gap-1.5 transition-all cursor-pointer text-[11px]"
                  title={tr4('Reset to default Retail settings', 'ریٹیل کی بنیادی ترتیبات پر ری سیٹ کریں')}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Default Retail Preset</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    updatePosConfig({
                      wholesaleShowTpColumn: true,
                      wholesaleShowDiscountColumn: true,
                      wholesaleShowBatchColumn: true,
                      wholesaleShowUnitColumn: true,
                      wholesaleShowShelfLocation: true,
                      wholesaleMaxDiscountAllowedPercent: 10,
                      autoFillPaidAmountWholesale: false
                    });
                  }}
                  className="px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 font-bold flex items-center gap-1.5 transition-all cursor-pointer text-[11px]"
                  title={tr4('Reset to default Wholesale settings', 'ہول سیل کی بنیادی ترتیبات پر ری سیٹ کریں')}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Default Wholesale Preset</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Controls Column */}
            <div className="lg:col-span-6 space-y-6">
              {/* ========================================================= */}
              {/* SUB-TAB 1: SIMPLE RETAIL STORE SETTINGS                   */}
              {/* ========================================================= */}
              {posSubTab === 'retail' && (
                <div className="space-y-6 animate-in fade-in duration-200">
                  {/* Mode Banner */}
                  <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span className="font-extrabold text-emerald-800 dark:text-emerald-300">
                        ⚡ Simple Retail Pharmacy Counter Settings (سادہ پرچون میڈیکل اسٹور ترتیبات)
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                      Walk-in Retail
                    </span>
                  </div>

                  {/* Card 1: Retail Cart Columns Toggles */}
                  <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                    <h3 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <LayoutGrid className="w-4 h-4 text-emerald-500" />
                      <span>Retail Cart Table Columns (ریٹیل بلنگ ٹیبل کالمز)</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tr4('Choose which columns appear at the counter in Retail Medical Store mode. Pricing rules still apply in the background even when a column is hidden.', 'کنٹرول کریں کہ ریٹیل میڈیکل اسٹور موڈ میں کاؤنٹر پر کون سے کالمز ظاہر ہوں۔ کالم بند ہونے پر بھی بیک گراؤنڈ پرائسنگ رولز خود بخود لاگو رہیں گے۔')}
                    </p>

                    <div className="space-y-3 pt-2">
                      {/* Retail TP Column Toggle */}
                      <label className="flex items-start justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 cursor-pointer hover:border-emerald-500/50 transition-all">
                        <div>
                          <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                            <span>Trade Price % / TP Rate (ٹی پی فیصد و ریٹ کالم)</span>
                            {posConfig.showTpColumn ? (
                              <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-black">ON</span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">HIDDEN</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {tr4('Show the TP % box at the retail counter. When off, the cashier sees only the retail rate for faster billing.', 'ریٹیل کاؤنٹر پر TP % کا باکس دکھائیں۔ آف رکھنے پر کیشئر کو صرف ریٹیل ریٹ دکھے گا تاکہ تیز رفتار بلنگ ہو۔')}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={posConfig.showTpColumn}
                          onChange={e => updatePosConfig({ showTpColumn: e.target.checked })}
                          className="w-5 h-5 rounded-lg text-emerald-600 focus:ring-emerald-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                        />
                      </label>

                      {/* Retail Discount % Column Toggle */}
                      <label className="flex items-start justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 cursor-pointer hover:border-emerald-500/50 transition-all">
                        <div>
                          <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                            <span>Item Discount % (ہر دوا کے سامنے ڈسکاؤنٹ % کالم)</span>
                            {posConfig.showDiscountColumn ? (
                              <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-black">ON</span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">HIDDEN</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {tr4('Show or hide the per-item discount input for each medicine in the table.', 'ٹیبل میں ہر دوا کے لیے الگ آئٹم وار ڈسکاؤنٹ ان پٹ دکھائیں یا چھپائیں۔')}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={posConfig.showDiscountColumn}
                          onChange={e => updatePosConfig({ showDiscountColumn: e.target.checked })}
                          className="w-5 h-5 rounded-lg text-emerald-600 focus:ring-emerald-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                        />
                      </label>

                      {/* Retail Batch Column Toggle */}
                      <label className="flex items-start justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 cursor-pointer hover:border-emerald-500/50 transition-all">
                        <div>
                          <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                            <span>Batch Number (بیچ نمبر کالم)</span>
                            {posConfig.showBatchColumn !== false ? (
                              <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-black">ON</span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">HIDDEN</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {tr4('Show the medicine batch number and FEFO expiry badge in the retail cart table.', 'ریٹیل کارٹ ٹیبل میں دوا کا بیچ نمبر اور FEFO ایکسپائری بیج ظاہر کریں۔')}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={posConfig.showBatchColumn !== false}
                          onChange={e => updatePosConfig({ showBatchColumn: e.target.checked })}
                          className="w-5 h-5 rounded-lg text-emerald-600 focus:ring-emerald-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                        />
                      </label>

                      {/* Retail Unit Selector Column Toggle */}
                      <label className="flex items-start justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 cursor-pointer hover:border-emerald-500/50 transition-all">
                        <div>
                          <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                            <span>Unit Selector (یونٹ ڈراپ ڈاؤن: ڈبہ / پتہ / گولی)</span>
                            {posConfig.showUnitColumn !== false ? (
                              <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-black">ON</span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">HIDDEN</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {tr4('Show the Pack / Strip / Tablet unit selector dropdown in the retail cart.', 'ریٹیل کارٹ میں Pack, Strip, Tablet تبدیل کرنے والا ڈراپ ڈاؤن دکھائیں۔')}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={posConfig.showUnitColumn !== false}
                          onChange={e => updatePosConfig({ showUnitColumn: e.target.checked })}
                          className="w-5 h-5 rounded-lg text-emerald-600 focus:ring-emerald-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                        />
                      </label>

                      {/* Retail Shelf Location Badge Toggle */}
                      <label className="flex items-start justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 cursor-pointer hover:border-emerald-500/50 transition-all">
                        <div>
                          <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                            <span>Shelf / Rack Badge (الماری و شیلف لوکیشن 📍)</span>
                            {posConfig.showShelfLocation !== false ? (
                              <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-black">ON</span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">HIDDEN</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {tr4('Highlight the shelf/rack number (e.g. Rack A-02) next to the medicine name.', 'دوا کے نام کے ساتھ الماری کا نمبر (جیسے Rack A-02) نمایاں کریں۔')}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={posConfig.showShelfLocation !== false}
                          onChange={e => updatePosConfig({ showShelfLocation: e.target.checked })}
                          className="w-5 h-5 rounded-lg text-emerald-600 focus:ring-emerald-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                        />
                      </label>

                      {/* Retail Purchase Price (Cost) & Eye Peek Toggle */}
                      <label className="flex items-start justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 cursor-pointer hover:border-emerald-500/50 transition-all">
                        <div>
                          <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                            <span>Purchase Price & Eye Peek (خریداری قیمت و آئی آئیکون 👁️)</span>
                            {posConfig.showPurchasePriceColumn !== false ? (
                              <span className="px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-[10px] font-black">ON</span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">HIDDEN</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {tr4('The actual purchase price of each medicine stays hidden (••••••) in the retail cart; click the eye icon (👁️) to instantly reveal the purchase rate and profit.', 'ریٹیل کاؤنٹر کارٹ میں ہر دوا کی اصل خریداری قیمت چھپی ہوئی (••••••) رہے گی، آئی آئیکون (👁️) پر کلک کر کے فوری خریداری ریٹ و منافع دیکھا جا سکے گا۔')}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={posConfig.showPurchasePriceColumn !== false}
                          onChange={e => updatePosConfig({ showPurchasePriceColumn: e.target.checked })}
                          className="w-5 h-5 rounded-lg text-indigo-600 focus:ring-indigo-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Card 2: Retail Admin Maximum Discount Cap */}
                  <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                    <h3 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <Shield className="w-4 h-4 text-amber-500" />
                      <span>Retail Discount Cap & Authorization (ریٹیل رعایت کی آخری حد)</span>
                    </h3>

                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Counter Max Allowed Discount Cap % (کاؤنٹر پر ریٹیل بل رعایت کی آخری حد %):
                        </label>
                        <div className="flex items-center gap-3">
                          <div className="relative w-36">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.5"
                              value={posConfig.maxDiscountAllowedPercent}
                              onChange={e => updatePosConfig({ maxDiscountAllowedPercent: Math.max(0, Math.min(100, parseFloat(e.target.value) || 0)) })}
                              className="w-full py-2 px-3 pe-8 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 text-end"
                            />
                            <span className="absolute inset-y-0 end-0 flex items-center pe-3 pointer-events-none font-bold text-xs text-slate-400">%</span>
                          </div>
                          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            {tr4(`Discount up to ${posConfig.maxDiscountAllowedPercent}% allowed`, `${posConfig.maxDiscountAllowedPercent}% تک رعایت کی اجازت ہے`)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                          {tr4('The retail cashier cannot give any retail customer a discount above this cap. Entering more triggers a system warning.', 'ریٹیل کیشئر اس حد سے زیادہ رعایت کسی بھی پرچون گاہک کو نہیں دے سکتا۔ اس سے زیادہ لکھنے پر سسٹم انتباہ جاری کرے گا۔')}
                        </p>
                      </div>

                      <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-300 text-xs space-y-1">
                        <div className="font-bold flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>Zero-Default Optional Discount Rule (بنیادی رعایت 0% رہے گی):</span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                          {tr4(`Even when a pricing rule has a discount, every invoice still starts at 0% default discount so walk-in customers do not get an unnecessary discount. The cashier may give a discount only when needed, up to the admin-set cap (${posConfig.maxDiscountAllowedPercent}%).`, `پرائسنگ رول میں رعایت درج ہونے کے باوجود ہر انوائس پر ڈیفالٹ رعایت 0% ہی رہے گی تاکہ ہر واک ان کسٹمر کو غیر ضروری ڈسکاؤنٹ نہ ملے۔ کیشئر صرف بوقت ضرورت ایڈمن کی مقرر کردہ حد (${posConfig.maxDiscountAllowedPercent}%) تک رعایت دے سکتا ہے۔`)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Card 3: ONLY Retail Paid Amount Auto-Fill */}
                  <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-emerald-500/30 dark:border-emerald-500/20 shadow-sm space-y-3">
                    <h3 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <DollarSign className="w-4 h-4 text-emerald-500" />
                      <span>Retail Cash Paid Auto-Fill (ریٹیل وصول شدہ کیش خودکار انٹری)</span>
                    </h3>

                    <label className="flex items-start justify-between p-3.5 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/40 cursor-pointer hover:border-emerald-500 transition-all">
                      <div>
                        <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                          <span>Auto-fill Paid Amount in Retail Store Mode</span>
                          {posConfig.autoFillPaidAmountRetail ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 text-[10px] font-black">ENABLED</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">DISABLED</span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                          {tr4('In Retail Store mode, the Net Payable amount auto-fills into Paid Amount so the cashier can print the bill with a single Enter press.', 'جب کاؤنٹر ریٹیل میڈیکل اسٹور (Retail Store) موڈ میں ہو تو کل واجب الادا رقم (Net Payable) خود بخود وصول شدہ کیش (Paid Amount) میں درج رہے گی تاکہ کیشئر فوری 1-Enter سے بل پرنٹ کر سکے۔')}
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={posConfig.autoFillPaidAmountRetail}
                        onChange={e => updatePosConfig({ autoFillPaidAmountRetail: e.target.checked })}
                        className="w-5 h-5 rounded-lg text-emerald-600 focus:ring-emerald-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* ========================================================= */}
              {/* SUB-TAB 2: WHOLESALE & AGENCY BOOKING SETTINGS            */}
              {/* ========================================================= */}
              {posSubTab === 'wholesale' && (
                <div className="space-y-6 animate-in fade-in duration-200">
                  {/* Mode Banner */}
                  <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 animate-pulse" />
                      <span className="font-extrabold text-indigo-800 dark:text-indigo-300">
                        📦 Wholesale & Agency Booking Settings (ہول سیل ڈسٹری بیوشن و ایجنسی ترتیبات)
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400 font-bold">
                      Distribution & Khata
                    </span>
                  </div>

                  {/* Card 1: Wholesale Cart Columns Toggles */}
                  <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                    <h3 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <LayoutGrid className="w-4 h-4 text-indigo-500" />
                      <span>Wholesale Cart Table Columns (ہول سیل بلنگ ٹیبل کالمز)</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tr4('Choose which columns appear in Agency / Wholesale mode. Highlighting Trade Price (TP) and batch number is a priority in agency booking.', 'کنٹرول کریں کہ ایجنسی و ہول سیل موڈ میں کون سے کالمز نظر آئیں۔ ایجنسی بکنگ میں ٹی پی (Trade Price) اور بیچ نمبر نمایاں کرنا لازمی ترجیح ہے۔')}
                    </p>

                    <div className="space-y-3 pt-2">
                      {/* Wholesale TP Column Toggle */}
                      <label className="flex items-start justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 cursor-pointer hover:border-indigo-500/50 transition-all">
                        <div>
                          <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                            <span>Trade Price % / TP Rate (ٹی پی فیصد و ریٹ کالم)</span>
                            {(posConfig.wholesaleShowTpColumn ?? true) ? (
                              <span className="px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-[10px] font-black">ON</span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">HIDDEN</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {tr4('Highlight the TP % and TP Rate columns next to medicines in wholesale billing.', 'ہول سیل بلنگ میں ادویات کے سامنے ٹی پی فیصد (TP %) اور ٹی پی ریٹ کالم نمایاں کریں۔')}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={posConfig.wholesaleShowTpColumn ?? true}
                          onChange={e => updatePosConfig({ wholesaleShowTpColumn: e.target.checked })}
                          className="w-5 h-5 rounded-lg text-indigo-600 focus:ring-indigo-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                        />
                      </label>

                      {/* Wholesale Discount % Column Toggle */}
                      <label className="flex items-start justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 cursor-pointer hover:border-indigo-500/50 transition-all">
                        <div>
                          <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                            <span>Item Discount % (ہر دوا کے سامنے ڈسکاؤنٹ % کالم)</span>
                            {(posConfig.wholesaleShowDiscountColumn ?? true) ? (
                              <span className="px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-[10px] font-black">ON</span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">HIDDEN</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {tr4('Allow entering a separate additional discount per item in wholesale and agency booking.', 'ہول سیل اور ایجنسی بکنگ میں ہر آئٹم پر الگ اضافی رعایت درج کرنے کی اجازت دیں۔')}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={posConfig.wholesaleShowDiscountColumn ?? true}
                          onChange={e => updatePosConfig({ wholesaleShowDiscountColumn: e.target.checked })}
                          className="w-5 h-5 rounded-lg text-indigo-600 focus:ring-indigo-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                        />
                      </label>

                      {/* Wholesale Batch Column Toggle */}
                      <label className="flex items-start justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 cursor-pointer hover:border-indigo-500/50 transition-all">
                        <div>
                          <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                            <span>Batch Number (بیچ نمبر کالم)</span>
                            {(posConfig.wholesaleShowBatchColumn ?? true) ? (
                              <span className="px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-[10px] font-black">ON</span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">HIDDEN</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {tr4('Always show batch number and expiry on wholesale delivery challans and bills.', 'ہول سیل ڈلیوری چالان اور بل میں بیچ نمبر اور ایکسپائری کی ترسیل لازمی دکھائیں۔')}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={posConfig.wholesaleShowBatchColumn ?? true}
                          onChange={e => updatePosConfig({ wholesaleShowBatchColumn: e.target.checked })}
                          className="w-5 h-5 rounded-lg text-indigo-600 focus:ring-indigo-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                        />
                      </label>

                      {/* Wholesale Unit Selector Column Toggle */}
                      <label className="flex items-start justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 cursor-pointer hover:border-indigo-500/50 transition-all">
                        <div>
                          <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                            <span>Unit Selector (یونٹ ڈراپ ڈاؤن: ڈبہ / کارٹن / سٹرپ)</span>
                            {(posConfig.wholesaleShowUnitColumn ?? true) ? (
                              <span className="px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-[10px] font-black">ON</span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">HIDDEN</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {tr4('Show the carton / packing unit selector in the wholesale cart.', 'ہول سیل کارٹ میں کارٹن و پیکنگ یونٹ تبدیل کرنے کی سہولت دکھائیں۔')}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={posConfig.wholesaleShowUnitColumn ?? true}
                          onChange={e => updatePosConfig({ wholesaleShowUnitColumn: e.target.checked })}
                          className="w-5 h-5 rounded-lg text-indigo-600 focus:ring-indigo-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                        />
                      </label>

                      {/* Wholesale Shelf Location Badge Toggle */}
                      <label className="flex items-start justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 cursor-pointer hover:border-indigo-500/50 transition-all">
                        <div>
                          <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                            <span>Warehouse Shelf / Rack Badge (گودام ریک و الماری 📍)</span>
                            {(posConfig.wholesaleShowShelfLocation ?? true) ? (
                              <span className="px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-[10px] font-black">ON</span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">HIDDEN</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {tr4('Highlight the warehouse / distribution rack location with the medicine.', 'دوا کے ساتھ گودام یا ڈسٹری بیوشن ریک کا مقام نمایاں کریں۔')}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={posConfig.wholesaleShowShelfLocation ?? true}
                          onChange={e => updatePosConfig({ wholesaleShowShelfLocation: e.target.checked })}
                          className="w-5 h-5 rounded-lg text-indigo-600 focus:ring-indigo-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                        />
                      </label>

                      {/* Wholesale Purchase Price (Cost) & Eye Peek Toggle */}
                      <label className="flex items-start justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 cursor-pointer hover:border-indigo-500/50 transition-all">
                        <div>
                          <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                            <span>Purchase Price & Eye Peek (خریداری قیمت و آئی آئیکون 👁️)</span>
                            {(posConfig.wholesaleShowPurchasePriceColumn ?? true) ? (
                              <span className="px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-[10px] font-black">ON</span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">HIDDEN</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {tr4('The actual purchase price stays hidden (••••••) in wholesale and agency booking; press the eye icon (👁️) to view purchase cost and profit.', 'ہول سیل و ایجنسی بکنگ میں ہر دوا کی اصل خریداری قیمت چھپی ہوئی (••••••) رہے گی، آئی آئیکون (👁️) دبا کر خریداری لاگت و منافع دیکھا جا سکے گا۔')}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={posConfig.wholesaleShowPurchasePriceColumn ?? true}
                          onChange={e => updatePosConfig({ wholesaleShowPurchasePriceColumn: e.target.checked })}
                          className="w-5 h-5 rounded-lg text-indigo-600 focus:ring-indigo-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Card 2: Wholesale Admin Maximum Discount Cap */}
                  <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                    <h3 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <Shield className="w-4 h-4 text-amber-500" />
                      <span>Wholesale Discount Cap & Authorization (ہول سیل رعایت کی آخری حد)</span>
                    </h3>

                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Agency / Wholesale Max Allowed Discount Cap % (ہول سیل بل رعایت کی آخری حد %):
                        </label>
                        <div className="flex items-center gap-3">
                          <div className="relative w-36">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.5"
                              value={posConfig.wholesaleMaxDiscountAllowedPercent ?? 10}
                              onChange={e => updatePosConfig({ wholesaleMaxDiscountAllowedPercent: Math.max(0, Math.min(100, parseFloat(e.target.value) || 0)) })}
                              className="w-full py-2 px-3 pe-8 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-end"
                            />
                            <span className="absolute inset-y-0 end-0 flex items-center pe-3 pointer-events-none font-bold text-xs text-slate-400">%</span>
                          </div>
                          <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                            {tr4(`Discount up to ${posConfig.wholesaleMaxDiscountAllowedPercent ?? 10}% allowed`, `${posConfig.wholesaleMaxDiscountAllowedPercent ?? 10}% تک رعایت کی اجازت ہے`)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                          {tr4('During wholesale booking or agency delivery, the cashier or booking agent cannot apply a discount above this cap on the bill.', 'ہول سیل بکنگ یا ایجنسی ڈلیوری کے دوران کیشئر یا بکنگ ایجنٹ اس حد سے زیادہ رعایت بل پر لاگو نہیں کر سکتا۔')}
                        </p>
                      </div>

                      <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-300 text-xs space-y-1">
                        <div className="font-bold flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>Wholesale Zero-Default Rule (ہول سیل میں بھی بنیادی رعایت 0% رہے گی):</span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                          {tr4(`Even when a percentage is set in the pricing rule, billing starts at 0% default discount so no discount goes by mistake; the booking agent may give a discount only when needed, up to the admin-set cap (${posConfig.wholesaleMaxDiscountAllowedPercent ?? 10}%).`, `پرائسنگ رول میں فیصد سیٹ ہونے کے باوجود بل بناتے وقت ڈیفالٹ ڈسکاؤنٹ 0% ہی کھلے گا تاکہ غلطی سے رعایت نہ جائے، بکنگ ایجنٹ صرف ضرورت کے وقت ایڈمن کی مقرر کردہ حد (${posConfig.wholesaleMaxDiscountAllowedPercent ?? 10}%) تک رعایت دے سکتا ہے۔`)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Card 3: ONLY Wholesale Paid Amount Auto-Refill */}
                  <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-indigo-500/30 dark:border-indigo-500/20 shadow-sm space-y-3">
                    <h3 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <DollarSign className="w-4 h-4 text-indigo-500" />
                      <span>Wholesale Cash Paid Auto-Refill (ہول سیل کیش آٹو ری فِل)</span>
                    </h3>

                    <label className="flex items-start justify-between p-3.5 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800/40 cursor-pointer hover:border-indigo-500 transition-all">
                      <div>
                        <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                          <span>Auto-refill Paid Amount in Wholesale & Agency Mode</span>
                          {posConfig.autoFillPaidAmountWholesale ? (
                            <span className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-black">ENABLED</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">DISABLED</span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                          {tr4('Wholesale agency bills are usually issued on credit (Khata), so this option stays Off by default and the amount is not auto-filled. Enable it if you want cash to auto-fill in wholesale mode too.', 'ہول سیل ایجنسی بکنگ میں بل عموماً ادھار (Khata / Credit) پر جاری ہوتے ہیں، اس لیے یہ آپشن بنیادی طور پر بند (Off) رکھا جاتا ہے تاکہ رقم خود بخود نہ بھرے۔ اگر آپ چاہتے ہیں کہ ہول سیل موڈ میں بھی نقد رقم خود بخود فل ہو تو اسے آن (Enable) کریں۔')}
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={posConfig.autoFillPaidAmountWholesale}
                        onChange={e => updatePosConfig({ autoFillPaidAmountWholesale: e.target.checked })}
                        className="w-5 h-5 rounded-lg text-indigo-600 focus:ring-indigo-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                      />
                    </label>
                  </div>

                  {/* Card 4: Wholesale Free Bonus Scheme (10+1, 20+2 Free Medicines) */}
                  <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-amber-500/30 dark:border-amber-500/20 shadow-sm space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                        <Gift className="w-4 h-4 text-amber-500" />
                        <span>Free Bonus Scheme (مفت بونس ادویات اسکیم e.g. 10+1, 20+2)</span>
                      </h3>
                      {(posConfig.wholesaleEnableBonusScheme ?? true) ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-[10px] font-black">
                          ACTIVE / فعال
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">
                          DISABLED / بند
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {tr4('Policy for free bonus medicines on bulk sales in wholesale and agency billing (e.g. 10 packs + 1 free). The customer is not charged for bonus units, but all units including bonus are deducted from stock automatically.', 'ہول سیل اور ایجنسی بلنگ میں بلک مال کی فروخت پر مفت بونس ادویات (مثلاً 10 پیک کے ساتھ 1 مفت) دینے کی پالیسی۔ کسٹمر کو بونس کا کوئی چارج نہیں کیا جاتا، لیکن اسٹاک سے بونس سمیت تمام یونٹس خود بخود کم ہوتے ہیں۔')}
                    </p>

                    <div className="space-y-3 pt-1">
                      {/* Master Switch */}
                      <label className="flex items-start justify-between p-3.5 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 cursor-pointer hover:border-amber-500 transition-all">
                        <div>
                          <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                            <span>Enable Free Bonus Scheme (بونس اسکیم آن رکھیں)</span>
                            {(posConfig.wholesaleEnableBonusScheme ?? true) ? (
                              <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-600 dark:text-amber-400 text-[10px] font-black">ON</span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">OFF</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            {tr4('If you do not want to give bonus units and only want percentage discount, turn this Off.', 'اگر آپ بونس نہیں دینا چاہتے بلکہ صرف فیصد ڈسکاؤنٹ دینا چاہتے ہیں، تو اسے بند (Off) کر دیں۔')}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={posConfig.wholesaleEnableBonusScheme ?? true}
                          onChange={e => updatePosConfig({ wholesaleEnableBonusScheme: e.target.checked })}
                          className="w-5 h-5 rounded-lg text-amber-600 focus:ring-amber-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                        />
                      </label>

                      {/* Show Bonus Column in Cart */}
                      {(posConfig.wholesaleEnableBonusScheme ?? true) && (
                        <label className="flex items-start justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 cursor-pointer hover:border-amber-500/50 transition-all">
                          <div>
                            <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                              <span>Show Bonus Column in Cart (کارٹ میں بونس کالم دکھائیں)</span>
                              {(posConfig.wholesaleShowBonusColumn ?? true) ? (
                                <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-600 dark:text-amber-400 text-[10px] font-black">SHOWN</span>
                              ) : (
                                <span className="px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-black">HIDDEN</span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                              {tr4('Show the Bonus (free) column in the wholesale POS table so free pack quantities can be entered while billing.', 'ہول سیل پی او ایس ٹیبل میں \'Bonus (بونس / مفت)\' کالم دکھائیں تاکہ بل بناتے ہوئے مفت ڈبوں کی تعداد درج کی جا سکے۔')}
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={posConfig.wholesaleShowBonusColumn ?? true}
                            onChange={e => updatePosConfig({ wholesaleShowBonusColumn: e.target.checked })}
                            className="w-5 h-5 rounded-lg text-amber-600 focus:ring-amber-500 focus:ring-offset-slate-900 cursor-pointer mt-0.5"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Live Interactive POS Table Preview */}
            <div className="lg:col-span-6 space-y-4">
              <div className="preserve-dark p-5 rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl space-y-4 lg:sticky lg:top-24">
                <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${posSubTab === 'retail' ? 'bg-emerald-500 animate-pulse' : 'bg-indigo-500 animate-pulse'}`} />
                    <h4 className="font-black text-xs text-white uppercase tracking-wider">
                      {posSubTab === 'retail'
                        ? '⚡ Retail POS Table Preview (سادہ میڈیکل اسٹور کاؤنٹر پرویو)'
                        : '📦 Wholesale Agency Table Preview (ہول سیل بکنگ پرویو)'}
                    </h4>
                  </div>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                    posSubTab === 'retail'
                      ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                      : 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20'
                  }`}>
                    {posSubTab === 'retail' ? 'Retail View' : 'Wholesale View'}
                  </span>
                </div>

                <div className="overflow-x-auto custom-scrollbar">
                  <table className="w-full min-w-[520px] text-xs text-start">
                    <thead className="text-slate-400 border-b border-slate-800 text-[11px]">
                      <tr>
                        <th className="pb-2 text-start font-bold ps-2">Product Description</th>
                        {(posSubTab === 'retail' ? (posConfig.showBatchColumn !== false) : (posConfig.wholesaleShowBatchColumn !== false)) && (
                          <th className="pb-2 text-start font-bold">Batch</th>
                        )}
                        {(posSubTab === 'retail' ? (posConfig.showUnitColumn !== false) : (posConfig.wholesaleShowUnitColumn !== false)) && (
                          <th className="pb-2 text-center font-bold">Unit</th>
                        )}
                        <th className="pb-2 text-center font-bold">Qty</th>
                        {(posSubTab === 'retail' ? posConfig.showTpColumn : (posConfig.wholesaleShowTpColumn ?? true)) && (
                          <th className="pb-2 text-center font-bold text-blue-400">TP %</th>
                        )}
                        {(posSubTab === 'retail' ? posConfig.showDiscountColumn : (posConfig.wholesaleShowDiscountColumn ?? true)) && (
                          <th className="pb-2 text-center font-bold text-emerald-400">Disc %</th>
                        )}
                        {posSubTab === 'wholesale' && (posConfig.wholesaleEnableBonusScheme ?? true) && (posConfig.wholesaleShowBonusColumn ?? true) && (
                          <th className="pb-2 text-center font-bold text-amber-400">Bonus</th>
                        )}
                        {(posSubTab === 'retail' ? (posConfig.showPurchasePriceColumn !== false) : (posConfig.wholesaleShowPurchasePriceColumn ?? true)) && (
                          <th className="pb-2 text-center font-bold text-indigo-400">Cost 👁️</th>
                        )}
                        <th className="pb-2 text-end font-bold pe-2">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-[11px]">
                      <tr>
                        <td className="py-2.5 ps-2 pe-3">
                          <div className="font-bold text-white">Panadol Extra Tablets</div>
                          <div className="text-[10px] text-slate-400 font-mono">Paracetamol + Caffeine</div>
                          {(posSubTab === 'retail' ? (posConfig.showShelfLocation !== false) : (posConfig.wholesaleShowShelfLocation !== false)) && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded bg-amber-500/15 border border-amber-500/30 text-amber-400 text-[9px] font-mono whitespace-nowrap">
                              📍 Rack A-02
                            </span>
                          )}
                        </td>
                        {(posSubTab === 'retail' ? (posConfig.showBatchColumn !== false) : (posConfig.wholesaleShowBatchColumn !== false)) && (
                          <td className="py-2.5 px-2 font-mono text-slate-300 whitespace-nowrap">
                            <div>PN-9012</div>
                            <span className="text-[9px] text-emerald-400 font-bold">FEFO (12/28)</span>
                          </td>
                        )}
                        {(posSubTab === 'retail' ? (posConfig.showUnitColumn !== false) : (posConfig.wholesaleShowUnitColumn !== false)) && (
                          <td className="py-2.5 text-center font-bold text-slate-300">
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px]">
                              {posSubTab === 'retail' ? 'Pack' : 'Carton'}
                            </span>
                          </td>
                        )}
                        <td className="py-2.5 text-center font-mono font-bold text-white">
                          <span className="px-2 py-1 rounded bg-slate-800 border border-slate-700">10</span>
                        </td>
                        {(posSubTab === 'retail' ? posConfig.showTpColumn : (posConfig.wholesaleShowTpColumn ?? true)) && (
                          <td className="py-2.5 text-center font-mono">
                            <span className="px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 font-bold">15.0%</span>
                            <div className="text-[9px] text-slate-400 mt-0.5">{formatMoney(467.5, settings)}</div>
                          </td>
                        )}
                        {(posSubTab === 'retail' ? posConfig.showDiscountColumn : (posConfig.wholesaleShowDiscountColumn ?? true)) && (
                          <td className="py-2.5 text-center font-mono font-bold text-emerald-400">
                            <span className="px-2 py-0.5 rounded bg-emerald-500/20">0.0%</span>
                          </td>
                        )}
                        {posSubTab === 'wholesale' && (posConfig.wholesaleEnableBonusScheme ?? true) && (posConfig.wholesaleShowBonusColumn ?? true) && (
                          <td className="py-2.5 text-center font-mono font-bold text-amber-400">
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/30 text-[10px]">
                              +1 Free
                            </span>
                          </td>
                        )}
                        {(posSubTab === 'retail' ? (posConfig.showPurchasePriceColumn !== false) : (posConfig.wholesaleShowPurchasePriceColumn ?? true)) && (
                          <td className="py-2.5 text-center font-mono text-[10px]">
                            <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-bold whitespace-nowrap">👁️ {formatMoney(440, settings)}</span>
                          </td>
                        )}
                        <td className="py-2.5 text-end font-mono font-bold text-emerald-400 pe-2 whitespace-nowrap">
                          {posSubTab === 'retail' ? formatMoney(5500, settings) : formatMoney(4675, settings)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 ps-2 pe-3">
                          <div className="font-bold text-white">Risek 20mg Capsules</div>
                          <div className="text-[10px] text-slate-400 font-mono">Omeprazole</div>
                          {(posSubTab === 'retail' ? (posConfig.showShelfLocation !== false) : (posConfig.wholesaleShowShelfLocation !== false)) && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded bg-amber-500/15 border border-amber-500/30 text-amber-400 text-[9px] font-mono whitespace-nowrap">
                              📍 Rack B-01
                            </span>
                          )}
                        </td>
                        {(posSubTab === 'retail' ? (posConfig.showBatchColumn !== false) : (posConfig.wholesaleShowBatchColumn !== false)) && (
                          <td className="py-2.5 px-2 font-mono text-slate-300 whitespace-nowrap">
                            <div>RK-4421</div>
                            <span className="text-[9px] text-emerald-400 font-bold">FEFO (10/27)</span>
                          </td>
                        )}
                        {(posSubTab === 'retail' ? (posConfig.showUnitColumn !== false) : (posConfig.wholesaleShowUnitColumn !== false)) && (
                          <td className="py-2.5 text-center font-bold text-slate-300">
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px]">Pack</span>
                          </td>
                        )}
                        <td className="py-2.5 text-center font-mono font-bold text-white">
                          <span className="px-2 py-1 rounded bg-slate-800 border border-slate-700">5</span>
                        </td>
                        {(posSubTab === 'retail' ? posConfig.showTpColumn : (posConfig.wholesaleShowTpColumn ?? true)) && (
                          <td className="py-2.5 text-center font-mono">
                            <span className="px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 font-bold">15.0%</span>
                            <div className="text-[9px] text-slate-400 mt-0.5">{formatMoney(323, settings)}</div>
                          </td>
                        )}
                        {(posSubTab === 'retail' ? posConfig.showDiscountColumn : (posConfig.wholesaleShowDiscountColumn ?? true)) && (
                          <td className="py-2.5 text-center font-mono font-bold text-emerald-400">
                            <span className="px-2 py-0.5 rounded bg-emerald-500/20">0.0%</span>
                          </td>
                        )}
                        {posSubTab === 'wholesale' && (posConfig.wholesaleEnableBonusScheme ?? true) && (posConfig.wholesaleShowBonusColumn ?? true) && (
                          <td className="py-2.5 text-center font-mono font-bold text-slate-400 text-[10px]">
                            0
                          </td>
                        )}
                        {(posSubTab === 'retail' ? (posConfig.showPurchasePriceColumn !== false) : (posConfig.wholesaleShowPurchasePriceColumn ?? true)) && (
                          <td className="py-2.5 text-center font-mono text-[10px]">
                            <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-bold whitespace-nowrap">👁️ {formatMoney(305, settings)}</span>
                          </td>
                        )}
                        <td className="py-2.5 text-end font-mono font-bold text-emerald-400 pe-2 whitespace-nowrap">
                          {posSubTab === 'retail' ? formatMoney(1900, settings) : formatMoney(1615, settings)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Simulated Invoice Breakdown Card */}
                <div className="p-3.5 rounded-2xl bg-slate-800/80 border border-slate-700/80 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-400 text-[11px]">
                    <span>Retail MRP (پرچون قیمت):</span>
                    <span className="font-mono text-slate-300 font-bold">{formatMoney(7400, settings)}</span>
                  </div>

                  {posSubTab === 'wholesale' && (
                    <>
                      <div className="flex justify-between text-blue-400 text-[11px]">
                        <span>TP Margin (ٹی پی مارجن ~15%):</span>
                        <span className="font-mono font-bold">-{formatMoney(1110, settings)}</span>
                      </div>
                      <div className="flex justify-between text-slate-300 font-bold border-t border-slate-700 pt-1">
                        <span>Gross TP Subtotal (مجموعی ٹی پی):</span>
                        <span className="font-mono text-white">{formatMoney(6290, settings)}</span>
                      </div>
                    </>
                  )}

                  <div className="flex justify-between items-center text-slate-400 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <span>Invoice Discount % (بل رعایت):</span>
                      <span className="text-[9px] font-mono text-amber-400 bg-amber-500/10 px-1 py-0.2 rounded border border-amber-500/20">
                        Admin Max: {posSubTab === 'retail' ? posConfig.maxDiscountAllowedPercent : (posConfig.wholesaleMaxDiscountAllowedPercent ?? 10)}%
                      </span>
                    </div>
                    <span className="font-mono text-emerald-400 font-bold">-{formatMoney(0, settings)} (Default 0%)</span>
                  </div>

                  <div className="pt-2 border-t border-slate-700 flex justify-between items-baseline">
                    <span className="text-xs font-black text-white">Net Payable:</span>
                    <span className={`text-lg font-black font-mono ${posSubTab === 'retail' ? 'text-emerald-400' : 'text-indigo-400'}`}>
                      {posSubTab === 'retail' ? formatMoney(7400, settings) : formatMoney(6290, settings)}
                    </span>
                  </div>

                  {/* Cash Paid Status Indicator */}
                  <div className="pt-2 border-t border-slate-700/60 flex justify-between items-center text-[11px]">
                    <span className="text-slate-400 font-medium">Cash Paid Status (وصول شدہ کیش):</span>
                    {posSubTab === 'retail' ? (
                      posConfig.autoFillPaidAmountRetail ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-bold font-mono">
                          {formatMoney(7400, settings)} (Auto-filled)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-slate-700 text-slate-400 font-bold font-mono">
                          {formatMoney(0, settings)} (Manual entry)
                        </span>
                      )
                    ) : (
                      posConfig.autoFillPaidAmountWholesale ? (
                        <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-400 font-bold font-mono">
                          {formatMoney(6290, settings)} (Auto-refilled)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-slate-700 text-slate-400 font-bold font-mono">
                          {formatMoney(0, settings)} (Khata / Credit Account)
                        </span>
                      )
                    )}
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => handleSave()}
                    className={`w-full py-2.5 rounded-xl text-slate-950 font-black text-xs shadow-lg flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      posSubTab === 'retail'
                        ? 'bg-emerald-500 hover:bg-emerald-400 shadow-emerald-500/20'
                        : 'bg-indigo-400 hover:bg-indigo-300 shadow-indigo-500/20'
                    }`}
                  >
                    <Save className="w-4 h-4 stroke-[2.5]" />
                    <span>
                      {posSubTab === 'retail'
                        ? 'Save Retail POS Settings (ریٹیل ترتیبات محفوظ کریں)'
                        : 'Save Wholesale POS Settings (ہول سیل ترتیبات محفوظ کریں)'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 0.5: WHATSAPP & SMS MESSAGE TEMPLATE DESIGNER                         */}
      {/* ========================================================================= */}
      {activeTab === 'whatsapp_sms' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Header Banner */}
          <div className="p-4 rounded-3xl bg-emerald-500/10 border border-emerald-500/25 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-2xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-black">
                <MessageSquare className="w-5 h-5" />
              </span>
              <div>
                <h3 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <span>Automated WhatsApp & SMS Message Customizer</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-mono text-[10px] font-bold">
                    Direct Send
                  </span>
                </h3>
                <p className="text-slate-500 dark:text-slate-400 text-xs">
                  {tr4('Design the WhatsApp and SMS message templates sent directly to Customers and Doctors from Sales History and POS.', 'گاہک (Customer) اور ڈاکٹر (Doctor) کو سیلز ہسٹری اور پی او ایس سے براہ راست بھیجے جانے والے واٹس ایپ اور ایس ایم ایس پیغامات کے ٹیمپلیٹ ڈیزائن کریں۔')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleSave()}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/20 flex items-center gap-2 transition-all cursor-pointer"
            >
              <Save className="w-4 h-4 stroke-[2.5]" />
              <span>Save Templates (محفوظ کریں)</span>
            </button>
          </div>

          {/* WhatsApp Cloud API (Meta) — direct sending, admin only */}
          {isSuperAdmin ? (
          <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-emerald-500/30 shadow-sm space-y-4" data-testid="whatsapp-alerts-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h4 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <Send className="w-4 h-4 text-emerald-600" />
                  {tr4('WhatsApp Alerts (Cloud API)', 'واٹس ایپ الرٹس (کلاؤڈ API)')}
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isWhatsAppCloudReady(settings) ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30' : 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border border-slate-500/30'}`}>
                    {isWhatsAppCloudReady(settings) ? tr4('Ready', 'تیار ہے') : tr4('Not configured', 'سیٹ نہیں ہے')}
                  </span>
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {tr4('Send refill reminders and alerts directly through Meta WhatsApp — no manual wa.me taps. Template messages deliver anytime; plain text only inside the 24h window after the customer replies.', 'ریفِل یاددہانی اور الرٹس براہ راست Meta WhatsApp سے بھیجیں۔ ٹیمپلیٹ پیغام ہر وقت پہنچتا ہے؛ عام ٹیکسٹ صرف گاہک کے جواب کے بعد 24 گھنٹے کے اندر۔')}
                  {' '}(Meta se token bana kar yahan lagayen — phir refill reminder khud-ba-khud jayega.)
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings.waAlertsEnabled)}
                  onChange={e => setSettings(prev => ({ ...prev, waAlertsEnabled: e.target.checked }))}
                  className="w-4 h-4 accent-emerald-600"
                />
                {tr4('Enable WhatsApp sending', 'واٹس ایپ بھیجنا آن کریں')} (WhatsApp on karen)
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">{tr4('Phone Number ID', 'فون نمبر ID')}</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={settings.waPhoneNumberId || ''}
                  onChange={e => setSettings(prev => ({ ...prev, waPhoneNumberId: e.target.value }))}
                  placeholder="1556184207572600"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <p className="text-[10px] text-slate-400 mt-1">Meta app → WhatsApp → API Setup se milega.</p>
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">{tr4('Access Token (system user)', 'ایکسیس ٹوکن')}</label>
                <input
                  type="password"
                  autoComplete="off"
                  value={waTokenInput}
                  onChange={e => setWaTokenInput(e.target.value)}
                  placeholder={settings.waAccessToken ? tr4('Token saved ✓ — leave blank to keep', 'ٹوکن محفوظ ہے ✓ — خالی چھوڑیں تو وہی رہے گا') : tr4('Paste Meta access token', 'Meta ٹوکن یہاں paste کریں')}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  {settings.waAccessToken ? 'Token saved ✓ — naya lagana ho to paste karen, warna khali chhor dein.' : 'Business Settings → System Users → Generate token (whatsapp_business_messaging + management).'}
                </p>
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">{tr4('Template name', 'ٹیمپلیٹ کا نام')}</label>
                <input
                  type="text"
                  value={settings.waTemplateName || ''}
                  onChange={e => setSettings(prev => ({ ...prev, waTemplateName: e.target.value }))}
                  placeholder="hello_world"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <p className="text-[10px] text-slate-400 mt-1">Test ke liye hello_world; asal reminder ke liye Meta-approved template ka naam.</p>
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">{tr4('Template language', 'ٹیمپلیٹ زبان')}</label>
                <input
                  type="text"
                  value={settings.waTemplateLang || 'en_US'}
                  onChange={e => setSettings(prev => ({ ...prev, waTemplateLang: e.target.value }))}
                  placeholder="en_US"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">{tr4('Refill reminder template', 'ریفِل ریمائنڈر ٹیمپلیٹ')}</label>
                <input
                  type="text"
                  data-testid="wa-tpl-medicine-refill"
                  value={settings.waTplMedicineRefill ?? 'medicine_refill'}
                  onChange={e => setSettings(prev => ({ ...prev, waTplMedicineRefill: e.target.value }))}
                  placeholder="medicine_refill"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <p className="text-[10px] text-slate-400 mt-1">Refill reminder ke liye Meta-approved template. Khali chhoda to upar wala Template name use hoga. (Variables: naam, pharmacy, dawai, tareekh.)</p>
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">{tr4('Order ready template', 'آرڈر تیار ٹیمپلیٹ')}</label>
                <input
                  type="text"
                  data-testid="wa-tpl-order-ready"
                  value={settings.waTplOrderReady ?? 'order_ready'}
                  onChange={e => setSettings(prev => ({ ...prev, waTplOrderReady: e.target.value }))}
                  placeholder="order_ready"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <p className="text-[10px] text-slate-400 mt-1">Order tayyar/dispatch par bhejne ke liye. Khali chhoda to upar wala Template name use hoga. (Variables: naam, order number, pharmacy.)</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => handleSave()} className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/20 flex items-center gap-2 transition-all cursor-pointer">
                <Save className="w-4 h-4 stroke-[2.5]" />
                <span>{tr4('Save WhatsApp Settings', 'واٹس ایپ سیٹنگز محفوظ کریں')}</span>
              </button>
              {settings.waAccessToken && (
                <button type="button" onClick={handleWaRemoveToken} className="px-3 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-300 font-bold text-xs hover:bg-rose-500/10 transition-all cursor-pointer">
                  {tr4('Remove token', 'ٹوکن ہٹائیں')}
                </button>
              )}
            </div>

            {/* Test send */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <h5 className="font-black text-xs text-slate-800 dark:text-slate-100">{tr4('Send test message', 'ٹیسٹ پیغام بھیجیں')} (Test bhejen)</h5>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <input
                  type="tel"
                  value={waTestTo}
                  onChange={e => setWaTestTo(e.target.value)}
                  placeholder="03001234567"
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <input
                  type="text"
                  value={waTestMsg}
                  onChange={e => setWaTestMsg(e.target.value)}
                  placeholder={tr4('Test message text', 'ٹیسٹ پیغام')}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button type="button" onClick={handleWaTestSend} disabled={waSending} className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black text-xs flex items-center justify-center gap-2 transition-all cursor-pointer">
                  <Send className="w-4 h-4" />
                  <span>{waSending ? tr4('Sending…', 'بھیج رہے ہیں…') : tr4('Send test', 'ٹیسٹ بھیجیں')}</span>
                </button>
              </div>
              {waTestResult && (
                <div className={`p-3 rounded-xl border text-[11px] font-mono ${waTestResult.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200' : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200'}`}>
                  <div>status: {waTestResult.ok ? 'sent' : 'failed'} · provider: {waTestResult.provider} · to: {waTestResult.to || '—'}</div>
                  {waTestResult.messageId && <div className="break-all">messageId: {waTestResult.messageId}</div>}
                  {waTestResult.error && <div className="break-words">error: {waTestResult.error}</div>}
                </div>
              )}
            </div>

            {/* Message log */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <h5 className="font-black text-xs text-slate-800 dark:text-slate-100 mb-2">{tr4('Message log', 'پیغام لاگ')} (Message log — har koshish ka record)</h5>
              {waLog.length === 0 ? (
                <p className="text-[11px] text-slate-400">{tr4('No WhatsApp messages attempted yet.', 'ابھی کوئی پیغام نہیں بھیجا گیا۔')}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px]">
                    <thead>
                      <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-1.5 pe-3 font-black uppercase">Time</th>
                        <th className="py-1.5 pe-3 font-black uppercase">To</th>
                        <th className="py-1.5 pe-3 font-black uppercase">Provider</th>
                        <th className="py-1.5 pe-3 font-black uppercase">Template</th>
                        <th className="py-1.5 pe-3 font-black uppercase">Kind</th>
                        <th className="py-1.5 pe-3 font-black uppercase">Status</th>
                        <th className="py-1.5 font-black uppercase">Error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {waLog.slice(0, 20).map(entry => (
                        <tr key={entry.id} className="border-b border-slate-100 dark:border-slate-800/60 text-slate-700 dark:text-slate-200">
                          <td className="py-1.5 pe-3 whitespace-nowrap">{new Date(entry.at).toLocaleString()}</td>
                          <td className="py-1.5 pe-3 font-mono">{entry.to || '—'}</td>
                          <td className="py-1.5 pe-3">{entry.provider}</td>
                          <td className="py-1.5 pe-3 font-mono">{entry.template || 'text'}</td>
                          <td className="py-1.5 pe-3">{entry.kind}</td>
                          <td className="py-1.5 pe-3"><span className={`px-1.5 py-0.5 rounded-full font-bold ${entry.status === 'sent' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'}`}>{entry.status}</span></td>
                          <td className="py-1.5 break-words">{entry.error || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
          ) : (
          <div className="p-4 rounded-3xl bg-slate-500/10 border border-slate-500/25 text-xs text-slate-600 dark:text-slate-300">
            {tr4('WhatsApp Alerts (Cloud API) settings are admin-only. Sign in as Admin to configure Meta WhatsApp sending.', 'واٹس ایپ الرٹس کی سیٹنگز صرف ایڈمن کے لیے ہیں۔')}
          </div>
          )}

          {/* Sub-Tabs: 4 Message Types */}
          <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold">
            <button
              type="button"
              onClick={() => setMsgSubTab('customer_wa')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all cursor-pointer ${
                msgSubTab === 'customer_wa'
                  ? 'bg-emerald-500 text-slate-950 font-black shadow'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>💬 Customer WhatsApp (گاہک واٹس ایپ)</span>
            </button>

            <button
              type="button"
              onClick={() => setMsgSubTab('doctor_wa')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all cursor-pointer ${
                msgSubTab === 'doctor_wa'
                  ? 'bg-cyan-500 text-slate-950 font-black shadow'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>👨‍⚕️ Doctor WhatsApp (ڈاکٹر نسخہ رپورٹ)</span>
            </button>

            <button
              type="button"
              onClick={() => setMsgSubTab('customer_sms')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all cursor-pointer ${
                msgSubTab === 'customer_sms'
                  ? 'bg-indigo-600 text-white font-black shadow'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>📱 Customer SMS (کسٹمر ایس ایم ایس)</span>
            </button>

            <button
              type="button"
              onClick={() => setMsgSubTab('doctor_sms')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition-all cursor-pointer ${
                msgSubTab === 'doctor_sms'
                  ? 'bg-purple-600 text-white font-black shadow'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>🏥 Doctor SMS (ڈاکٹر الرٹ)</span>
            </button>
          </div>

          {/* 2-Column Editor + Live Simulator Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Template Editor & Dynamic Tags (7 cols) */}
            <div className="lg:col-span-7 space-y-4">
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <h4 className="font-black text-sm text-slate-900 dark:text-white">
                      {msgSubTab === 'customer_wa' && '💬 Customer WhatsApp Bill Template'}
                      {msgSubTab === 'doctor_wa' && '👨‍⚕️ Doctor Prescription WhatsApp Template'}
                      {msgSubTab === 'customer_sms' && '📱 Customer SMS Text Template'}
                      {msgSubTab === 'doctor_sms' && '🏥 Doctor Notification SMS Template'}
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Edit text below and click dynamic placeholder tags to insert live invoice details.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (msgSubTab === 'customer_wa') {
                        setSettings(prev => ({ ...prev, customerWhatsappTemplate: DEFAULT_CUSTOMER_WA }));
                      } else if (msgSubTab === 'doctor_wa') {
                        setSettings(prev => ({ ...prev, doctorWhatsappTemplate: DEFAULT_DOCTOR_WA }));
                      } else if (msgSubTab === 'customer_sms') {
                        setSettings(prev => ({ ...prev, customerSmsTemplate: DEFAULT_CUSTOMER_SMS }));
                      } else {
                        setSettings(prev => ({ ...prev, doctorSmsTemplate: DEFAULT_DOCTOR_SMS }));
                      }
                    }}
                    className="flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold transition-all cursor-pointer"
                    title="Reset to default format"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Reset Default (اصل بحال کریں)</span>
                  </button>
                </div>

                {/* Editor Textarea */}
                <div className="space-y-2">
                  <textarea
                    rows={12}
                    value={
                      msgSubTab === 'customer_wa'
                        ? (settings.customerWhatsappTemplate ?? DEFAULT_CUSTOMER_WA)
                        : msgSubTab === 'doctor_wa'
                        ? (settings.doctorWhatsappTemplate ?? DEFAULT_DOCTOR_WA)
                        : msgSubTab === 'customer_sms'
                        ? (settings.customerSmsTemplate ?? DEFAULT_CUSTOMER_SMS)
                        : (settings.doctorSmsTemplate ?? DEFAULT_DOCTOR_SMS)
                    }
                    onChange={e => {
                      const val = e.target.value;
                      if (msgSubTab === 'customer_wa') {
                        setSettings(prev => ({ ...prev, customerWhatsappTemplate: val }));
                      } else if (msgSubTab === 'doctor_wa') {
                        setSettings(prev => ({ ...prev, doctorWhatsappTemplate: val }));
                      } else if (msgSubTab === 'customer_sms') {
                        setSettings(prev => ({ ...prev, customerSmsTemplate: val }));
                      } else {
                        setSettings(prev => ({ ...prev, doctorSmsTemplate: val }));
                      }
                    }}
                    className="w-full p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-inner"
                    placeholder="Enter message text with placeholders like {customerName}, {itemsList}, {netTotal}..."
                  />
                </div>

                {/* Dynamic Placeholder Variable Tags */}
                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      ⚡ Click any tag to insert into template (میسج میں شامل کرنے کے لیے کلک کریں):
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">12 Variables</span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { tag: '{customerName}', label: '👤 {customerName}', desc: 'Customer Name' },
                      { tag: '{doctorName}', label: '👨‍⚕️ {doctorName}', desc: 'Doctor Name' },
                      { tag: '{pharmacyName}', label: '🏥 {pharmacyName}', desc: 'Pharmacy Name' },
                      { tag: '{invoiceNo}', label: '📄 {invoiceNo}', desc: 'Invoice #' },
                      { tag: '{date}', label: '📅 {date}', desc: 'Date & Time' },
                      { tag: '{branchName}', label: '🏢 {branchName}', desc: 'Branch' },
                      { tag: '{itemsList}', label: '📦 {itemsList}', desc: 'Medicines List' },
                      { tag: '{netTotal}', label: '💵 {netTotal}', desc: 'Net Amount' },
                      { tag: '{paidAmount}', label: '💰 {paidAmount}', desc: 'Paid Cash' },
                      { tag: '{balanceSection}', label: '⚠️ {balanceSection}', desc: 'Balance Due Alert' },
                      { tag: '{phone}', label: '📞 {phone}', desc: 'Store Helpline' },
                      { tag: '{address}', label: '📍 {address}', desc: 'Store Address' }
                    ].map(item => (
                      <button
                        key={item.tag}
                        type="button"
                        onClick={() => {
                          const append = (current: string) => (current ? current + '\n' + item.tag : item.tag);
                          if (msgSubTab === 'customer_wa') {
                            setSettings(prev => ({ ...prev, customerWhatsappTemplate: append(prev.customerWhatsappTemplate ?? DEFAULT_CUSTOMER_WA) }));
                          } else if (msgSubTab === 'doctor_wa') {
                            setSettings(prev => ({ ...prev, doctorWhatsappTemplate: append(prev.doctorWhatsappTemplate ?? DEFAULT_DOCTOR_WA) }));
                          } else if (msgSubTab === 'customer_sms') {
                            setSettings(prev => ({ ...prev, customerSmsTemplate: append(prev.customerSmsTemplate ?? DEFAULT_CUSTOMER_SMS) }));
                          } else {
                            setSettings(prev => ({ ...prev, doctorSmsTemplate: append(prev.doctorSmsTemplate ?? DEFAULT_DOCTOR_SMS) }));
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500/20 text-slate-700 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-300 border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-bold transition-all cursor-pointer"
                        title={`Click to append ${item.tag} (${item.desc})`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => handleSave()}
                    className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <Save className="w-4 h-4 stroke-[2.5]" />
                    <span>Save Message Configuration (ترتیبات محفوظ کریں)</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column: Live Mobile Smartphone Simulator Preview (5 cols) */}
            <div className="lg:col-span-5 space-y-4">
              <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl space-y-3 sticky top-16">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                    <h4 className="font-black text-white uppercase tracking-wider text-[11px]">
                      {msgSubTab.includes('wa') ? 'Live WhatsApp Simulator' : 'Live SMS Simulator'}
                    </h4>
                  </div>
                  <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20 font-bold">
                    Interactive
                  </span>
                </div>

                {/* Mobile Phone Mockup Frame */}
                <div className="rounded-3xl bg-slate-950 border-4 border-slate-800 overflow-hidden shadow-2xl max-w-sm mx-auto">
                  {/* Phone Status Bar */}
                  <div className="bg-slate-900 px-4 py-1.5 flex justify-between items-center text-[10px] text-slate-400 font-mono">
                    <span>9:41 AM</span>
                    <span>📶 4G • 98% 🔋</span>
                  </div>

                  {/* WhatsApp or SMS Header Bar */}
                  {msgSubTab.includes('wa') ? (
                    <div className="bg-[#075E54] text-white p-3 flex items-center gap-2.5 shadow">
                      <div className="w-8 h-8 rounded-full bg-emerald-300 text-emerald-950 flex items-center justify-center font-black text-xs">
                        {msgSubTab === 'doctor_wa' ? '👨‍⚕️' : '👤'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-xs truncate">
                          {msgSubTab === 'doctor_wa' ? 'Dr. Sample Physician (SAMPLE)' : 'Sample Customer (SAMPLE)'}
                        </div>
                        <div className="text-[10px] text-emerald-200 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                          <span>sample preview</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-slate-800 text-white p-3 flex items-center gap-2.5 shadow">
                      <div className="w-8 h-8 rounded-full bg-indigo-500 text-white flex items-center justify-center font-black text-xs">
                        💬
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-xs truncate">
                          {msgSubTab === 'doctor_sms' ? 'Dr. Sample Physician (SAMPLE)' : 'Sample Customer (SAMPLE)'}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {settings.whatsapp || settings.phone || '0300-0000000 (Sample)'}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Chat Content Body */}
                  <div 
                    className={`p-3 min-h-[360px] max-h-[440px] overflow-y-auto custom-scrollbar flex flex-col justify-end ${
                      msgSubTab.includes('wa')
                        ? 'bg-[#E5DDD5] dark:bg-[#0b141a]'
                        : 'bg-slate-900'
                    }`}
                  >
                    {/* Simulated Speech Bubble */}
                    <div 
                      className={`max-w-[92%] self-end rounded-2xl p-3 shadow-md space-y-1.5 text-xs text-start ${
                        msgSubTab.includes('wa')
                          ? 'bg-[#DCF8C6] dark:bg-[#005c4b] text-slate-900 dark:text-white'
                          : 'bg-emerald-600 text-white'
                      }`}
                    >
                      <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed break-words">
                        {renderTemplate(
                          msgSubTab === 'customer_wa'
                            ? (settings.customerWhatsappTemplate ?? DEFAULT_CUSTOMER_WA)
                            : msgSubTab === 'doctor_wa'
                            ? (settings.doctorWhatsappTemplate ?? DEFAULT_DOCTOR_WA)
                            : msgSubTab === 'customer_sms'
                            ? (settings.customerSmsTemplate ?? DEFAULT_CUSTOMER_SMS)
                            : (settings.doctorSmsTemplate ?? DEFAULT_DOCTOR_SMS),
                          {
                            pharmacyName: settings.businessName || 'Your Pharmacy',
                            address: settings.address || 'Store Address',
                            phone: settings.whatsapp || settings.phone || 'Helpline',
                            customerName: 'Sample Customer',
                            doctorName: 'Sample Physician',
                            invoiceNo: 'SAMPLE-WA-001',
                            date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                            branchName: settings.businessName || 'Life Pharmacy',
                            itemsList: `1. *Augmentin 625mg* [B-789] x2 = ${settings.currencySymbol || 'Rs'} 840\n2. *Panadol Extra* [B-102] x1 = ${settings.currencySymbol || 'Rs'} 180\n3. *Nexum 40mg* [B-331] x1 = ${settings.currencySymbol || 'Rs'} 450`,
                            netTotal: '1,470',
                            paidAmount: '1,500',
                            balanceDue: '0',
                            balanceSection: '',
                            drugLicense: realDrugLicense(settings.drugLicenseNo) || 'DSL (not set)',
                            paymentMode: 'CASH'
                          }
                        )}
                      </pre>
                      <div className="flex items-center justify-end gap-1 text-[10px] text-slate-500 dark:text-emerald-200">
                        <span>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        <span>✓✓</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: 80mm / 88mm THERMAL SLIP DESIGNER (WITH LIVE INTERACTIVE PREVIEW)  */}
      {/* ========================================================================= */}
      {activeTab === 'thermal_designer' && (
        <div className="space-y-6">
          {/* 2-Column Responsive Layout: Left = Settings Form, Right = Realistic Live Slip Preview */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            
            {/* Left Column: Form Controls (7 Columns on XL) */}
            <div className="xl:col-span-7 space-y-5 text-xs">
              
              {/* Section 1: Slip Header & Business Identity */}
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <Store className="w-4 h-4 text-emerald-500" />
                  <span>{tr4('Receipt Header & Identity', 'سلپ کا نام اور ہیڈر', 'د رسید سرلیک او پېژندنه', 'رأس الإيصال والهوية')}</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      {tr4('Slip Heading / Title', 'سلپ کا عنوان', 'د رسید سرلیک', 'عنوان الإيصال')}
                    </label>
                    <input
                      type="text"
                      value={thermalConfig.slipTitle}
                      onChange={e => updateThermalConfig({ slipTitle: e.target.value })}
                      placeholder="Purchase Slip"
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      {tr4('Store / Pharmacy Name', 'اسٹور / فارمیسی کا نام', 'د درملتون نوم', 'اسم الصيدلية / المتجر')}
                    </label>
                    <input
                      type="text"
                      value={thermalConfig.pharmacyName}
                      onChange={e => updateThermalConfig({ pharmacyName: e.target.value })}
                      placeholder="Life Pharmacy"
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      {tr4('Store Address', 'برانچ کا پتہ', 'د درملتون پته', 'عنوان الصيدلية')}
                    </label>
                    <input
                      type="text"
                      value={thermalConfig.address}
                      onChange={e => updateThermalConfig({ address: e.target.value })}
                      placeholder="Enter store address (e.g. Main Market)"
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      {tr4('Helpline / Phone', 'رابطہ نمبر / ہیلپ لائن', 'د اړیکې شمېره', 'رقم الهاتف / المساعدة')}
                    </label>
                    <input
                      type="text"
                      value={thermalConfig.phone}
                      onChange={e => updateThermalConfig({ phone: e.target.value })}
                      placeholder="e.g. 0300-1234567"
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      {tr4('POS Machine No', 'پی او ایس مشین نمبر', 'د POS ماشین شمېره', 'رقم جهاز POS')}
                    </label>
                    <input
                      type="text"
                      value={thermalConfig.posNumber}
                      onChange={e => updateThermalConfig({ posNumber: e.target.value })}
                      placeholder="POS-01"
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      {tr4('NTN Number', 'این ٹی این نمبر', 'د NTN شمېره', 'الرقم الضريبي NTN')}
                    </label>
                    <input
                      type="text"
                      value={thermalConfig.ntn}
                      onChange={e => updateThermalConfig({ ntn: e.target.value })}
                      placeholder="e.g. 1234567"
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      {tr4('STRN / Sales Tax Reg No', 'ایس ٹی آر این / سیلز ٹیکس نمبر', 'د پلور مالیې شمېره', 'رقم ضريبة القيمة المضافة')}
                    </label>
                    <input
                      type="text"
                      value={thermalConfig.strn || ''}
                      onChange={e => updateThermalConfig({ strn: e.target.value })}
                      placeholder="e.g. 1234567890123"
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                </div>

                {slipHeaderControls}
              </div>

              {/* Section 2: FBR Digital POS Integration & QR Code */}
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-indigo-500" />
                    <div>
                      <h3 className="text-sm font-black text-slate-900 dark:text-white">
                        {tr4('FBR Digital POS Integration & QR Code', 'ایف بی آر ڈیجیٹل انٹیگریشن و QR کوڈ', 'د FBR ډیجیټل POS او QR کوډ', 'تكامل FBR الرقمي ورمز QR')}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tr4('Print official FBR POS verification badge and scannable TaxAsaan QR code.', 'رسید پر ایف بی آر تصدیقی بیج اور اسکین ایبل TaxAsaan QR کوڈ پرنٹ کریں۔', 'په رسید د FBR تایید نښان او د سکن وړ QR کوډ چاپ کړئ.', 'طباعة شارة التحقق الرسمية ورمز الاستجابة السريع.')}
                      </p>
                    </div>
                  </div>

                  {/* FBR Toggle */}
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={thermalConfig.enableFbrIntegration}
                      onChange={e => updateThermalConfig({ enableFbrIntegration: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                  </label>
                </div>

                {thermalConfig.enableFbrIntegration && (
                  <div className="space-y-4 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                          FBR POS Registration ID (ایف بی آر پی او ایس آئی ڈی)
                        </label>
                        <input
                          type="text"
                          value={thermalConfig.fbrPosId}
                          onChange={e => updateThermalConfig({ fbrPosId: e.target.value })}
                          placeholder="POS-01"
                          className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                          FBR POS Services Fee (سروس فیس روپے)
                        </label>
                        <input
                          type="number"
                          step="1"
                          min="0"
                          value={thermalConfig.fbrServicesFee}
                          onChange={e => updateThermalConfig({ fbrServicesFee: parseFloat(e.target.value) || 0 })}
                          placeholder="1"
                          className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-emerald-500"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white block">
                          Print FBR Verification QR Code (کیو آر کوڈ پرنٹ کریں)
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Enables customers to verify the invoice on FBR TaxAsaan mobile app or SMS to 9966.
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={thermalConfig.enableFbrQrCode}
                        onChange={e => updateThermalConfig({ enableFbrQrCode: e.target.checked })}
                        className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                        FBR Verification Notice Text (تصدیقی نوٹس تحریر)
                      </label>
                      <textarea
                        rows={2}
                        value={thermalConfig.fbrNoticeText}
                        onChange={e => updateThermalConfig({ fbrNoticeText: e.target.value })}
                        className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs leading-relaxed"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Section 3: Table Columns Toggles */}
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <Sliders className="w-4 h-4 text-cyan-500" />
                  <span>Itemized Table Columns & Toggles / بل کے کالمز کا انتخاب</span>
                </h3>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <label className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center gap-2.5 cursor-pointer hover:border-emerald-500/40">
                    <input
                      type="checkbox"
                      checked={thermalConfig.showBatchNo}
                      onChange={e => updateThermalConfig({ showBatchNo: e.target.checked })}
                      className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="font-bold text-slate-900 dark:text-white">Batch No (بیچ)</span>
                  </label>

                  <label className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center gap-2.5 cursor-pointer hover:border-emerald-500/40">
                    <input
                      type="checkbox"
                      checked={thermalConfig.showExpiryDate}
                      onChange={e => updateThermalConfig({ showExpiryDate: e.target.checked })}
                      className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="font-bold text-slate-900 dark:text-white">Expiry Date (تاریخ میعاد)</span>
                  </label>

                  <label className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center gap-2.5 cursor-pointer hover:border-emerald-500/40">
                    <input
                      type="checkbox"
                      checked={thermalConfig.showDiscountCol}
                      onChange={e => updateThermalConfig({ showDiscountCol: e.target.checked })}
                      className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="font-bold text-slate-900 dark:text-white">Discount (رعایت)</span>
                  </label>

                  <label className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center gap-2.5 cursor-pointer hover:border-emerald-500/40">
                    <input
                      type="checkbox"
                      checked={thermalConfig.showSalesTaxCol}
                      onChange={e => updateThermalConfig({ showSalesTaxCol: e.target.checked })}
                      className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="font-bold text-slate-900 dark:text-white">S.Tax % (سیلز ٹیکس)</span>
                  </label>

                  <label className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center gap-2.5 cursor-pointer hover:border-emerald-500/40">
                    <input
                      type="checkbox"
                      checked={thermalConfig.showRackLocation}
                      onChange={e => updateThermalConfig({ showRackLocation: e.target.checked })}
                      className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="font-bold text-slate-900 dark:text-white">Shelf / Rack (الماری)</span>
                  </label>

                  <label className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center gap-2.5 cursor-pointer hover:border-emerald-500/40">
                    <input
                      type="checkbox"
                      checked={thermalConfig.showGrossTotalRow}
                      onChange={e => updateThermalConfig({ showGrossTotalRow: e.target.checked })}
                      className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="font-bold text-slate-900 dark:text-white">Gross Total Row</span>
                  </label>

                  <label className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center gap-2.5 cursor-pointer hover:border-emerald-500/40">
                    <input
                      type="checkbox"
                      checked={thermalConfig.showPaidAndChange !== false}
                      onChange={e => updateThermalConfig({ showPaidAndChange: e.target.checked })}
                      className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="font-bold text-slate-900 dark:text-white">Paid & Change Return (وصول رقم و بقایا)</span>
                  </label>
                </div>
              </div>

              {/* Section 4: Return Policy Notes & Urdu Text */}
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <FileText className="w-4 h-4 text-amber-500" />
                  <span>Return Policy & Urdu Notes / واپسی شرائط و ہدایات</span>
                </h3>

                <div className="space-y-3">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      Urdu Heading (عنوان)
                    </label>
                    <input
                      type="text"
                      value={thermalConfig.urduNoteHeading}
                      onChange={e => updateThermalConfig({ urduNoteHeading: e.target.value })}
                      placeholder={tr4('e.g. Note:', 'نوٹ:')}
                      className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-urdu font-bold text-sm text-end"
                      dir="rtl"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      Urdu Note Line 1 (پہلی شرط)
                    </label>
                    <input
                      type="text"
                      value={thermalConfig.urduNoteLine1}
                      onChange={e => updateThermalConfig({ urduNoteLine1: e.target.value })}
                      placeholder={tr4('e.g. Bill and original packing are required for exchange or return.', 'تبدیلی یا واپسی کے لیے بل اور اصل پیکنگ لازمی ہے۔')}
                      className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-urdu text-sm text-end"
                      dir="rtl"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      Urdu Note Line 2 (دوسری شرط)
                    </label>
                    <input
                      type="text"
                      value={thermalConfig.urduNoteLine2}
                      onChange={e => updateThermalConfig({ urduNoteLine2: e.target.value })}
                      placeholder={tr4('e.g. Refrigerated medicine cannot be exchanged or returned.', 'فریج والی دوائی تبدیل یا واپس نہیں ہوگی۔')}
                      className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-urdu text-sm text-end"
                      dir="rtl"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      Urdu Note Line 3 (تیسری شرط - اختیاری)
                    </label>
                    <input
                      type="text"
                      value={thermalConfig.urduNoteLine3 || ''}
                      onChange={e => updateThermalConfig({ urduNoteLine3: e.target.value })}
                      placeholder={tr4('e.g. Cut strips or opened syrup cannot be returned.', 'کٹے ہوئے پتے یا کھلی شربت واپس نہیں ہوگی۔')}
                      className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-urdu text-sm text-end"
                      dir="rtl"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      English Thank You Note (شکریہ پیغام)
                    </label>
                    <input
                      type="text"
                      value={thermalConfig.englishNote}
                      onChange={e => updateThermalConfig({ englishNote: e.target.value })}
                      placeholder="Thank you for your visit"
                      className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold"
                    />
                  </div>
                </div>
              </div>

              {/* Section 5: Software Footer Branding & Paper Width */}
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <Printer className="w-4 h-4 text-purple-500" />
                  <span>Software Vendor Branding & Paper Width / سافٹ ویئر کریڈٹ و پیپر سائز</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold flex items-center justify-between">
                      <span>Software Branding Line 1 (سافٹ ویئر نام)</span>
                      <span className="text-[10px] text-amber-500 flex items-center gap-1 font-semibold">
                        <KeyRound className="w-3 h-3" /> Locked / محفوظ
                      </span>
                    </label>
                    <input
                      type="text"
                      readOnly
                      disabled
                      value="⚡ Software Developed by MBA Software Hub"
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-mono cursor-not-allowed select-none opacity-90"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold flex items-center justify-between">
                      <span>Software Website & Email (رابطہ و ای میل)</span>
                      <span className="text-[10px] text-amber-500 flex items-center gap-1 font-semibold">
                        <KeyRound className="w-3 h-3" /> Locked / محفوظ
                      </span>
                    </label>
                    <input
                      type="text"
                      readOnly
                      disabled
                      value="🌐 www.mbasofthub.com • mbasofthub@gmail.com"
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-mono cursor-not-allowed select-none opacity-90"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      Thermal Paper Width (تھرمل پیپر کی چوڑائی)
                    </label>
                    <select
                      value={thermalConfig.slipWidth}
                      onChange={e => updateThermalConfig({ slipWidth: e.target.value as any })}
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                    >
                      <option value="80mm">80mm / 88mm Standard Thermal (3 Inch - Recommended)</option>
                      <option value="58mm">58mm Compact Mini Thermal (2 Inch)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      Receipt Font Size (فونٹ سائز)
                    </label>
                    <select
                      value={thermalConfig.fontSize}
                      onChange={e => updateThermalConfig({ fontSize: e.target.value as any })}
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                    >
                      <option value="small">Small (Dense 80mm - Matches Photo)</option>
                      <option value="medium">Medium (Standard)</option>
                      <option value="large">Large (High Contrast)</option>
                    </select>
                  </div>
                </div>
              </div>

            </div>

            {/* Right Column: Realistic Live Thermal Paper Slip Preview (5 Columns on XL) */}
            <div className="xl:col-span-5 sticky top-20">
              <div className="bg-slate-900 p-4 rounded-3xl border border-slate-800 space-y-3 shadow-2xl">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping"></span>
                    <span className="text-xs font-black text-white uppercase tracking-wider">
                      Live Thermal Slip Preview / لائیو پرنٹ پرویو
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-400 font-mono text-[10px] font-bold">
                    {thermalConfig.slipWidth} Paper
                  </span>
                </div>

                {/* Thermal Receipt Paper Card (Realistic Paper Styling matching user photo) */}
                <div className="relative overflow-hidden bg-[#fcfbf7] text-slate-950 p-4 sm:p-5 rounded-lg shadow-xl font-mono text-[10.5px] leading-tight select-none border-t-8 border-b-8 border-dashed border-slate-300">
                  <div className="mb-2 text-center">
                    <span className="px-2 py-0.5 rounded bg-amber-200 text-amber-950 text-[8.5px] font-black uppercase tracking-wider">
                      SAMPLE RECEIPT PREVIEW
                    </span>
                  </div>
                  
                  {/* Top Header */}
                  <div className="text-center space-y-0.5 pb-2">
                    <SlipHeader
                      settings={{ ...settings, businessName: settings.businessName || thermalConfig.pharmacyName }}
                      baseNamePx={16}
                      baseImageHeight={36}
                      nameClassName="tracking-tight text-slate-950"
                      urduName={settings.businessNameUr || undefined}
                      urduNameClassName="text-sm font-black font-urdu text-slate-900"
                    />
                    <div className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                      {thermalConfig.slipTitle || 'Purchase Slip'}
                    </div>
                    {(thermalConfig.address || settings.address) && (
                      <div className="text-[10px] text-slate-700">
                        {thermalConfig.address || settings.address}
                      </div>
                    )}
                    {(thermalConfig.phone || settings.phone) && (
                      <div className="text-[10px] text-slate-800 font-bold">
                        Helpline: {thermalConfig.phone || settings.phone}
                      </div>
                    )}
                    <div className="text-[10px] font-bold text-slate-900 pt-0.5">
                      POS No: {thermalConfig.posNumber || '01'}
                    </div>
                  </div>

                  {/* FBR Inv# & Receipt Meta */}
                  <div className="py-1.5 border-t border-b border-dashed border-slate-400 text-[9.5px] space-y-0.5">
                    {thermalConfig.enableFbrIntegration && (
                      <div className="font-bold flex justify-between">
                        <span>FBR Inv# :</span>
                        <span className="font-black">{previewSampleInvoice.fbrInvNo}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>Receipt No: {previewSampleInvoice.invoiceNo}</span>
                      <span>Time: {previewSampleInvoice.time}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Date: {previewSampleInvoice.date}</span>
                      {(thermalConfig.ntn || settings.ntn) && <span>NTN: {thermalConfig.ntn || settings.ntn}</span>}
                    </div>
                    {(thermalConfig.strn || settings.strn) && (
                      <div className="flex justify-between">
                        <span>STRN: {thermalConfig.strn || settings.strn}</span>
                        <span>Rep: Cash Sales</span>
                      </div>
                    )}
                    {!(thermalConfig.strn || settings.strn) && (
                      <div className="flex justify-between">
                        <span>Rep: Cash Sales</span>
                        <span>{previewSampleInvoice.cashierName.split(' ')[0]}</span>
                      </div>
                    )}
                  </div>

                  {/* Table Header — Round 15 (D7+D13): Expiry column wired to
                      the toggle; Total gets a wider, non-clipping span. */}
                  <div className="py-1 border-b border-slate-900 text-[9px] font-bold grid grid-cols-12 gap-1 text-center">
                    <span className="col-span-4 text-start">Product</span>
                    <span className="col-span-2 text-end">Price</span>
                    <span className="col-span-1 text-center">Qty</span>
                    {thermalConfig.showExpiryDate && <span className="col-span-2 text-center">Exp</span>}
                    {thermalConfig.showDiscountCol && <span className="col-span-1 text-center">Disc</span>}
                    {thermalConfig.showSalesTaxCol && <span className="col-span-1 text-center">S.Tax</span>}
                    <span className={`text-end whitespace-nowrap ${(thermalConfig.showDiscountCol ? 1 : 0) + (thermalConfig.showSalesTaxCol ? 1 : 0) + (thermalConfig.showExpiryDate ? 2 : 0) >= 4 ? 'col-span-1' : (thermalConfig.showDiscountCol || thermalConfig.showSalesTaxCol || thermalConfig.showExpiryDate) ? 'col-span-3' : 'col-span-5'}`}>
                      Total
                    </span>
                  </div>

                  {/* Items List */}
                  <div className="py-1 space-y-1 border-b border-dashed border-slate-400 text-[10px]">
                    {previewSampleInvoice.items.map((item, idx) => (
                      <div key={idx} className="space-y-0.5">
                        <div className="font-bold text-slate-900 leading-tight">
                          {item.name}
                        </div>
                        <div className="grid grid-cols-12 gap-1 text-[9px] text-slate-800">
                          <span className="col-span-4 text-[8.5px] text-slate-600 break-words">
                            {thermalConfig.showBatchNo && `[${item.batch}]`} {thermalConfig.showRackLocation && `• ${item.rack}`}
                          </span>
                          <span className="col-span-2 text-end font-mono">{item.price.toFixed(2)}</span>
                          <span className="col-span-1 text-center font-bold">{item.qty}</span>
                          {thermalConfig.showExpiryDate && <span className="col-span-2 text-center font-mono">{item.exp}</span>}
                          {thermalConfig.showDiscountCol && <span className="col-span-1 text-center font-mono">{item.disc.toFixed(2)}</span>}
                          {thermalConfig.showSalesTaxCol && <span className="col-span-1 text-center font-mono">{item.stax.toFixed(2)}</span>}
                          <span className={`text-end font-bold font-mono whitespace-nowrap ${(thermalConfig.showDiscountCol ? 1 : 0) + (thermalConfig.showSalesTaxCol ? 1 : 0) + (thermalConfig.showExpiryDate ? 2 : 0) >= 4 ? 'col-span-1' : (thermalConfig.showDiscountCol || thermalConfig.showSalesTaxCol || thermalConfig.showExpiryDate) ? 'col-span-3' : 'col-span-5'}`}>
                            {item.total.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Gross Total Summary Line */}
                  {thermalConfig.showGrossTotalRow && (
                    <div className="py-1 border-b border-dashed border-slate-400 text-[9.5px] font-bold flex justify-between">
                      <span>Subtotal ({previewSampleInvoice.grossTotalQty} Items):</span>
                      <div className="flex gap-4 font-mono">
                        {Number(previewSampleInvoice.grossTotalDisc) > 0 && <span>Disc: {previewSampleInvoice.grossTotalDisc}</span>}
                        <span className="font-black">{previewSampleInvoice.grossTotalAmount}</span>
                      </div>
                    </div>
                  )}

                  {/* Totals & FBR Service Fee */}
                  <div className="py-1.5 border-b border-dashed border-slate-400 space-y-0.5 text-[10px]">
                    {thermalConfig.enableFbrIntegration && (
                      <div className="flex justify-between text-slate-800">
                        <span>FBR Services Fee:</span>
                        <span className="font-bold font-mono">{thermalConfig.fbrServicesFee}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-black text-xs pt-1 border-t border-slate-300">
                      <span>Total Value Including Sales Tax:</span>
                      <span className="font-mono text-sm">{previewSampleInvoice.netTotal.toFixed(2)}</span>
                    </div>
                  </div>

                  {/* Urdu Return Policy Notes */}
                  <div className="py-2 border-b border-dashed border-slate-400 text-center font-urdu text-[11px] leading-relaxed space-y-0.5 text-slate-900" dir="rtl">
                    <div className="font-bold">{thermalConfig.urduNoteHeading || 'نوٹ:'}</div>
                    <div>{thermalConfig.urduNoteLine1}</div>
                    <div>{thermalConfig.urduNoteLine2}</div>
                    {thermalConfig.urduNoteLine3 && <div>{thermalConfig.urduNoteLine3}</div>}
                    <div className="font-mono font-bold text-[9px] pt-1 text-slate-800" dir="ltr">
                      {thermalConfig.englishNote || 'Thank you for your visit'}
                    </div>
                  </div>

                  {/* FBR POS Logo & QR Code Section */}
                  {thermalConfig.enableFbrIntegration && (
                    <div className="pt-2 pb-1 space-y-2">
                      <div className="flex items-center justify-between px-2">
                        {/* FBR POS Official Seal/Logo Box */}
                        <div className="border-2 border-slate-900 p-1.5 rounded text-center w-20 leading-none bg-slate-100">
                          <div className="text-[12px] font-black tracking-widest text-slate-950">FBR</div>
                          <div className="text-[15px] font-black tracking-tighter text-slate-900">POS</div>
                          <div className="text-[6.5px] font-bold uppercase tracking-wider text-slate-700">VERIFIED</div>
                        </div>

                        {/* Live Generated QR Code */}
                        {thermalConfig.enableFbrQrCode && previewQrDataUrl ? (
                          <div className="flex flex-col items-center">
                            <img 
                              src={previewQrDataUrl} 
                              alt="FBR TaxAsaan QR Code" 
                              className="w-20 h-20 border border-slate-400 p-0.5 bg-white"
                            />
                          </div>
                        ) : (
                          <div className="w-20 h-20 border border-dashed border-slate-400 flex items-center justify-center text-[8px] text-slate-400 text-center p-1">
                            QR Code Off
                          </div>
                        )}
                      </div>

                      {/* Verification Notice Text */}
                      <div className="text-[8px] text-center text-slate-700 leading-tight px-1">
                        {thermalConfig.fbrNoticeText}
                      </div>
                    </div>
                  )}

                  {/* MBA Software Hub Promotional Footer & Watermark */}
                  <div className="pt-2.5 mt-2 border-t-2 border-dashed border-slate-400 text-center space-y-1 relative z-10">
                    <div className="flex items-center justify-center gap-1.5 text-[9.5px] font-black text-slate-900 uppercase tracking-wider">
                      <span>⚡</span>
                      <span>Software Developed by MBA Software Hub</span>
                      <span>⚡</span>
                    </div>
                    <div className="text-[9px] font-black text-slate-950 font-mono tracking-wide">
                      www.mbasofthub.com • mbasofthub@gmail.com
                    </div>
                    <div className="text-[8px] text-slate-700 font-medium leading-tight font-urdu" dir="rtl">
                      اپنے میڈیکل اسٹور، فارمیسی یا کاروبار کے لیے سوفٹ وئیر حاصل کریں
                    </div>
                  </div>

                </div>

                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-400 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                  <span>
                    This layout will be automatically used when printing from POS Terminal, Cashier Queue, and Branch Invoices.
                  </span>
                </div>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1-B: A4 / A5 FULL-PAGE CASH MEMO & DELIVERY CHALLAN DESIGNER          */}
      {/* ========================================================================= */}
      {activeTab === 'a4_memo_designer' && (
        <div className="space-y-6">
          {/* Presets Bar */}
          <div className="p-4 rounded-3xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              <span className="font-bold text-white">Quick Memo Presets (تیار شدہ میمو و چالان فارمیٹس):</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleLoadStandardA4WholesalePreset}
                className="px-3 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-indigo-300 font-bold flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <span>🏢 Standard Wholesale DC (ایجنسی ڈیلیوری چالان)</span>
              </button>
              <button
                type="button"
                onClick={handleLoadClinicA4Preset}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <span>🏥 Clinic & Hospital Supply Memo (ہسپتال میمو)</span>
              </button>
              <button
                type="button"
                onClick={handleLoadDistributorChallanPreset}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <span>📦 Goods Dispatch Challan (ڈسپیچ چالان)</span>
              </button>
            </div>
          </div>

          {/* 2-Column Responsive Layout: Left = Settings Form, Right = Realistic Live A4 Preview */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            
            {/* Left Column: Form Controls (7 Columns on XL) */}
            <div className="xl:col-span-7 space-y-5 text-xs">
              
              {/* Section 1: Memo Header & Paper Size */}
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <FileText className="w-4 h-4 text-indigo-500" />
                  <span>1. Document Identity & Paper Format / دستاویز کا عنوان و سائز</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">Document Title (مین ہیڈنگ) *</label>
                    <input
                      type="text"
                      value={a4Config.memoTitle}
                      onChange={e => updateA4Config({ memoTitle: e.target.value })}
                      placeholder="AGENCY CASH MEMO / DELIVERY CHALLAN"
                      className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">Subtitle / Division (ذیلی عنوان)</label>
                    <input
                      type="text"
                      value={a4Config.subTitle || ''}
                      onChange={e => updateA4Config({ subTitle: e.target.value })}
                      placeholder="HS ENTERPRISES - Wholesale & Distribution Division"
                      className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">Paper Format (صفحہ کا سائز)</label>
                    <select
                      value={a4Config.paperSize}
                      onChange={e => updateA4Config({ paperSize: e.target.value as any })}
                      className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                    >
                      <option value="a4">📄 Standard A4 Full Page (210 × 297 mm)</option>
                      <option value="a5">📄 A5 Half Page (148 × 210 mm)</option>
                      <option value="letter">📄 US Letter (8.5 × 11 in)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">Drug Sale License (DSL No)</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={a4Config.showDrugLicense}
                        onChange={e => updateA4Config({ showDrugLicense: e.target.checked })}
                        className="w-4 h-4 rounded text-indigo-600 cursor-pointer"
                        id="showDrugLicCheck"
                      />
                      <label htmlFor="showDrugLicCheck" className="text-slate-700 dark:text-slate-300 cursor-pointer font-medium">
                        Show License on Header
                      </label>
                    </div>
                    {a4Config.showDrugLicense && (
                      <input
                        type="text"
                        value={a4Config.drugLicenseNo || ''}
                        onChange={e => updateA4Config({ drugLicenseNo: e.target.value })}
                        placeholder="BLN-QTA-R/W-2024/9912"
                        className="w-full mt-2 py-1.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs"
                      />
                    )}
                  </div>
                </div>

                {slipHeaderControls}
              </div>

              {/* Section 2: Watermark Branding */}
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-cyan-500" />
                    <span>2. Document Security Watermark / واٹر مارک برانڈنگ</span>
                  </h3>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={a4Config.showWatermark}
                      onChange={e => updateA4Config({ showWatermark: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                </div>

                {a4Config.showWatermark && (
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">Watermark Text (بیک گراؤنڈ واٹر مارک ٹیکسٹ)</label>
                    <input
                      type="text"
                      value={a4Config.watermarkText}
                      onChange={e => updateA4Config({ watermarkText: e.target.value.toUpperCase() })}
                      placeholder="PHARMIGO / WHOLESALE / LIFE PHARMACY"
                      className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-black uppercase tracking-wider"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Prints as a high-security, semi-transparent diagonal watermark preventing invoice forgery.
                    </p>
                  </div>
                )}
              </div>

              {/* Section 3: Drug Act 1976 Form 2-A Warranty */}
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Shield className="w-4 h-4 text-emerald-500" />
                    <span>3. Drugs Act 1976 Form 2-A Legal Warranty / ڈرگ ایکٹ قانونی وارنٹی</span>
                  </h3>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={a4Config.showWarrantyAct}
                      onChange={e => updateA4Config({ showWarrantyAct: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>

                {a4Config.showWarrantyAct && (
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">Statutory Warranty Statement (وارنٹی عبارت)</label>
                    <textarea
                      rows={3}
                      value={a4Config.warrantyActText}
                      onChange={e => updateA4Config({ warrantyActText: e.target.value })}
                      placeholder="Warranty under Section 23(1)(a) of The Drugs Act 1976..."
                      className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs leading-relaxed"
                    />
                  </div>
                )}
              </div>

              {/* Section 4: Bank Payment Details */}
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-amber-500" />
                    <span>4. Official Bank Settlement Details / آن لائن ادائیگی کھاتہ</span>
                  </h3>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={a4Config.showBankDetails}
                      onChange={e => updateA4Config({ showBankDetails: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                </div>

                {a4Config.showBankDetails && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">Bank Name (بینک کا نام)</label>
                      <input
                        type="text"
                        value={a4Config.bankDetails.bankName}
                        onChange={e => updateA4Config({ bankDetails: { ...a4Config.bankDetails, bankName: e.target.value } })}
                        placeholder="e.g. Allied / HBL / Meezan"
                        className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">Account Title (اکاؤنٹ ٹائٹل)</label>
                      <input
                        type="text"
                        value={a4Config.bankDetails.accountTitle}
                        onChange={e => updateA4Config({ bankDetails: { ...a4Config.bankDetails, accountTitle: e.target.value } })}
                        placeholder="e.g. My Pharmacy Enterprises"
                        className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">Account Number (اکاؤنٹ نمبر)</label>
                      <input
                        type="text"
                        value={a4Config.bankDetails.accountNo}
                        onChange={e => updateA4Config({ bankDetails: { ...a4Config.bankDetails, accountNo: e.target.value } })}
                        placeholder="e.g. 0102-XXXXXXX-01"
                        className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">IBAN (بین الاقوامی نمبر)</label>
                      <input
                        type="text"
                        value={a4Config.bankDetails.iban}
                        onChange={e => updateA4Config({ bankDetails: { ...a4Config.bankDetails, iban: e.target.value } })}
                        placeholder="e.g. PKXXMEZN..."
                        className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Section 5: Signature Blocks */}
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <FileText className="w-4 h-4 text-purple-500" />
                    <span>5. Authorized Signatures / دستخطی خانے</span>
                  </h3>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={a4Config.showSignatures}
                      onChange={e => updateA4Config({ showSignatures: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                </div>

                {a4Config.showSignatures && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">1st Signature Title</label>
                      <input
                        type="text"
                        value={a4Config.preparedByLabel}
                        onChange={e => updateA4Config({ preparedByLabel: e.target.value })}
                        placeholder="Prepared By (Booker)"
                        className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">2nd Signature Title</label>
                      <input
                        type="text"
                        value={a4Config.checkedByLabel}
                        onChange={e => updateA4Config({ checkedByLabel: e.target.value })}
                        placeholder="Checked By (Pharmacist)"
                        className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold">3rd Signature Title</label>
                      <input
                        type="text"
                        value={a4Config.receivedByLabel}
                        onChange={e => updateA4Config({ receivedByLabel: e.target.value })}
                        placeholder="Customer Signature & Stamp"
                        className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Section 6: Column Visibility Toggles */}
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <Sliders className="w-4 h-4 text-emerald-500" />
                  <span>6. Table Columns Visibility / بل کالمز کا انتخاب</span>
                </h3>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[
                    { id: 'showBatchNo', label: 'Batch No (بیچ نمبر)', val: a4Config.showBatchNo },
                    { id: 'showExpiryDate', label: 'Expiry Date (میعاد)', val: a4Config.showExpiryDate },
                    { id: 'showTpRate', label: 'Trade Price % / TP % (ٹی پی فیصد)', val: a4Config.showTpRate },
                    { id: 'showDiscountCol', label: 'Discount % (رعایت)', val: a4Config.showDiscountCol },
                    { id: 'showTaxCol', label: 'Sales Tax % (سیلز ٹیکس)', val: a4Config.showTaxCol },
                    { id: 'showCustomerBalance', label: 'Khata Due Balance', val: a4Config.showCustomerBalance }
                  ].map(c => (
                    <label key={c.id} className="flex items-center gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer hover:border-indigo-500 transition-colors">
                      <input
                        type="checkbox"
                        checked={c.val}
                        onChange={e => updateA4Config({ [c.id]: e.target.checked } as any)}
                        className="w-4 h-4 rounded text-indigo-600 cursor-pointer"
                      />
                      <span className="font-bold text-slate-800 dark:text-slate-200 text-xs">{c.label}</span>
                    </label>
                  ))}
                </div>
              </div>

            </div>

            {/* Right Column: Realistic Live A4 Document Preview (5 Columns on XL) */}
            <div className="xl:col-span-5 sticky top-20">
              <div className="bg-slate-900 p-4 rounded-3xl border border-slate-800 space-y-3 shadow-2xl">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-400 animate-ping"></span>
                    <span className="text-xs font-black text-white uppercase tracking-wider">
                      Live A4 Memo Preview / لائیو کیش میمو پرویو
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-400 font-mono text-[10px] font-bold uppercase">
                    {a4Config.paperSize} Full Page
                  </span>
                </div>

                {/* Simulated A4 Paper Sheet */}
                <div className="bg-white text-slate-950 p-5 rounded-xl shadow-2xl border border-slate-300 font-sans leading-tight relative overflow-hidden text-[10px]">
                  
                  {/* Watermark */}
                  {a4Config.showWatermark && (
                    <div 
                      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-0 overflow-hidden"
                      style={{ opacity: 0.06 }}
                    >
                      <div 
                        className="font-black tracking-[0.2em] text-slate-950 uppercase select-none text-5xl sm:text-6xl"
                        style={{ transform: 'rotate(-30deg)', whiteSpace: 'nowrap' }}
                      >
                        {a4Config.watermarkText || 'PHARMIGO'}
                      </div>
                    </div>
                  )}

                  <div className="relative z-10 space-y-2.5">
                    {/* Header */}
                    <div className="text-center border-b border-slate-300 pb-2">
                      <SlipHeader
                        settings={settings}
                        baseNamePx={16}
                        baseImageHeight={36}
                        nameClassName="tracking-wider uppercase text-slate-950"
                      />
                      <div className="text-[9px] font-black uppercase tracking-wider text-indigo-900 border-b border-slate-200 pb-0.5 mb-1">
                        {a4Config.memoTitle || 'AGENCY CASH MEMO / DELIVERY CHALLAN'}
                      </div>
                      <div className="text-[10px] font-bold text-slate-700">
                        {a4Config.subTitle || settings.businessSubtitle || 'Wholesale & Distribution Division'}
                      </div>
                      <div className="text-[9px] text-slate-600">
                        {[settings.address, settings.phone ? `Ph: ${settings.phone}` : ''].filter(Boolean).join(' | ') || 'Configure Store Address & Helpline in Store Profile'}
                      </div>
                      <div className="text-[9px] font-bold text-slate-800 flex items-center justify-center gap-1.5 flex-wrap">
                        {settings.ntn && <span>NTN: {settings.ntn}</span>}
                        {settings.strn && <span>| STRN: {settings.strn}</span>}
                        {a4Config.showDrugLicense && (
                          <span>| DSL: {a4Config.drugLicenseNo || settings.drugLicenseNo}</span>
                        )}
                      </div>
                    </div>

                    {/* Meta Box */}
                    <div className="border border-slate-900 p-2 text-[9.5px] grid grid-cols-2 gap-2 bg-slate-50/50">
                      <div>
                        <div><strong>Bill No:</strong> <span className="font-mono font-bold">SAMPLE-A4-001</span></div>
                        <div><strong>Date:</strong> <span className="font-mono">{new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</span></div>
                        <div><strong>Customer:</strong> <span className="font-bold">Sample Pharmacy Customer</span></div>
                      </div>
                      <div>
                        <div><strong>Salesman:</strong> Sample Booker</div>
                        <div><strong>Counter:</strong> Counter 1 (Wholesale Desk)</div>
                        <div><strong>Payment:</strong> <span className="font-mono font-bold uppercase">CASH</span></div>
                      </div>
                    </div>

                    {/* Table */}
                    <table className="w-full border-collapse border border-slate-900 text-[9px]">
                      <thead>
                        <tr className="bg-slate-100 border-b border-slate-900 font-bold text-center">
                          <th className="border border-slate-900 py-1 px-1">Sr</th>
                          <th className="border border-slate-900 py-1 px-1 text-start">Description</th>
                          <th className="border border-slate-900 py-1 px-1">Qty</th>
                          {a4Config.showBatchNo && <th className="border border-slate-900 py-1 px-1">Batch</th>}
                          {a4Config.showExpiryDate && <th className="border border-slate-900 py-1 px-1">Exp</th>}
                          {a4Config.showTpRate && <th className="border border-slate-900 py-1 px-1">TP %</th>}
                          {a4Config.showDiscountCol && <th className="border border-slate-900 py-1 px-1">Dis%</th>}
                          <th className="border border-slate-900 py-1 px-1 text-end">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          { sr: 1, name: "Augmentin 625mg Tab 10x6's", qty: 10, batch: "AUG-24B", exp: "10/27", tpPercent: "15%", disc: "15%", total: 3034.50 },
                          { sr: 2, name: "Panadol 500mg Tab 20x10's", qty: 5, batch: "PAN-994", exp: "08/27", tpPercent: "15%", disc: "10%", total: 3251.25 }
                        ].map(row => (
                          <tr key={row.sr}>
                            <td className="border border-slate-900 py-0.5 px-1 text-center font-mono">{row.sr}</td>
                            <td className="border border-slate-900 py-0.5 px-1 font-bold">{row.name}</td>
                            <td className="border border-slate-900 py-0.5 px-1 text-center font-mono">{row.qty}</td>
                            {a4Config.showBatchNo && <td className="border border-slate-900 py-0.5 px-1 text-center font-mono">{row.batch}</td>}
                            {a4Config.showExpiryDate && <td className="border border-slate-900 py-0.5 px-1 text-center font-mono">{row.exp}</td>}
                            {a4Config.showTpRate && <td className="border border-slate-900 py-0.5 px-1 text-center font-mono font-bold text-purple-900">{row.tpPercent}</td>}
                            {a4Config.showDiscountCol && <td className="border border-slate-900 py-0.5 px-1 text-center font-mono text-emerald-700">{row.disc}</td>}
                            <td className="border border-slate-900 py-0.5 px-1 text-end font-mono font-bold">{row.total.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {/* Totals Summary */}
                    <div className="flex justify-end">
                      <div className="w-48 border border-slate-900 text-[9px]">
                        <div className="flex justify-between px-2 py-0.5 border-b border-slate-900">
                          <span>Sub Total:</span>
                          <span className="font-mono font-bold">{formatMoney(7182.5, settings)}</span>
                        </div>
                        <div className="flex justify-between px-2 py-0.5 border-b border-slate-900">
                          <span>Discount:</span>
                          <span className="font-mono font-bold">- {formatMoney(896.75, settings)}</span>
                        </div>
                        <div className="flex justify-between px-2 py-0.5 bg-slate-100 font-bold">
                          <span>Net Total:</span>
                          <span className="font-mono text-slate-950 font-black">{formatMoney(6285.75, settings)}</span>
                        </div>
                      </div>
                    </div>

                    {/* Drug Act Warranty Box */}
                    {a4Config.showWarrantyAct && (
                      <div className="p-1.5 rounded bg-slate-50 border border-slate-300 text-[8px] leading-tight">
                        <strong className="block underline">Drug Act 1976 Form 2-A Warranty:</strong>
                        <p className="mt-0.5 text-slate-700">{a4Config.warrantyActText}</p>
                      </div>
                    )}

                    {/* Bank Details */}
                    {a4Config.showBankDetails && (a4Config.bankDetails.bankName || a4Config.bankDetails.accountNo || a4Config.bankDetails.iban) && (
                      <div className="p-1.5 rounded bg-slate-50 border border-slate-300 text-[8.5px] grid grid-cols-2 gap-1">
                        {a4Config.bankDetails.bankName && <div><strong>Bank:</strong> {a4Config.bankDetails.bankName}</div>}
                        {a4Config.bankDetails.accountTitle && <div><strong>Title:</strong> {a4Config.bankDetails.accountTitle}</div>}
                        {a4Config.bankDetails.accountNo && <div><strong>A/C:</strong> <span className="font-mono">{a4Config.bankDetails.accountNo}</span></div>}
                        {a4Config.bankDetails.iban && <div><strong>IBAN:</strong> <span className="font-mono">{a4Config.bankDetails.iban}</span></div>}
                      </div>
                    )}

                    {/* Signatures */}
                    {a4Config.showSignatures && (
                      <div className="pt-4 flex justify-between text-[8px] font-bold text-center">
                        <div className="w-24">
                          <div className="border-b border-slate-900 mb-0.5"></div>
                          <span>{a4Config.preparedByLabel}</span>
                        </div>
                        <div className="w-24">
                          <div className="border-b border-slate-900 mb-0.5"></div>
                          <span>{a4Config.checkedByLabel}</span>
                        </div>
                        <div className="w-24">
                          <div className="border-b border-slate-900 mb-0.5"></div>
                          <span>{a4Config.receivedByLabel}</span>
                        </div>
                      </div>
                    )}

                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-xs text-indigo-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                  <span>
                    This layout will be used when printing A4 Full Page Wholesale Memos and Delivery Challans.
                  </span>
                </div>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB: VOUCHER DESIGNER (SALARY, SUPPLIER, & EXPENSES)                      */}
      {/* ========================================================================= */}
      {activeTab === 'voucher_designer' && (
        <div className="space-y-6 text-xs">
          {/* Quick Preset Template Loader */}
          <div className="p-4 rounded-3xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-5 h-5 text-amber-500 flex-shrink-0" />
              <div>
                <h3 className="font-black text-slate-900 dark:text-white text-xs">
                  Load Pre-Configured Voucher Templates / ریڈی میڈ واؤچر سانچے
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Quickly switch design for Staff Salary, Supplier/Vendor Payments, or Counter Cash Expenses:
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleLoadSalaryVoucherPreset}
                className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-bold text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <span>💰 Staff Salary Voucher</span>
              </button>
              <button
                type="button"
                onClick={handleLoadSupplierVoucherPreset}
                className="px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/40 text-indigo-700 dark:text-indigo-300 font-bold text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <span>🚚 Supplier Payment Voucher</span>
              </button>
              <button
                type="button"
                onClick={handleLoadExpenseVoucherPreset}
                className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-800 dark:text-amber-300 font-bold text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <span>🧾 Petty Cash Expense</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Voucher Settings Form (7 Cols) */}
            <div className="lg:col-span-7 space-y-4">
              {/* Section 1: Titles & Organization Header */}
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <Receipt className="w-4 h-4 text-amber-500" />
                  <span>1. Voucher Title & Header Info (واؤچر ٹائٹل اور ادارہ کا نام)</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      Voucher Title (English) *
                    </label>
                    <input
                      type="text"
                      value={voucherConfig.titleEn}
                      onChange={e => updateVoucherConfig({ titleEn: e.target.value })}
                      placeholder="STAFF SALARY PAYMENT VOUCHER"
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold font-urdu">
                      Voucher Title (اردو) *
                    </label>
                    <input
                      type="text"
                      dir="rtl"
                      value={voucherConfig.titleUr}
                      onChange={e => updateVoucherConfig({ titleUr: e.target.value })}
                      placeholder={tr4('e.g. Salary Payment Voucher', 'تنخواہ ادائیگی واؤچر')}
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-urdu font-bold text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      Pharmacy / Business Name *
                    </label>
                    <input
                      type="text"
                      value={voucherConfig.organizationName}
                      onChange={e => updateVoucherConfig({ organizationName: e.target.value })}
                      placeholder="Life Pharmacy & Healthcare"
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      Tagline / Subtitle (اختیاری)
                    </label>
                    <input
                      type="text"
                      value={voucherConfig.organizationSubtitle}
                      onChange={e => updateVoucherConfig({ organizationSubtitle: e.target.value })}
                      placeholder="Distribution & Retail Healthcare"
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      Address (پتہ)
                    </label>
                    <input
                      type="text"
                      value={voucherConfig.address}
                      onChange={e => updateVoucherConfig({ address: e.target.value })}
                      placeholder="Airport Road, Quetta"
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                      Contact Phone / Mobile (رابطہ نمبر)
                    </label>
                    <input
                      type="text"
                      value={voucherConfig.phone}
                      onChange={e => updateVoucherConfig({ phone: e.target.value })}
                      placeholder="e.g. 0300-1234567"
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Paper Format */}
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <Printer className="w-4 h-4 text-emerald-500" />
                  <span>2. Paper Size & Layout Format (پرنٹ کا سائز اور لے آؤٹ)</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => updateVoucherConfig({ paperFormat: 'a4' })}
                    className={`p-3.5 rounded-2xl border text-start transition-all cursor-pointer ${
                      voucherConfig.paperFormat === 'a4'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="font-bold text-xs flex items-center justify-between">
                      <span>📑 A4 Formal Sheet</span>
                      {voucherConfig.paperFormat === 'a4' && <Check className="w-3.5 h-3.5" />}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                      Full page official voucher with complete breakdown & audit trail.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => updateVoucherConfig({ paperFormat: 'a5' })}
                    className={`p-3.5 rounded-2xl border text-start transition-all cursor-pointer ${
                      voucherConfig.paperFormat === 'a5'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="font-bold text-xs flex items-center justify-between">
                      <span>📄 A5 Half Page</span>
                      {voucherConfig.paperFormat === 'a5' && <Check className="w-3.5 h-3.5" />}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                      Standard compact voucher slip. Perfect for daily cash vouchers.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => updateVoucherConfig({ paperFormat: '80mm_thermal' })}
                    className={`p-3.5 rounded-2xl border text-start transition-all cursor-pointer ${
                      voucherConfig.paperFormat === '80mm_thermal'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="font-bold text-xs flex items-center justify-between">
                      <span>🧾 80mm Thermal Slip</span>
                      {voucherConfig.paperFormat === '80mm_thermal' && <Check className="w-3.5 h-3.5" />}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                      Instant thermal printer slip from the counter terminal.
                    </p>
                  </button>
                </div>
              </div>

              {/* Section 3: Urdu Declaration */}
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Shield className="w-4 h-4 text-emerald-500" />
                    <span>3. Urdu Receipt Declaration / اقرار نامہ و وصولی تصدیق</span>
                  </h3>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={voucherConfig.showUrduDeclaration}
                      onChange={e => updateVoucherConfig({ showUrduDeclaration: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                  </label>
                </div>

                {voucherConfig.showUrduDeclaration && (
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold font-urdu">
                      Acknowledgment Declaration Text (وصولی کی تحریر)
                    </label>
                    <textarea
                      rows={2}
                      dir="rtl"
                      value={voucherConfig.urduDeclarationText}
                      onChange={e => updateVoucherConfig({ urduDeclarationText: e.target.value })}
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-urdu text-xs leading-relaxed"
                    />
                  </div>
                )}
              </div>

              {/* Section 4: Signature Designations */}
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <CheckCircle2 className="w-4 h-4 text-indigo-500" />
                  <span>4. Signature Lines & Designations / دستخط و تصدیق کنندگان</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">1st Signature Title (تیار کنندہ)</label>
                    <input
                      type="text"
                      value={voucherConfig.preparedByTitle}
                      onChange={e => updateVoucherConfig({ preparedByTitle: e.target.value })}
                      className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">2nd Signature Title (پڑتال کنندہ)</label>
                    <input
                      type="text"
                      value={voucherConfig.checkedByTitle}
                      onChange={e => updateVoucherConfig({ checkedByTitle: e.target.value })}
                      className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">3rd Signature Title (منظور کنندہ)</label>
                    <input
                      type="text"
                      value={voucherConfig.approvedByTitle}
                      onChange={e => updateVoucherConfig({ approvedByTitle: e.target.value })}
                      className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">4th Signature Title (وصول کنندہ)</label>
                    <input
                      type="text"
                      value={voucherConfig.receivedByTitle}
                      onChange={e => updateVoucherConfig({ receivedByTitle: e.target.value })}
                      className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Live Visual Voucher Preview (5 Cols) */}
            <div className="lg:col-span-5 space-y-3 sticky top-14">
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between">
                <span className="font-bold">👁️ Live Voucher Preview (اصل واؤچر کا منظر)</span>
                <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-amber-500/20 uppercase font-bold">
                  {voucherConfig.paperFormat.replace('_', ' ')}
                </span>
              </div>

              {/* Visual Voucher Canvas */}
              <div className="bg-white text-slate-950 p-6 rounded-3xl border-2 border-slate-300 shadow-2xl space-y-4 font-sans max-h-[80vh] overflow-y-auto custom-scrollbar">
                {/* Voucher Header */}
                <div className="text-center border-b-2 border-slate-900 pb-3 space-y-1">
                  <h1 className="text-base font-black tracking-tight text-slate-950 uppercase">
                    {voucherConfig.organizationName}
                  </h1>
                  {voucherConfig.organizationSubtitle && (
                    <p className="text-[10px] text-slate-600 font-medium">
                      {voucherConfig.organizationSubtitle}
                    </p>
                  )}
                  {(voucherConfig.address || voucherConfig.phone || voucherConfig.ntn) && (
                    <p className="text-[9.5px] text-slate-500">
                      {[voucherConfig.address, voucherConfig.phone ? `Ph: ${voucherConfig.phone}` : '', voucherConfig.ntn].filter(Boolean).join(' • ')}
                    </p>
                  )}

                  <div className="mt-2 py-1 px-3 bg-slate-950 text-white rounded-lg inline-block">
                    <span className="text-[11px] font-black tracking-wider uppercase">
                      {voucherConfig.titleEn}
                    </span>
                    <span className="mx-1.5 text-slate-400 font-normal">|</span>
                    <span className="text-[11px] font-urdu font-bold">
                      {voucherConfig.titleUr}
                    </span>
                  </div>
                </div>

                {/* Metadata Row */}
                <div className="grid grid-cols-2 gap-2 text-[10px] py-1 border-b border-slate-200">
                  <div>
                    <div><strong>Voucher No:</strong> <span className="font-mono font-bold">SAMPLE-VCH-001</span></div>
                    <div><strong>Payee Name:</strong> <span className="font-bold">Sample Staff Member (SAMPLE)</span></div>
                    <div><strong>Purpose / Account:</strong> <span>Monthly Salary & Allowances</span></div>
                  </div>
                  <div className="text-end">
                    <div><strong>Date:</strong> <span className="font-mono">{new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</span></div>
                    <div><strong>Payment Mode:</strong> <span className="font-bold font-mono uppercase">CASH DISBURSEMENT</span></div>
                    <div><strong>Branch:</strong> <span>{settings.businessName || 'Main Store'}</span></div>
                  </div>
                </div>

                {/* Amount Table */}
                <table className="w-full border-collapse border border-slate-900 text-[10px]">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-900 font-bold">
                      <th className="border border-slate-900 py-1 px-2 text-start">Particulars / Description</th>
                      <th className="border border-slate-900 py-1 px-2 text-end">Amount ({settings.currencySymbol || 'Rs'})</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-slate-900 py-1 px-2 font-medium">Basic Monthly Salary (September 2026)</td>
                      <td className="border border-slate-900 py-1 px-2 text-end font-mono font-bold">38,000.00</td>
                    </tr>
                    <tr>
                      <td className="border border-slate-900 py-1 px-2 font-medium text-emerald-700">Special Counter Incentive & Bonus</td>
                      <td className="border border-slate-900 py-1 px-2 text-end font-mono font-bold text-emerald-700">+ 2,000.00</td>
                    </tr>
                    <tr>
                      <td className="border border-slate-900 py-1 px-2 font-medium text-rose-700">Advance Salary Recovery / Deduction</td>
                      <td className="border border-slate-900 py-1 px-2 text-end font-mono font-bold text-rose-700">- 4,500.00</td>
                    </tr>
                    <tr className="bg-slate-100 font-bold border-t-2 border-slate-900">
                      <td className="border border-slate-900 py-1.5 px-2 text-start font-black">NET PAYABLE AMOUNT (صاف ادا شدہ رقم)</td>
                      <td className="border border-slate-900 py-1.5 px-2 text-end font-mono font-black text-sm text-slate-950">
                        {formatMoney(35500, settings)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Amount in words */}
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-[10px]">
                  <strong>Amount in Words:</strong> <span className="italic">Thirty-Five Thousand Five Hundred Rupees Only</span>
                </div>

                {/* Urdu Declaration */}
                {voucherConfig.showUrduDeclaration && (
                  <div dir="rtl" className="p-2 rounded-lg bg-slate-50 border border-slate-300 text-end font-urdu text-[11px] leading-relaxed text-slate-800">
                    <p className="whitespace-pre-wrap break-words">{voucherConfig.urduDeclarationText}</p>
                  </div>
                )}

                {/* Signature Rows */}
                <div className="pt-6 grid grid-cols-4 gap-2 text-[9px] text-center font-bold text-slate-700">
                  <div>
                    <div className="border-b border-slate-900 mb-1"></div>
                    <span>{voucherConfig.preparedByTitle}</span>
                  </div>
                  <div>
                    <div className="border-b border-slate-900 mb-1"></div>
                    <span>{voucherConfig.checkedByTitle}</span>
                  </div>
                  <div>
                    <div className="border-b border-slate-900 mb-1"></div>
                    <span>{voucherConfig.approvedByTitle}</span>
                  </div>
                  <div>
                    <div className="border-b border-slate-900 mb-1"></div>
                    <span>{voucherConfig.receivedByTitle}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {activeTab === 'business_profile' && (
        <form onSubmit={handleSave} className="space-y-6 text-xs max-w-4xl">
          {/* SECTION 1: SOFTWARE BRAND IDENTITY & THEME */}
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <span className="text-base">✨</span>
                  <span>Software & Brand Identity (سافٹ ویئر برانڈنگ و تھیم کلر)</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Customize the software brand name, subtitle, and color theme displayed on Login Screen, Navigation Header, and Mobile Drawer.
                </p>
              </div>
              <span className="self-start px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                Live Dynamic Sync
              </span>
            </div>

            {/* LIVE PREVIEW CARD */}
            <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
              <div className="text-[10px] uppercase font-bold tracking-wider text-slate-400 flex items-center justify-between">
                <span>👁️ Live Brand Preview (Login & Header Display)</span>
                <span className="text-[9px] text-slate-500">Updates live as you type</span>
              </div>
              {(() => {
                const previewStyles = getBrandStyles(settings);
                return (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-slate-900/90 border border-slate-800">
                    <div className="flex items-center gap-3">
                      <BrandLogo
                        settings={settings}
                        baseHeight={48}
                        fallback={(
                          <div
                            className={`w-12 h-12 rounded-2xl flex items-center justify-center text-2xl font-black text-white shadow-lg transition-all ${previewStyles.crossBgClass} ${previewStyles.crossShadowClass}`}
                            style={previewStyles.crossInlineStyle}
                          >
                            ✚
                          </div>
                        )}
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 
                            className={`text-xl font-black tracking-wider transition-all ${previewStyles.titleGradientClass}`}
                            style={previewStyles.titleInlineStyle}
                          >
                            {previewStyles.brandName || 'PHARMIGO'}
                          </h4>
                          <span 
                            className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${previewStyles.badgeClass}`}
                            style={previewStyles.badgeInlineStyle}
                          >
                            ACTIVE BRAND
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-blue-200 mt-0.5">
                          {previewStyles.subtitle}
                        </p>
                        <p className="text-[10px] text-slate-400 font-medium">
                          {previewStyles.tagline}
                        </p>
                      </div>
                    </div>
                    <div className="text-right hidden md:block">
                      <span className="text-[10px] font-mono text-slate-400 block">Theme Palette:</span>
                      <span 
                        className={`text-xs font-extrabold uppercase ${previewStyles.accentTextClass}`}
                        style={previewStyles.accentTextInlineStyle}
                      >
                        {settings.brandTheme === 'custom' ? 'Custom Gradient' : (BRAND_COLOR_PRESETS[settings.brandTheme as keyof typeof BRAND_COLOR_PRESETS]?.name || 'Emerald Teal')}
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Inputs: Brand Name, Subtitle, Tagline */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 font-bold">
                  Software / Brand Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. PHARMIGO or Life Pharmacy"
                  value={settings.brandName ?? settings.businessName ?? 'PHARMIGO'}
                  onChange={e => setSettings({ ...settings, brandName: e.target.value })}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-extrabold tracking-wide focus:ring-2 focus:ring-emerald-500"
                />
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                  Shown as main logo title across app & login
                </p>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 font-bold">
                  Brand Subtitle (Parent Company)
                </label>
                <input
                  type="text"
                  placeholder="e.g. by HS Enterprises"
                  value={settings.businessSubtitle ?? 'by HS Enterprises'}
                  onChange={e => setSettings({ ...settings, businessSubtitle: e.target.value })}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold focus:ring-2 focus:ring-emerald-500"
                />
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                  Shown under brand name on login & header
                </p>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 font-bold">
                  Slogan / Tagline
                </label>
                <input
                  type="text"
                  placeholder="e.g. Smart Pharmacy Management Simplified."
                  value={settings.tagline ?? 'Smart Pharmacy Management Simplified.'}
                  onChange={e => setSettings({ ...settings, tagline: e.target.value })}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-medium focus:ring-2 focus:ring-emerald-500"
                />
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                  Tagline shown on login screen hero
                </p>
              </div>
            </div>

            {/* Quick Sync Button */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
              <div className="flex items-center gap-2">
                <span className="text-emerald-500 font-bold">🔗</span>
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  Sync Brand Name with Official Store/Bill Name
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const bName = settings.brandName || settings.businessName || 'PHARMIGO';
                  setSettings({
                    ...settings,
                    businessName: bName,
                    thermalSlip: {
                      ...(settings.thermalSlip || DEFAULT_THERMAL_SLIP_CONFIG),
                      pharmacyName: bName,
                    },
                    a4Memo: {
                      ...(settings.a4Memo || DEFAULT_A4_MEMO_CONFIG),
                      watermarkText: bName,
                    }
                  });
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold text-[10px] border border-emerald-500/30 transition-colors cursor-pointer"
              >
                Copy to Store & Bill Name ➔
              </button>
            </div>

            {/* Store Logo Upload + Scale (POS billing / receipts / header) */}
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="block text-slate-700 dark:text-slate-300 font-bold">
                🖼️ Store Logo — POS Billing, Receipts & Header (لوگو اپ لوڈ اور سائز)
              </label>
              <div className="flex flex-col sm:flex-row gap-4">
                <div className="shrink-0 w-full sm:w-56 h-28 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center p-3 overflow-hidden">
                  {settings.logoDataUrl ? (
                    <img
                      src={settings.logoDataUrl}
                      alt="Store logo preview"
                      style={{ height: `${logoHeightPx(48, settings.logoScale)}px`, width: 'auto', maxWidth: '100%', objectFit: 'contain' }}
                      draggable={false}
                    />
                  ) : (
                    <span className="text-[10px] text-slate-400 font-semibold text-center">No logo — text branding shown<br />(کوئی لوگو نہیں)</span>
                  )}
                </div>
                <div className="flex-1 space-y-3 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={logoFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={handleLogoUpload}
                    />
                    <button
                      type="button"
                      onClick={() => logoFileInputRef.current?.click()}
                      className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" /> Logo Upload (PNG/JPG/WebP)
                    </button>
                    {settings.logoDataUrl && (
                      <button
                        type="button"
                        onClick={handleRemoveLogo}
                        className="px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold text-[11px] border border-rose-500/30 flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove Logo
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Bari image bhi chalegi — upload par khud 1024px tak chhoti ho jati hai, PNG transparency mehfooz rehti hai. (Large images auto-shrink to 1024px; PNG transparency is kept.)
                  </p>
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Logo Scale (سائز)</span>
                      <span className="text-[11px] font-black text-emerald-600 dark:text-emerald-400">{clampLogoScale(settings.logoScale)}%</span>
                    </div>
                    <input
                      type="range"
                      min={LOGO_SCALE_MIN}
                      max={LOGO_SCALE_MAX}
                      step={5}
                      value={clampLogoScale(settings.logoScale)}
                      onChange={e => setSettings({ ...settings, logoScale: clampLogoScale(Number(e.target.value)) })}
                      className="w-full accent-emerald-500 cursor-pointer"
                      aria-label="Logo scale percent"
                    />
                    <div className="flex justify-between text-[9px] text-slate-400 font-semibold">
                      <span>{LOGO_SCALE_MIN}% chhota</span><span>100% normal</span><span>{LOGO_SCALE_MAX}% bara</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Receipt Position:</span>
                    {(['left', 'center'] as const).map(pos => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() => setSettings({ ...settings, logoPosition: pos })}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                          (settings.logoPosition || 'center') === pos
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {pos === 'left' ? 'Left (بائیں)' : 'Center (درمیان)'}
                      </button>
                    ))}
                  </div>
                  {logoStatus && (
                    <p className={`text-[11px] font-semibold ${logoStatus.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {logoStatus.text}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Sidebar Background — art behind the glass sidebar (Awais style) */}
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="block text-slate-700 dark:text-slate-300 font-bold">
                🖼️ Sidebar Background — Glass ke Peeche Tasveer (سائیڈ بار پس منظر)
              </label>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                Sidebar ke glass ke peeche konsi tasveer dikhe — default dawai wali art, apni image, store logo, brand name, ya bilkul plain. Save karne par sidebar foran badal jayega. (Choose what shows behind the sidebar glass; applies on Save.)
              </p>
              <div className="flex flex-col lg:flex-row gap-4">
                <div className="flex-1 space-y-3 min-w-0">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {([
                      { id: 'default', label: 'Default Art', hint: 'Dawai wali art (mortar/herbs)' },
                      { id: 'custom', label: 'Custom Image', hint: 'Apni tasveer upload karen' },
                      { id: 'logo', label: 'Logo', hint: 'Store logo bara, halka sa' },
                      { id: 'brand', label: 'Brand Name', hint: 'Naam watermark style me' },
                      { id: 'none', label: 'None (Plain Glass)', hint: 'Sirf glass, koi tasveer nahi' },
                    ] as Array<{ id: SidebarBgMode; label: string; hint: string }>).map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSettings(prev => ({ ...prev, sidebarBgMode: opt.id }))}
                        className={`p-2.5 rounded-xl border text-start transition-all cursor-pointer ${
                          normalizeSidebarBgMode(settings.sidebarBgMode) === opt.id
                            ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/40 ring-2 ring-emerald-500/30'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="text-[11px] font-bold block leading-tight text-slate-800 dark:text-slate-200">{opt.label}</span>
                        <span className="text-[9px] text-slate-400 block mt-0.5">{opt.hint}</span>
                      </button>
                    ))}
                  </div>

                  {normalizeSidebarBgMode(settings.sidebarBgMode) === 'custom' && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={sidebarBgImageInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={handleSidebarBgImageUpload}
                        />
                        <button
                          type="button"
                          onClick={() => sidebarBgImageInputRef.current?.click()}
                          className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Upload className="w-3.5 h-3.5" /> Background Image Upload (PNG/JPG/WebP)
                        </button>
                        {settings.sidebarBgImageDataUrl && (
                          <button
                            type="button"
                            onClick={handleRemoveSidebarBgImage}
                            className="px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold text-[11px] border border-rose-500/30 flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Remove Image
                          </button>
                        )}
                      </div>
                      {settings.sidebarBgImageDataUrl ? (
                        <img
                          src={settings.sidebarBgImageDataUrl}
                          alt="Sidebar background preview"
                          className="h-20 w-auto max-w-full rounded-xl border border-slate-200 dark:border-slate-700 object-cover"
                          draggable={false}
                        />
                      ) : (
                        <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                          Abhi koi image upload nahi — tab tak Default Art dikhega. (No image yet — Default Art shows until you upload one.)
                        </p>
                      )}
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        Bari image bhi chalegi — upload par khud 1024px tak chhoti ho jati hai. Gehri/dark tasveer behtar lagegi. (Large images auto-shrink to 1024px; dark images look best.)
                      </p>
                    </div>
                  )}

                  {normalizeSidebarBgMode(settings.sidebarBgMode) === 'logo' && !settings.logoDataUrl && (
                    <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      Pehle upar Store Logo upload karen — tab tak Default Art dikhega. (Upload a Store Logo above first — Default Art shows until then.)
                    </p>
                  )}

                  {normalizeSidebarBgMode(settings.sidebarBgMode) === 'brand' && (
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      Brand name sidebar ke kinare par bare halke harfon me dikhega: <span className="font-bold text-slate-700 dark:text-slate-300">{(settings.brandName || settings.businessName || 'PHARMIGO').toUpperCase()}</span>
                    </p>
                  )}

                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Visibility (tasveer kitni saaf dikhe)</span>
                      <span className="text-[11px] font-black text-emerald-600 dark:text-emerald-400">{clampSidebarBgVisibility(settings.sidebarBgVisibility)}%</span>
                    </div>
                    <input
                      type="range"
                      min={SIDEBAR_BG_VISIBILITY_MIN}
                      max={SIDEBAR_BG_VISIBILITY_MAX}
                      step={5}
                      value={clampSidebarBgVisibility(settings.sidebarBgVisibility)}
                      onChange={e => setSettings({ ...settings, sidebarBgVisibility: clampSidebarBgVisibility(Number(e.target.value)) })}
                      className="w-full accent-emerald-500 cursor-pointer"
                      aria-label="Sidebar background visibility percent"
                    />
                    <div className="flex justify-between text-[9px] text-slate-400 font-semibold">
                      <span>0% chhupa hua</span><span>50% halka</span><span>100% poora saaf</span>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                      Visibility jitni bhi ho, menu ke harf hamesha saaf parhe jayenge — dark glass layer hamesha rehti hai. (Nav text stays readable at any visibility.)
                    </p>
                  </div>

                  {sidebarBgImageStatus && (
                    <p className={`text-[11px] font-semibold ${sidebarBgImageStatus.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {sidebarBgImageStatus.text}
                    </p>
                  )}
                </div>

                {/* Live mini-sidebar preview (same glass layers as the real sidebar) */}
                <div className="shrink-0">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1.5">Live Preview</span>
                  {(() => {
                    const previewBg = resolveSidebarBg(settings);
                    return (
                      <div
                        className="glass-sidebar dark preserve-dark relative w-44 h-72 rounded-2xl overflow-hidden flex flex-col p-3 select-none"
                        style={sidebarBgCssVars(previewBg) as React.CSSProperties}
                        data-sidebar-bg-preview={previewBg.effectiveMode}
                      >
                        {previewBg.brandText && (
                          <div aria-hidden="true" className="sidebar-brand-watermark" style={{ opacity: previewBg.watermarkOpacity }}>
                            {previewBg.brandText}
                          </div>
                        )}
                        <div className="flex items-center gap-2 pb-2 border-b border-white/10">
                          <span className="w-6 h-6 rounded-lg bg-emerald-600 text-white text-[11px] font-black flex items-center justify-center">✚</span>
                          <span className="text-[11px] font-extrabold text-white truncate">{settings.brandName || settings.businessName || 'PHARMIGO'}</span>
                        </div>
                        <div className="mt-2 space-y-1 text-[10px] font-semibold">
                          <div className="px-2 py-1.5 rounded-lg bg-emerald-600 text-white">Dashboard</div>
                          <div className="px-2 py-1.5 rounded-lg text-slate-200">POS / Billing</div>
                          <div className="px-2 py-1.5 rounded-lg text-slate-200">Inventory</div>
                          <div className="px-2 py-1.5 rounded-lg text-slate-200">Grahak aur Khata</div>
                          <div className="px-2 py-1.5 rounded-lg text-slate-200">Reports</div>
                        </div>
                        <div className="mt-auto text-[9px] text-slate-400 font-semibold">Sidebar preview — asal sidebar Save ke baad aisa dikhega</div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>

            {/* Brand Color Theme Palette Selector */}
            <div className="space-y-3 pt-2">
              <label className="block text-slate-700 dark:text-slate-300 font-bold">
                🎨 Brand Theme Palette & Accent Colors (تھیم کلر اور فونٹ رنگ)
              </label>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                {(Object.keys(BRAND_COLOR_PRESETS) as Array<keyof typeof BRAND_COLOR_PRESETS>).map(key => {
                  const p = BRAND_COLOR_PRESETS[key];
                  const isSelected = (settings.brandTheme || 'emerald') === key;
                  return (
                    <button
                      type="button"
                      key={key}
                      onClick={() => setSettings({ ...settings, brandTheme: key })}
                      className={`p-2.5 rounded-xl border flex flex-col items-center gap-2 transition-all cursor-pointer ${
                        isSelected 
                          ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/40 ring-2 ring-emerald-500/30' 
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div 
                        className="w-8 h-8 rounded-lg shadow-sm flex items-center justify-center text-white text-xs font-black"
                        style={{ background: `linear-gradient(135deg, ${p.primaryHex}, ${p.secondaryHex})` }}
                      >
                        ✚
                      </div>
                      <div className="text-center">
                        <span className="text-[11px] font-bold block leading-tight text-slate-800 dark:text-slate-200">
                          {p.name.split(' ')[0]}
                        </span>
                        <span className="text-[9px] text-slate-400 block font-urdu">
                          {p.nameUr}
                        </span>
                      </div>
                    </button>
                  );
                })}

                {/* Custom Color Option */}
                <button
                  type="button"
                  onClick={() => setSettings({ ...settings, brandTheme: 'custom' })}
                  className={`p-2.5 rounded-xl border flex flex-col items-center gap-2 transition-all cursor-pointer ${
                    settings.brandTheme === 'custom'
                      ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/40 ring-2 ring-emerald-500/30'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div 
                    className="w-8 h-8 rounded-lg shadow-sm flex items-center justify-center text-white text-xs font-black border border-white/20"
                    style={{ background: `linear-gradient(135deg, ${settings.brandCustomColor || '#10b981'}, ${settings.brandCustomColorEnd || '#14b8a6'})` }}
                  >
                    🎨
                  </div>
                  <div className="text-center">
                    <span className="text-[11px] font-bold block leading-tight text-slate-800 dark:text-slate-200">
                      Custom Hex
                    </span>
                    <span className="text-[9px] text-slate-400 block">
                      {tr4('Custom', 'اپنی مرضی')}
                    </span>
                  </div>
                </button>
              </div>

              {/* Custom Color Pickers (Visible when custom theme is selected) */}
              {settings.brandTheme === 'custom' && (
                <div className="p-4 rounded-2xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-4 animate-in fade-in duration-150">
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold text-[11px]">
                      Primary Gradient Start
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={settings.brandCustomColor || '#10b981'}
                        onChange={e => setSettings({ ...settings, brandCustomColor: e.target.value })}
                        className="w-9 h-9 rounded-lg cursor-pointer border-0 bg-transparent p-0"
                      />
                      <input
                        type="text"
                        value={settings.brandCustomColor || '#10b981'}
                        onChange={e => setSettings({ ...settings, brandCustomColor: e.target.value })}
                        className="flex-1 py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white font-mono text-xs font-bold"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold text-[11px]">
                      Secondary Gradient End
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={settings.brandCustomColorEnd || '#14b8a6'}
                        onChange={e => setSettings({ ...settings, brandCustomColorEnd: e.target.value })}
                        className="w-9 h-9 rounded-lg cursor-pointer border-0 bg-transparent p-0"
                      />
                      <input
                        type="text"
                        value={settings.brandCustomColorEnd || '#14b8a6'}
                        onChange={e => setSettings({ ...settings, brandCustomColorEnd: e.target.value })}
                        className="flex-1 py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white font-mono text-xs font-bold"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold text-[11px]">
                      Font Accent Color
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={settings.brandTextColor || '#34d399'}
                        onChange={e => setSettings({ ...settings, brandTextColor: e.target.value })}
                        className="w-9 h-9 rounded-lg cursor-pointer border-0 bg-transparent p-0"
                      />
                      <input
                        type="text"
                        value={settings.brandTextColor || '#34d399'}
                        onChange={e => setSettings({ ...settings, brandTextColor: e.target.value })}
                        className="flex-1 py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white font-mono text-xs font-bold"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* SECTION 2: LOGIN SCREEN HERO STOREFRONT IMAGE & CUSTOM BRANDING */}
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-emerald-500" />
                  <span>Main Login Screen Storefront Image (مرکزی لاگ ان اسکرین تصویر)</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Customize the front photo displayed on the login page. Upload your pharmacy billboard, storefront, or interior image.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {settings.loginHeroImage ? (
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                    ✓ Custom Photo Active
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 text-[10px] font-bold">
                    Default Storefront Active
                  </span>
                )}
              </div>
            </div>

            {imageUploadStatus && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span>{imageUploadStatus}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
              {/* Left Column: Live Frame Preview */}
              <div className="space-y-2">
                <div className="text-[10px] uppercase font-bold tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
                  <span>👁️ Login Page Live Appearance</span>
                  <span className="text-[9px] font-mono">Aspect Ratio: 16:9 Card</span>
                </div>
                <div className="relative rounded-2xl overflow-hidden border-2 border-slate-300 dark:border-slate-700 shadow-xl bg-slate-950 aspect-[16/9] flex items-center justify-center group">
                  <img
                    src={settings.loginHeroImage && settings.loginHeroImage.trim() !== '' ? settings.loginHeroImage : './assets/pharmigo_store_1.jpg'}
                    alt="Login Hero Preview"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = './assets/pharmigo_store_1.png';
                    }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent pointer-events-none" />
                  <div className="absolute bottom-3 start-3 end-3 flex items-center justify-between pointer-events-none text-white">
                    <div>
                      <p className="text-xs font-black tracking-wide drop-shadow-md">
                        {settings.brandName || settings.businessName || 'PHARMIGO'}
                      </p>
                      <p className="text-[9.5px] text-blue-200/90 font-medium drop-shadow-sm">
                        {settings.tagline || 'Smart Pharmacy Management Simplified.'}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md text-[9px] font-mono text-emerald-400 border border-white/10">
                      Live Login Preview
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Column: Upload Controls & Actions */}
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-3">
                  <label className="block text-slate-700 dark:text-slate-300 font-bold text-xs">
                    📤 Upload Custom Pharmacy Image / فوٹو اپلوڈ کریں
                  </label>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Select any photo from your computer or phone (JPG, PNG, WebP). The system will automatically optimize and fit it to the login screen.
                  </p>

                  <input
                    type="file"
                    ref={heroFileInputRef}
                    accept="image/*"
                    className="hidden"
                    onChange={handleHeroImageUpload}
                  />

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => heroFileInputRef.current?.click()}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-2 shadow-md shadow-emerald-600/20 transition-all cursor-pointer hover:scale-[1.02]"
                    >
                      <Upload className="w-4 h-4 stroke-[2.5]" />
                      <span>Choose Image File (تصویر منتخب کریں)</span>
                    </button>

                    {settings.loginHeroImage && (
                      <button
                        type="button"
                        onClick={handleResetHeroImage}
                        className="px-3.5 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-rose-500/20 hover:text-rose-400 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                        title="Restore Default Image"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset to Default (ڈیفالٹ تصویر)</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Direct Image URL input */}
                <div className="space-y-1.5">
                  <label className="block text-slate-700 dark:text-slate-300 font-bold text-[11px]">
                    🌐 Or Custom Image Web URL (یا تصویر کا آن لائن لنک)
                  </label>
                  <input
                    type="text"
                    value={settings.loginHeroImage || ''}
                    onChange={e => setSettings({ ...settings, loginHeroImage: e.target.value })}
                    placeholder="https://... or ./assets/..."
                    className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                  />
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Image is automatically saved across the app and displayed on the login page once you click "Save Settings" below.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 3: OFFICIAL PHARMACY PROFILE & LICENSING */}
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
            <h3 className="text-sm font-black text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3">
              Official Pharmacy Store Profile & Licensing Information (سرکاری رجسٹریشن و بلنگ تفصیلات)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">Store Name (English) *</label>
                <input
                  type="text"
                  required
                  value={settings.businessName}
                  onChange={e => setSettings({ ...settings, businessName: e.target.value })}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">Store Name (Urdu / اردو نام)</label>
                <input
                  type="text"
                  value={settings.businessNameUr}
                  onChange={e => setSettings({ ...settings, businessNameUr: e.target.value })}
                  placeholder={tr4('Write your pharmacy name in Urdu (optional)', 'اپنی فارمیسی کا اردو نام لکھیں (اختیاری)')}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-urdu font-bold text-end"
                  dir="rtl"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">Drug Sale License No (optional — license milne par likhen)</label>
                <input
                  type="text"
                  placeholder="DSL-XXXX-XXXX"
                  value={settings.drugLicenseNo}
                  onChange={e => setSettings({ ...settings, drugLicenseNo: e.target.value })}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-emerald-500"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">Phone / Helpline *</label>
                <input
                  type="text"
                  required
                  value={settings.phone}
                  onChange={e => setSettings({ ...settings, phone: e.target.value })}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">WhatsApp Number (واٹس ایپ)</label>
                <input
                  type="text"
                  value={settings.whatsapp || ''}
                  onChange={e => setSettings({ ...settings, whatsapp: e.target.value })}
                  placeholder="e.g. +92 300 1234567"
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">Email Address</label>
                <input
                  type="email"
                  value={settings.email}
                  onChange={e => setSettings({ ...settings, email: e.target.value })}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">NTN Number</label>
                <input
                  type="text"
                  value={settings.ntn}
                  onChange={e => setSettings({ ...settings, ntn: e.target.value })}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">STRN / Sales Tax Reg No</label>
                <input
                  type="text"
                  value={settings.strn}
                  onChange={e => setSettings({ ...settings, strn: e.target.value })}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">Address *</label>
              <input
                type="text"
                required
                value={settings.address}
                onChange={e => setSettings({ ...settings, address: e.target.value })}
                className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* SECTION 3: INTERNATIONAL MULTI-CURRENCY & REGIONAL BILLING STANDARDS */}
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Globe className="w-4 h-4 text-emerald-500" />
                  <span>International Multi-Currency & Regional Billing Standards</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr4('International currency, decimal points and regional tax settings (UAE VAT, Saudi ZATCA, PKR, USD, EUR, etc.)', 'بین الاقوامی کرنسی، ڈیسیمل پوائنٹس اور علاقائی ٹیکس سیٹنگز (UAE VAT, Saudi ZATCA, PKR, USD, EUR, etc.)')}
                </p>
              </div>
              <span className="self-start px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                Global Enterprise Standard
              </span>
            </div>

            {/* Display & Localization Style (انٹرنیشنل بمقابلہ پاکستانی انداز) */}
            <div className="space-y-2 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <label className="block text-slate-800 dark:text-slate-200 font-black text-xs">
                  🌐 Display & Localization Style (انٹرفیس اور پرنٹ کا انداز)
                </label>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 font-bold">
                  {language === 'ru' ? 'Roman Urdu' : displayMode === 'international' ? 'Pure International English' : displayMode === 'urdu' ? 'Pure Urdu RTL' : 'Bilingual Pakistan'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr4('If you use the software abroad (USA, UK, UAE, etc.), choose Pure International English so no Urdu word appears on any screen or slip.', 'اگر آپ سافٹ ویئر بیرونِ ملک (USA, UK, UAE, etc.) استعمال کر رہے ہیں تو \'Pure International English\' منتخب کریں تاکہ کسی بھی اسکرین یا سلپ پر کوئی اردو لفظ ظاہر نہ ہو۔')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setLanguage('en');
                    setDisplayMode('international');
                    setSettings(prev => ({ ...prev, displayMode: 'international' }));
                  }}
                  className={`p-3 rounded-xl border text-start transition-all cursor-pointer ${
                    displayMode === 'international' && language !== 'ru'
                      ? 'border-emerald-500 bg-emerald-500/10 ring-2 ring-emerald-500/30'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <div className="font-black text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>🇺🇸</span> Pure International English
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">
                    100% English only. Zero Urdu brackets, clean international thermal slips and A4 invoices.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLanguage('en');
                    setDisplayMode('bilingual');
                    setSettings(prev => ({ ...prev, displayMode: 'bilingual' }));
                  }}
                  className={`p-3 rounded-xl border text-start transition-all cursor-pointer ${
                    displayMode === 'bilingual'
                      ? 'border-emerald-500 bg-emerald-500/10 ring-2 ring-emerald-500/30'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <div className="font-black text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>🇵🇰</span> Bilingual Pakistan Mode
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">
                    English with Urdu subtitles in brackets (پرچون، اسٹور، رسید) for local pharmacy staff.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLanguage('ur');
                    setDisplayMode('urdu');
                    setSettings(prev => ({ ...prev, displayMode: 'urdu' }));
                  }}
                  className={`p-3 rounded-xl border text-start transition-all cursor-pointer ${
                    displayMode === 'urdu'
                      ? 'border-emerald-500 bg-emerald-500/10 ring-2 ring-emerald-500/30'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <div className="font-black text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>🇵🇰</span> مکمل اردو (Pure Urdu RTL)
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">
                    تمام مینیو اور رپورٹس مکمل نستعلیق اردو میں۔ دائیں سے بائیں (RTL) لے آؤٹ۔
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLanguage('ru');
                    setSettings(prev => ({ ...prev, displayMode: 'international' }));
                  }}
                  className={`p-3 rounded-xl border text-start transition-all cursor-pointer ${
                    language === 'ru'
                      ? 'border-emerald-500 bg-emerald-500/10 ring-2 ring-emerald-500/30'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <div className="font-black text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>🇵🇰</span> Roman Urdu
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">
                    Urdu labels in Latin script (Dawai, Khata, Baqaya) — asan parhai munshi aur cashier ke liye, LTR layout.
                  </div>
                </button>
              </div>
            </div>

            {/* 1-Click Country Presets */}
            <div className="space-y-2">
              <label className="block text-slate-700 dark:text-slate-300 font-bold text-xs">
                🌍 1-Click Country Presets (ایک کلک پر ملک منتخب کریں)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {COUNTRY_PRESETS.map(p => {
                  const isSelected = settings.countryPreset === p.id || (settings.currencyCode === p.currencyCode && !settings.countryPreset);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        const newMode = p.currencyCode === 'PKR' ? 'bilingual' : 'international';
                        setDisplayMode(newMode);
                        setSettings(prev => ({
                          ...prev,
                          countryPreset: p.id,
                          currencyCode: p.currencyCode,
                          currencySymbol: p.currencySymbol,
                          currencyPosition: p.currencyPosition,
                          currencyDecimalPlaces: p.currencyDecimalPlaces,
                          taxEnabled: p.taxEnabled,
                          taxName: p.taxName,
                          taxRate: p.taxRate,
                          dateFormat: p.dateFormat,
                          displayMode: newMode
                        }));
                      }}
                      className={`p-3 rounded-2xl border text-center transition-all cursor-pointer flex flex-col items-center gap-1.5 ${
                        isSelected
                          ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/40 ring-2 ring-emerald-500/30'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="text-2xl">{p.flag}</span>
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">{p.name}</span>
                      <span className="text-[10px] text-slate-400 font-mono font-bold">
                        {p.currencyCode} ({p.currencySymbol})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Standard Currency Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold text-[11px]">
                  Standard Currency List *
                </label>
                <select
                  value={settings.currencyCode || 'PKR'}
                  onChange={e => {
                    const found = SUPPORTED_CURRENCIES.find(c => c.code === e.target.value);
                    if (found) {
                      const newMode = found.code === 'PKR' ? 'bilingual' : 'international';
                      setDisplayMode(newMode);
                      setSettings(prev => ({
                        ...prev,
                        currencyCode: found.code,
                        currencySymbol: found.symbol,
                        currencyPosition: found.defaultPosition,
                        currencyDecimalPlaces: found.defaultDecimals,
                        countryPreset: found.code === 'PKR' ? 'PK' : found.code === 'AED' ? 'AE' : found.code === 'SAR' ? 'SA' : found.code === 'USD' ? 'US' : found.code === 'GBP' ? 'GB' : 'OTHER',
                        displayMode: newMode
                      }));
                    }
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                >
                  {SUPPORTED_CURRENCIES.map(c => (
                    <option key={c.code} value={c.code}>
                      {c.countryFlag} {c.code} — {c.name} ({c.symbol})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold text-[11px]">
                  Custom Currency Symbol *
                </label>
                <input
                  type="text"
                  required
                  value={settings.currencySymbol}
                  onChange={e => setSettings(prev => ({ ...prev, currencySymbol: e.target.value }))}
                  placeholder="e.g. Rs. or $ or AED"
                  className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold text-[11px]">
                  Symbol Position
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSettings(prev => ({ ...prev, currencyPosition: 'prefix' }))}
                    className={`py-2 px-3 rounded-xl border text-center font-bold text-[11px] transition-all cursor-pointer ${
                      (settings.currencyPosition || 'prefix') === 'prefix'
                        ? 'border-emerald-500 bg-emerald-500 text-white shadow-sm'
                        : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    Prefix ($100)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettings(prev => ({ ...prev, currencyPosition: 'suffix' }))}
                    className={`py-2 px-3 rounded-xl border text-center font-bold text-[11px] transition-all cursor-pointer ${
                      settings.currencyPosition === 'suffix'
                        ? 'border-emerald-500 bg-emerald-500 text-white shadow-sm'
                        : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    Suffix (100 AED)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold text-[11px]">
                  Decimal Precision
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSettings(prev => ({ ...prev, currencyDecimalPlaces: 0 }))}
                    className={`py-2 px-3 rounded-xl border text-center font-bold text-[11px] transition-all cursor-pointer ${
                      settings.currencyDecimalPlaces === 0
                        ? 'border-emerald-500 bg-emerald-500 text-white shadow-sm'
                        : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    0 (1,250)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettings(prev => ({ ...prev, currencyDecimalPlaces: 2 }))}
                    className={`py-2 px-3 rounded-xl border text-center font-bold text-[11px] transition-all cursor-pointer ${
                      (settings.currencyDecimalPlaces ?? 2) === 2
                        ? 'border-emerald-500 bg-emerald-500 text-white shadow-sm'
                        : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    2 (1,250.00)
                  </button>
                </div>
              </div>
            </div>

            {/* LIVE MULTI-CURRENCY PREVIEW CARD */}
            <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
              <div className="text-[10px] uppercase font-bold tracking-wider text-slate-400 flex items-center justify-between">
                <span>👁️ Live Currency & Billing Preview (براہ راست پیش نظارہ)</span>
                <span className="text-[9px] text-emerald-400 font-mono font-bold">
                  Active Code: {settings.currencyCode || 'PKR'} • Symbol: {settings.currencySymbol}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800/80 space-y-1">
                  <span className="text-[10px] text-slate-400 block font-semibold">💊 Retail POS Bill (Panadol x2)</span>
                  <span className="text-base font-black font-mono text-emerald-400 block">
                    {formatCurrency(180, settings)}
                  </span>
                  <span className="text-[9px] text-slate-500">Retail Dispensing Invoice</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800/80 space-y-1">
                  <span className="text-[10px] text-slate-400 block font-semibold">📦 Wholesale Batch (Augmentin x10)</span>
                  <span className="text-base font-black font-mono text-cyan-400 block">
                    {formatCurrency(3450, settings)}
                  </span>
                  <span className="text-[9px] text-slate-500">Distributor Purchase Entry</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800/80 space-y-1">
                  <span className="text-[10px] text-slate-400 block font-semibold">💼 Staff Monthly Salary Slip</span>
                  <span className="text-base font-black font-mono text-purple-400 block">
                    {formatCurrency(45000, settings)}
                  </span>
                  <span className="text-[9px] text-slate-500">Payroll Disbursement</span>
                </div>
              </div>
            </div>

            {/* Regional Tax / VAT Billing Engine */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white text-xs">
                    Regional Tax / VAT Billing Engine (علاقائی ٹیکس اور ویٹ سسٹم)
                  </h4>
                  <p className="text-[10px] text-slate-500">
                    Enable standard tax calculation on retail POS, invoices, and supplier bills (e.g. 5% UAE VAT, 15% Saudi VAT, GST).
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.taxEnabled || false}
                    onChange={e => setSettings(prev => ({ ...prev, taxEnabled: e.target.checked }))}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {settings.taxEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-700">
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold text-[10px]">
                      Tax Name / Title
                    </label>
                    <input
                      type="text"
                      value={settings.taxName || 'VAT'}
                      onChange={e => setSettings(prev => ({ ...prev, taxName: e.target.value }))}
                      placeholder="e.g. VAT or GST"
                      className="w-full py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white font-bold text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold text-[10px]">
                      Tax Rate (%)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={settings.taxRate ?? 5}
                      onChange={e => setSettings(prev => ({ ...prev, taxRate: parseFloat(e.target.value) || 0 }))}
                      className="w-full py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white font-mono font-bold text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 mb-1 font-bold text-[10px]">
                      Tax / TRN Registration No
                    </label>
                    <input
                      type="text"
                      value={settings.taxRegistrationNo || ''}
                      onChange={e => setSettings(prev => ({ ...prev, taxRegistrationNo: e.target.value }))}
                      placeholder="e.g. TRN 100234567800003"
                      className="w-full py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white font-mono text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 👑 VIP Enterprise & Doctor Commission Modules */}
            <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-transparent border border-amber-500/30 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-black text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                    <span>👑</span>
                    <span>VIP Doctor & Referral Commission Tracker (ڈاکٹر و ریفرل کمیشن مینیجر)</span>
                  </h4>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Enable referral commission ledger for partner doctors and clinics. Calculates exact monthly dues and sends WhatsApp statements.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.enableVipCommission ?? true}
                    onChange={e => setSettings(prev => ({ ...prev, enableVipCommission: e.target.checked }))}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                </label>
              </div>

              {(settings.enableVipCommission ?? true) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-amber-500/20">
                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-bold text-[10px]">
                      Default Doctor Commission Rate (%) / طے شدہ کمیشن فیصد
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="50"
                      value={settings.defaultDoctorCommissionPercent ?? 7}
                      onChange={e => setSettings(prev => ({ ...prev, defaultDoctorCommissionPercent: parseFloat(e.target.value) || 0 }))}
                      placeholder="e.g. 7%"
                      className="w-full py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-500/30 text-slate-900 dark:text-white font-mono font-bold text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-bold text-[10px]">
                      Customer Loyalty & Reward Points (کسٹمر پوائنٹس)
                    </label>
                    <div className="flex items-center justify-between p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">1 Point per Rs. 100 sale</span>
                      <input
                        type="checkbox"
                        checked={settings.enableVipCustomerLoyaltyPoints ?? true}
                        onChange={e => setSettings(prev => ({ ...prev, enableVipCustomerLoyaltyPoints: e.target.checked }))}
                        className="rounded text-amber-500 focus:ring-amber-500 w-4 h-4 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* SECTION: ADMIN ACCOUNT PASSWORD & SECURITY */}
          <div className="p-5 rounded-3xl bg-slate-900/90 border border-emerald-500/30 space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-emerald-400" />
                <div>
                  <h3 className="text-xs font-black text-white">Admin Login Password &amp; Security (ایڈمن پاس ورڈ تبدیلی)</h3>
                  <p className="text-[11px] text-slate-400">Change the trial or default Admin password for secure store access.</p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-mono text-[10px]">User: admin</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">New Password</label>
                <input
                  type="password"
                  value={newAdminPwd}
                  onChange={e => setNewAdminPwd(e.target.value)}
                  placeholder="Min 4 characters"
                  className="w-full py-2 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Confirm Password</label>
                <input
                  type="password"
                  value={confirmAdminPwd}
                  onChange={e => setConfirmAdminPwd(e.target.value)}
                  placeholder="Repeat password"
                  className="w-full py-2 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs"
                />
              </div>
              <button
                type="button"
                onClick={handleChangeAdminPassword}
                className="py-2 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer"
              >
                Update Admin Password
              </button>
            </div>
            {pwdUpdateMsg && (
              <div className={`p-2 rounded-xl text-[11px] font-bold ${pwdUpdateMsg.ok ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'}`}>
                {pwdUpdateMsg.text}
              </div>
            )}
          </div>

          {/* Recovery Key card (admin only): hash-only on server, rotate with re-entry */}
          <RecoveryKeySettingsCard
            isAdmin={isSuperAdmin}
            defaultUsername="admin"
            onRotate={(u, p) => subscriptionService.rotateRecoveryKey(u, p)}
          />
          {rotatedRecoveryKey && (
            <RecoveryKeyGateOverlay
              recoveryKey={rotatedRecoveryKey}
              heading="Aap ki Nayi Recovery Key"
              proceedLabel="Band Karein"
              onProceed={() => setRotatedRecoveryKey('')}
            />
          )}

          <button
            type="submit"
            className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            {isSaved ? <Check className="w-4 h-4 stroke-[3]" /> : <Save className="w-4 h-4" />}
            <span>Save Store Profile</span>
          </button>
        </form>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: PHYSICAL COUNTERS & TERMINALS                                      */}
      {/* ========================================================================= */}
      {activeTab === 'counters' && (
        <div className="space-y-6 max-w-4xl">
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Monitor className="w-4 h-4 text-emerald-500" />
                  <span>Sales Counters & Terminals / کاؤنٹر ٹرمینلز مینجمنٹ</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Manage physical counters & wholesale desks. Staff members are assigned to these counters during account creation.
                </p>
              </div>
              <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20 font-bold self-start">
                {settings.availableCounters?.length || 0} Active Counters
              </span>
            </div>

            {/* List of existing counters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
              {(settings.availableCounters || []).map((cntr, idx) => (
                <div 
                  key={cntr}
                  className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 hover:border-emerald-500/40 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-xs font-bold text-emerald-600 dark:text-emerald-400 flex-shrink-0">
                      🖥️ {idx + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      {editingCounterOld === cntr ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={editingCounterNew}
                            onChange={e => setEditingCounterNew(e.target.value)}
                            className="w-full py-1 px-2 rounded-lg bg-white dark:bg-slate-900 border border-emerald-500 text-xs font-bold text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveEditCounter(cntr)}
                            className="p-1 rounded-lg bg-emerald-500 text-slate-950 font-black cursor-pointer"
                            title="Save Counter Name"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="text-xs font-black text-slate-900 dark:text-white break-words">{cntr}</div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">Terminal Station #{idx + 1}</div>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {editingCounterOld !== cntr && (
                      <button
                        type="button"
                        onClick={() => { setEditingCounterOld(cntr); setEditingCounterNew(cntr); }}
                        title={`Edit ${cntr}`}
                        className="p-1.5 rounded-lg hover:bg-amber-500/20 text-slate-400 hover:text-amber-500 transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {(settings.availableCounters?.length || 0) > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteCounter(cntr)}
                        title={`Delete ${cntr}`}
                        className="p-1.5 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Add New Counter Input */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="block text-slate-700 dark:text-slate-300 mb-1 font-bold text-xs">
                Add New Counter Terminal / نیا کاؤنٹر ٹرمینل شامل کریں
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCounterName}
                  onChange={e => setNewCounterName(e.target.value)}
                  placeholder="e.g. Counter 3 (Express) or Wholesale Agency Desk"
                  className="flex-1 py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={handleAddCounter}
                  className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 transition-all shadow-md shadow-emerald-500/15 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[3]" />
                  <span>Add Counter</span>
                </button>
              </div>
              {counterMessage && (
                <p className="text-[11px] text-emerald-500 mt-2 font-bold flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  <span>{counterMessage}</span>
                </p>
              )}
              {counterError && (
                <p className="text-[11px] text-rose-500 mt-2 font-bold flex items-center gap-1">
                  <span>{counterError}</span>
                </p>
              )}
              <ConfirmModal
                open={!!deleteCounterTarget}
                title="Counter Delete Karen?"
                message={deleteCounterTarget ? <>Kya aap waqai counter <strong>"{deleteCounterTarget}"</strong> remove karna chahte hain? Is counter par assign staff ko doosra counter select karna hoga.</> : ''}
                confirmLabel="Delete Counter"
                cancelLabel="Cancel"
                onConfirm={confirmDeleteCounter}
                onCancel={() => setDeleteCounterTarget(null)}
              />
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: LEGAL WARRANTY & RETURN POLICIES                                   */}
      {/* ========================================================================= */}
      {activeTab === 'legal_warranty' && (
        <form onSubmit={handleSave} className="space-y-6 text-xs max-w-4xl">
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
            <h3 className="text-sm font-black text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3">
              Statutory Drug Act 1976 Form 2-A Warranty & Terms
            </h3>

            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                Drug Act 1976 Form 2-A Compliance Warranty (قانونی وارنٹی تحریر)
              </label>
              <textarea
                rows={3}
                value={settings.act1aTerms}
                onChange={e => setSettings({ ...settings, act1aTerms: e.target.value })}
                className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                Full-Page A4 Cash Memo Terms & Conditions
              </label>
              <textarea
                rows={3}
                value={settings.invoiceOtherTerms}
                onChange={e => setSettings({ ...settings, invoiceOtherTerms: e.target.value })}
                className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs leading-relaxed"
              />
            </div>
          </div>

          {/* SECTION: ADMIN ACCOUNT PASSWORD & SECURITY */}
          <div className="p-5 rounded-3xl bg-slate-900/90 border border-emerald-500/30 space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-emerald-400" />
                <div>
                  <h3 className="text-xs font-black text-white">Admin Login Password &amp; Security (ایڈمن پاس ورڈ تبدیلی)</h3>
                  <p className="text-[11px] text-slate-400">Change the trial or default Admin password for secure store access.</p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-mono text-[10px]">User: admin</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">New Password</label>
                <input
                  type="password"
                  value={newAdminPwd}
                  onChange={e => setNewAdminPwd(e.target.value)}
                  placeholder="Min 4 characters"
                  className="w-full py-2 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Confirm Password</label>
                <input
                  type="password"
                  value={confirmAdminPwd}
                  onChange={e => setConfirmAdminPwd(e.target.value)}
                  placeholder="Repeat password"
                  className="w-full py-2 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs"
                />
              </div>
              <button
                type="button"
                onClick={handleChangeAdminPassword}
                className="py-2 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer"
              >
                Update Admin Password
              </button>
            </div>
            {pwdUpdateMsg && (
              <div className={`p-2 rounded-xl text-[11px] font-bold ${pwdUpdateMsg.ok ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'}`}>
                {pwdUpdateMsg.text}
              </div>
            )}
          </div>

          <button
            type="submit"
            className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            {isSaved ? <Check className="w-4 h-4 stroke-[3]" /> : <Save className="w-4 h-4" />}
            <span>Save Legal Warranty Terms</span>
          </button>
        </form>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: ERP & POS OPERATIONAL PREFERENCES                                  */}
      {/* ========================================================================= */}
      {activeTab === 'erp_preferences' && (
        <form onSubmit={handleSave} className="space-y-6 text-xs max-w-4xl">
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
            <h3 className="text-sm font-black text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3">
              Stock, Billing & System Operation Defaults
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                  Low Stock Threshold Alert (پیکس کی کم از کم حد)
                </label>
                <input
                  type="number"
                  min="1"
                  value={settings.lowStockAlert}
                  onChange={e => setSettings({ ...settings, lowStockAlert: parseInt(e.target.value) || 10 })}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                  Expiry Alert Threshold (دن — kitne din pehle alert)
                </label>
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={settings.expiryAlertDays ?? 90}
                  onChange={e => setSettings({ ...settings, expiryAlertDays: Math.max(1, Math.min(365, parseInt(e.target.value) || 90)) })}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                />
                <p className="text-[10px] text-slate-400 mt-1">Dashboard Expiry Alerts aur watchlist isi window se ginay jate hain.</p>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                  Default Payment Mode at POS Terminal
                </label>
                <select
                  value={settings.defaultPaymentMode}
                  onChange={e => setSettings({ ...settings, defaultPaymentMode: e.target.value as PaymentMode })}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                >
                  <option value="cash">Cash (کیش ادائیگی)</option>
                  <option value="card">Card (بینک کارڈ)</option>
                  <option value="split">Split (کیش + ڈیجیٹل)</option>
                  <option value="credit">Credit / Khata (ادھار کھاتہ)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <label className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between cursor-pointer">
                <div>
                  <span className="font-bold text-slate-900 dark:text-white block">
                    Allow Negative Stock Checkout
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Permits selling medicine even if system batch stock has not been inwarded yet.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.allowNegativeStock}
                  onChange={e => setSettings({ ...settings, allowNegativeStock: e.target.checked })}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
              </label>

              <label className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between cursor-pointer">
                <div>
                  <span className="font-bold text-slate-900 dark:text-white block">
                    Sound Effects & Audio Beeps
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Plays audio chime on barcode scan, bill checkout, and narcotic warnings.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.soundFxEnabled}
                  onChange={e => setSettings({ ...settings, soundFxEnabled: e.target.checked })}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
              </label>

              <label className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between cursor-pointer">
                <div>
                  <span className="font-bold text-slate-900 dark:text-white block">
                    Enable POS &amp; Wholesale Khata (ادھار بلنگ آن/آف)
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Enforces whether Credit / Khata mode is allowed on Direct POS and Counter Token Settlement.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.enableWholesaleKhata !== false}
                  onChange={e => setSettings({ ...settings, enableWholesaleKhata: e.target.checked })}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
              </label>

              <label className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between cursor-pointer">
                <div>
                  <span className="font-bold text-slate-900 dark:text-white block">
                    Wholesale Zero-Default Rule (ہول سیل صفر ادائیگی قانون)
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Starts wholesale bills at 0 paid amount until cashier enters manual cash collected.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={!!settings.wholesaleZeroDefaultRule}
                  onChange={e => setSettings({ ...settings, wholesaleZeroDefaultRule: e.target.checked })}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
              </label>
            </div>

            {/* Currency, Tax / VAT Rate & Receipt Printers (#9, #13) */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                  Currency Symbol
                </label>
                <input
                  type="text"
                  value={settings.currencySymbol || 'Rs'}
                  onChange={e => setSettings({ ...settings, currencySymbol: e.target.value })}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                  Tax / VAT Rate (%) — {settings.taxEnabled ? 'ENABLED' : 'OFF'}
                </label>
                <div className="flex gap-2 items-center">
                  <label className="flex items-center gap-1.5 shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.taxEnabled || false}
                      onChange={e => setSettings({ ...settings, taxEnabled: e.target.checked })}
                      className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                    />
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Tax ON</span>
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    disabled={!settings.taxEnabled}
                    value={settings.taxRate ?? 0}
                    onChange={e => setSettings({ ...settings, taxRate: parseFloat(e.target.value) || 0 })}
                    className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold disabled:opacity-40 disabled:cursor-not-allowed"
                  />
                </div>
                {!settings.taxEnabled && <p className="text-[10px] text-slate-400 mt-1">Tax OFF hai — rate tab hi likh sakte hain jab Tax ON ho.</p>}
              </div>
              <div>
                <label className="block text-slate-500 dark:text-slate-400 mb-1 font-bold">
                  Printer Format &amp; Paper Width
                </label>
                <select
                  value={settings.printerPaperWidth || '80mm'}
                  onChange={e => setSettings({ ...settings, printerPaperWidth: e.target.value as '80mm' | '58mm' | 'a4' })}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                >
                  <option value="80mm">Thermal 80mm Receipt Printer</option>
                  <option value="58mm">Thermal 58mm Portable Printer</option>
                  <option value="a4">A4 Laser / Inkjet Full Page</option>
                </select>
              </div>
            </div>

            {/* Users & Role Access Summary (#9) */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/80 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-emerald-500" />
                  <span>Users &amp; Role Permissions ({db.getEmployees().length} Accounts)</span>
                </span>
                <span className="text-[10px] font-mono text-emerald-500 font-bold">Manage in Partners &amp; Branches → Staff</span>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {db.getEmployees().map(emp => (
                  <span key={emp.id} className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono">
                    <strong>{emp.name.split('(')[0].trim()}</strong> ({emp.role})
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* SECTION: ADMIN ACCOUNT PASSWORD & SECURITY */}
          <div className="p-5 rounded-3xl bg-slate-900/90 border border-emerald-500/30 space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-emerald-400" />
                <div>
                  <h3 className="text-xs font-black text-white">Admin Login Password &amp; Security (ایڈمن پاس ورڈ تبدیلی)</h3>
                  <p className="text-[11px] text-slate-400">Change the trial or default Admin password for secure store access.</p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-mono text-[10px]">User: admin</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">New Password</label>
                <input
                  type="password"
                  value={newAdminPwd}
                  onChange={e => setNewAdminPwd(e.target.value)}
                  placeholder="Min 4 characters"
                  className="w-full py-2 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Confirm Password</label>
                <input
                  type="password"
                  value={confirmAdminPwd}
                  onChange={e => setConfirmAdminPwd(e.target.value)}
                  placeholder="Repeat password"
                  className="w-full py-2 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs"
                />
              </div>
              <button
                type="button"
                onClick={handleChangeAdminPassword}
                className="py-2 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer"
              >
                Update Admin Password
              </button>
            </div>
            {pwdUpdateMsg && (
              <div className={`p-2 rounded-xl text-[11px] font-bold ${pwdUpdateMsg.ok ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'}`}>
                {pwdUpdateMsg.text}
              </div>
            )}
          </div>

          <button
            type="submit"
            className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            {isSaved ? <Check className="w-4 h-4 stroke-[3]" /> : <Save className="w-4 h-4" />}
            <span>Save POS Preferences</span>
          </button>
        </form>
      )}

      {/* ========================================================================= */}
      {/* TAB 6: DATABASE BACKUP & RESTORE (SUPER ADMIN ONLY)                       */}
      {/* ========================================================================= */}
      {isSuperAdmin && activeTab === 'backup' && (
        <div className="space-y-6 max-w-5xl">
          {/* Status Banners */}
          {backupNowMessage && (
            <div className="p-4 rounded-3xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center justify-between gap-3 shadow-sm animate-fade-in">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-500 flex-shrink-0" />
                <span>{backupNowMessage}</span>
              </div>
              <button 
                type="button" 
                onClick={() => setBackupNowMessage(null)}
                className="text-emerald-600 hover:text-emerald-800 dark:hover:text-white"
              >
                ✕
              </button>
            </div>
          )}

          {resetStatus && (
            <div className="p-4 rounded-3xl bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-bold flex items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0" />
                <span>{resetStatus}</span>
              </div>
            </div>
          )}

          {/* 1. AUTO BACKUP CONFIGURATION CARD */}
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center text-slate-950 shadow-md shadow-emerald-500/20 flex-shrink-0">
                  <Database className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <span>Automated Scheduled Backup System</span>
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                      {tr4('Auto Backup', 'خودکار بیک اپ')}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Never lose sales, khatas, or inventory. Backups trigger automatically based on your configured schedule and time.
                  </p>
                </div>
              </div>

              {/* Master Auto-Backup Switch */}
              <div className="flex items-center gap-3 bg-slate-100 dark:bg-slate-800/80 p-2 rounded-2xl border border-slate-200 dark:border-slate-700/80 self-start sm:self-auto">
                <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300 ps-2">
                  {autoBackupConfig.enabled ? '🟢 Active / فعال' : '⚪ Paused / معطل'}
                </span>
                <button
                  type="button"
                  onClick={() => handleUpdateAutoBackup({ enabled: !autoBackupConfig.enabled })}
                  className={`w-14 h-7 flex items-center rounded-full p-1 cursor-pointer transition-colors ${
                    autoBackupConfig.enabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <div
                    className={`bg-white w-5 h-5 rounded-full shadow-md transform transition-transform ${
                      autoBackupConfig.enabled ? 'translate-x-7' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Schedule Configuration Controls */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Frequency */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-emerald-500" />
                  <span>Backup Frequency (بیک اپ کی بارمبارت)</span>
                </label>
                <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-2xl border border-slate-200 dark:border-slate-700/80">
                  {(['daily', 'weekly', 'monthly'] as const).map(freq => (
                    <button
                      key={freq}
                      type="button"
                      onClick={() => handleUpdateAutoBackup({ frequency: freq })}
                      className={`py-2 px-2 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer ${
                        autoBackupConfig.frequency === freq
                          ? 'bg-emerald-500 text-slate-950 font-black shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {freq === 'daily' ? 'Daily (روزانہ)' : freq === 'weekly' ? 'Weekly (ہفتہ وار)' : 'Monthly (ماہانہ)'}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {autoBackupConfig.frequency === 'daily' && 'Takes backup every day at store closing time.'}
                  {autoBackupConfig.frequency === 'weekly' && 'Takes backup every 7 days automatically.'}
                  {autoBackupConfig.frequency === 'monthly' && 'Takes backup on the 1st of every calendar month.'}
                </p>
              </div>

              {/* Time */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-emerald-500" />
                  <span>Scheduled Time (بیک اپ کا وقت - 24 گھنٹے)</span>
                </label>
                <input
                  type="time"
                  value={autoBackupConfig.time}
                  onChange={e => handleUpdateAutoBackup({ time: e.target.value })}
                  className="w-full py-2.5 px-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-sm"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Recommended: Closing hour (e.g. 22:00 / رات 10 بجے)
                </p>
              </div>

              {/* Auto Download to PC */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Download className="w-4 h-4 text-emerald-500" />
                  <span>File Auto-Download (کمپیوٹر ڈاؤن لوڈ)</span>
                </label>
                <label className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 cursor-pointer">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Auto-Save to PC
                  </span>
                  <input
                    type="checkbox"
                    checked={autoBackupConfig.autoDownload}
                    onChange={e => handleUpdateAutoBackup({ autoDownload: e.target.checked })}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                </label>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Automatically saves a copy to your computer's Downloads folder.
                </p>
              </div>
            </div>

            {/* Quick Status Bar & Immediate Backup Button */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400 font-semibold">Last Backup:</span>
                  <strong className="text-slate-900 dark:text-white font-bold">
                    {autoBackupConfig.lastBackupDate 
                      ? new Date(autoBackupConfig.lastBackupDate).toLocaleString() 
                      : 'No backup recorded yet'}
                  </strong>
                  {autoBackupConfig.lastBackupStatus === 'success' && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold text-[10px] border border-emerald-500/30">
                      ✓ Success
                    </span>
                  )}
                  {autoBackupConfig.lastBackupStatus === 'failed' && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold text-[10px] border border-rose-500/30">
                      ✗ Error
                    </span>
                  )}
                </div>
                {autoBackupConfig.lastBackupMessage && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                    {autoBackupConfig.lastBackupMessage}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={handleManualBackupNow}
                disabled={isBackingUpNow}
                className="px-5 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer self-start sm:self-auto"
              >
                {isBackingUpNow ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Play className="w-4 h-4 fill-slate-950" />
                )}
                <span>{isBackingUpNow ? 'Generating...' : 'Trigger Backup Now (ابھی بیک اپ لیں)'}</span>
              </button>
            </div>
          </div>

          {/* 2. RECENT SNAPSHOTS HISTORY TABLE */}
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-emerald-500" />
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <span>Local Snapshots History</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    {snapshots.length}
                  </span>
                </h3>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                1-Click Instant Restore Available
              </span>
            </div>

            {snapshots.length === 0 ? (
              <div className="p-8 text-center text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
                <Database className="w-8 h-8 text-slate-400 mx-auto mb-2 opacity-50" />
                <p className="font-bold text-xs">No local snapshots stored yet.</p>
                <p className="text-[11px] mt-1">Click "Trigger Backup Now" above to create your first restore point.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {snapshots.map(s => (
                  <div 
                    key={s.id}
                    className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs hover:border-emerald-500/40 transition-colors"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-slate-900 dark:text-white">
                          {new Date(s.timestamp).toLocaleString()}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          s.triggerType === 'auto'
                            ? 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30'
                            : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                        }`}>
                          {s.triggerType === 'auto' ? `Auto (${s.frequency || 'Daily'})` : 'Manual'}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          ({(s.sizeBytes / 1024).toFixed(1)} KB)
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>📦 Products: <strong className="text-slate-700 dark:text-slate-300">{s.stats?.productsCount || 0}</strong></span>
                        <span>🏷️ Batches: <strong className="text-slate-700 dark:text-slate-300">{s.stats?.batchesCount || 0}</strong></span>
                        <span>🧾 Sales: <strong className="text-slate-700 dark:text-slate-300">{s.stats?.salesCount || 0}</strong></span>
                        <span>👥 Customers: <strong className="text-slate-700 dark:text-slate-300">{s.stats?.customersCount || 0}</strong></span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-start md:self-auto">
                      <button
                        type="button"
                        onClick={() => autoBackupService.downloadSnapshot(s.id)}
                        className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                        title="Download JSON file to PC"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRestoreSnapshot(s.id)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] flex items-center gap-1 cursor-pointer transition-colors shadow-sm"
                        title="Restore database to this point"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>1-Click Restore</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteSnapshot(s.id)}
                        className="p-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/20 cursor-pointer transition-colors"
                        title="Delete snapshot"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. MANUAL EXPORT & EXTERNAL FILE RESTORE */}
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
            <h3 className="text-sm font-black text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3">
              External Backup File Export & Import (فائل کے ذریعے دستی بیک اپ)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Export an independent JSON database file to transfer to another computer or restore from a previously exported file.
            </p>

            {importStatus && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span>{importStatus}</span>
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={handleExportBackup}
                className="flex items-center gap-2 px-5 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition-all shadow-md shadow-emerald-500/20 cursor-pointer"
              >
                <Download className="w-4 h-4 stroke-[2.5]" />
                <span>Export Full Backup File (.JSON)</span>
              </button>

              <label className="flex items-center gap-2 px-5 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-bold transition-all cursor-pointer">
                <Upload className="w-4 h-4 text-cyan-500" />
                <span>Restore Backup File (.JSON)</span>
                <input
                  type="file"
                  accept=".json"
                  onChange={handleImportBackup}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* 4. CLEAN SLATE / FACTORY RESET FOR FRESH CLIENT */}
          <div className="p-6 rounded-3xl bg-rose-500/5 dark:bg-rose-950/20 border-2 border-rose-500/30 space-y-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center font-bold flex-shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-rose-700 dark:text-rose-400">
                  Clean Slate / Factory Reset for Fresh Customer (نئے کسٹمر کے لیے فریش ری سیٹ)
                </h3>
                <p className="text-xs text-rose-600/80 dark:text-rose-300/80">
                  {tr4('Completely clear all demo sales, revenue and partners before delivering the software to a new customer', 'سافٹ ویئر کو نئے کسٹمر کو ڈیلیور کرنے سے پہلے تمام ڈیمو سیلز، ریوینیو، اور پارٹنرز مکمل صاف کریں')}
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/50 space-y-2 text-xs">
              <p className="font-bold text-slate-900 dark:text-white">
                What will be cleared / کیا چیزیں ختم ہوں گی:
              </p>
              <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400">
                <li>All sales invoices, bill print queue, and revenue totals (تمام سیلز اور آمدنی کا ڈیٹا)</li>
                <li>Customer khatas & ledger dues reset to 0 (ادھار کھاتے مکمل کلیئر)</li>
                <li>Demo partners/branches wiped and reset to 1 clean HQ branch (ڈیمو پارٹنرز ڈیلیٹ)</li>
                <li>Held carts, returns, expenses, payroll slips, and cash submissions (متفرق اخراجات اور سلپس)</li>
              </ul>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span>{db.getProducts().length.toLocaleString()} Verified Medicine Product Catalog SKUs and active batches will remain 100% PRESERVED!</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowResetModal(true)}
              className="px-5 py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs shadow-lg shadow-rose-600/20 flex items-center gap-2 transition-all cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Wipe Demo Data & Reset for Fresh Customer (مکمل فریش ری سیٹ کریں)</span>
            </button>
          </div>

          {/* Reset Confirmation Modal */}
          {showResetModal && (
            <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
              <div className="bg-white dark:bg-slate-900 border border-rose-500/40 rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl animate-scale-in">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-2xl bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center font-bold">
                      <AlertTriangle className="w-5 h-5" />
                    </span>
                    <div>
                      <h4 className="font-black text-slate-900 dark:text-white text-sm">
                        Confirm Factory Reset (فریش ری سیٹ کی تصدیق)
                      </h4>
                      <span className="text-xs text-rose-500 font-bold">This action cannot be undone!</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setShowResetModal(false); setResetConfirmInput(''); }}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Are you sure you want to reset the system for a fresh customer? All past sales, invoices, counter bills, expenses, and demo partner accounts will be wiped permanently. The {db.getProducts().length.toLocaleString()}-item medicine catalog will be kept.
                </p>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    To proceed, type <span className="text-rose-600 font-black">RESET</span> in capital letters below:
                  </label>
                  <input
                    type="text"
                    value={resetConfirmInput}
                    onChange={e => setResetConfirmInput(e.target.value)}
                    placeholder="Type RESET here..."
                    className="w-full py-2.5 px-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border-2 border-rose-500/50 text-slate-900 dark:text-white font-mono font-black text-center tracking-widest text-sm"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => { setShowResetModal(false); setResetConfirmInput(''); }}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel (منسوخ)
                  </button>
                  <button
                    type="button"
                    disabled={resetConfirmInput.trim().toUpperCase() !== 'RESET'}
                    onClick={handleExecuteFactoryReset}
                    className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-black text-xs shadow-md shadow-rose-600/30 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Confirm & Reset Database</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 7: HYBRID SUBSCRIPTION & STANDALONE LICENSING                         */}
      {/* ========================================================================= */}
      {activeTab === 'subscription_licensing' && (() => {
        let isAdminUser = false;
        try { const u = JSON.parse(localStorage.getItem('pharmigo_user') || '{}'); isAdminUser = u.portalType === 'admin' || u.role === 'admin'; } catch {}
        return isAdminUser ? <SubscriptionLicensingSettings /> : <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-bold text-slate-600 dark:text-slate-300">Licensing sirf Admin account se manage hoti hai.</div>;
      })()}
    </div>
  );
};
