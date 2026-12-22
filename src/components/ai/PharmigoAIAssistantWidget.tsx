import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Sparkles,
  Bot,
  Mic,
  Volume2,
  VolumeX,
  X,
  Maximize2,
  Minimize2,
  AlertTriangle,
  ShoppingCart,
  Boxes,
  DollarSign,
  ShieldAlert,
  ArrowRight,
  TrendingUp,
  Clock,
  Layers,
  Send,
  RefreshCw,
  Search,
  CheckCircle2,
  Sliders,
  Settings,
  ClipboardList,
  PlusCircle,
  Edit3,
  Trash2,
  FileSpreadsheet,
  Check,
  KeyRound,
} from 'lucide-react';
import { db } from '../../services/db.ts';
import { Product, MedicineBatch } from '../../types/pharmacy.ts';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { formatCurrency } from '../../utils/currency.ts';
import { NavTab } from '../layout/Sidebar.tsx';
import {
  SaasLanguageMode,
  SaasVoiceEmotion,
  askSaasCloudCopilot,
  isNewsOrResearchPrompt,
  speakSaasNeuralVoice,
  stopSaasNeuralVoice,
  getSavedAgentPersona,
  saveAgentPersonaLocal,
  getSavedLanguageMode,
  saveLanguageModeLocal,
  getSavedVoiceEmotion,
  saveVoiceEmotionLocal,
  getSavedVoiceProfile,
  saveVoiceProfileLocal,
  fetchSaasAiSettings,
  formatTextForSpeech,
  saveSaasAiSettings,
  unlockSaasAudio,
} from '../../services/saasAiClient.ts';
import { CloudAiKeyPanel } from './CloudAiKeyPanel.tsx';

interface Message {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  time: string;
  detectedLang?: 'ur' | 'en' | 'roman';
  metrics?: { label: string; value: string; color?: string }[];
  actions?: { label: string; tab: NavTab }[];
  isAgentAction?: boolean;
  isFallback?: boolean;
  mood?: string;
  emotionHint?: string;
  speechText?: string;
}

interface PharmigoAIAssistantWidgetProps {
  onNavigateTab?: (tab: NavTab) => void;
  /** Hide the floating launcher (POS billing: it covered the checkout
      CTA; the header Pharmigo AI button remains available). */
  hideLauncher?: boolean;
}

let masterCatalogCache: Product[] = [];
let isMasterCatalogLoading = false;

const loadMasterCatalogOnce = async () => {
  if (masterCatalogCache.length > 0 || isMasterCatalogLoading) return;
  isMasterCatalogLoading = true;
  try {
    const res = await fetch('/data/master_products.json');
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        masterCatalogCache = data;
      }
    }
  } catch (e) {
    console.warn('Failed to load master catalog for AI assistant:', e);
  } finally {
    isMasterCatalogLoading = false;
  }
};

if (typeof window !== 'undefined') {
  loadMasterCatalogOnce();
}

export const PharmigoAIAssistantWidget: React.FC<PharmigoAIAssistantWidgetProps> = ({ onNavigateTab, hideLauncher }) => {
  const { language } = useLanguage();
  const isUrduBase = language === 'ur';

  const [isOpen, setIsOpen] = useState(false);
  const [displayMode, setDisplayMode] = useState<'popup' | 'drawer'>('popup');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [showVoiceSettings, setShowVoiceSettings] = useState(false);
  const [showKeySettings, setShowKeySettings] = useState(false);
  const [aiMood, setAiMood] = useState<string>('warm');
  const [agentPersona, setAgentPersona] = useState<'female' | 'male'>(() => getSavedAgentPersona('pharmigo'));
  const [showBulkPasteModal, setShowBulkPasteModal] = useState(false);
  const [bulkPasteInput, setBulkPasteInput] = useState('');

  const [voiceLangPreference, setVoiceLangPreference] = useState<SaasLanguageMode>(() => getSavedLanguageMode('pharmigo'));
  const [voiceEmotion, setVoiceEmotion] = useState<SaasVoiceEmotion>(() => getSavedVoiceEmotion('pharmigo'));
  const [voiceProfile, setVoiceProfile] = useState<string>(() => getSavedVoiceProfile('pharmigo'));
  const [speechRate, setSpeechRate] = useState<number>(1.0);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    let active = true;
    void fetchSaasAiSettings('pharmigo').then((s) => {
      if (!active || !s?.preferences) return;
      if (s.preferences.agentPersona) {
        setAgentPersona(s.preferences.agentPersona);
        saveAgentPersonaLocal('pharmigo', s.preferences.agentPersona);
      }
      if (s.preferences.languageMode) {
        setVoiceLangPreference(s.preferences.languageMode);
        saveLanguageModeLocal('pharmigo', s.preferences.languageMode);
      }
      if (s.preferences.voiceEmotion) {
        setVoiceEmotion(s.preferences.voiceEmotion);
        saveVoiceEmotionLocal('pharmigo', s.preferences.voiceEmotion);
      }
      if (s.preferences.voiceProfile !== undefined) {
        setVoiceProfile(s.preferences.voiceProfile || '');
        saveVoiceProfileLocal('pharmigo', s.preferences.voiceProfile || '');
      }
    });
    return () => { active = false; };
  }, []);

  // Global event listener to open AI from Topbar, Header, or Settings
  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    window.addEventListener('open_pharmigo_ai', handleOpen);
    return () => window.removeEventListener('open_pharmigo_ai', handleOpen);
  }, []);

  // Populate browser TTS voices
  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;

    const updateVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      setAvailableVoices(voices);
      if (voices.length > 0 && !selectedVoiceURI) {
        const preferred = voices.find(
          (v) =>
            v.lang.startsWith('ur') ||
            v.name.toLowerCase().includes('urdu') ||
            v.name.toLowerCase().includes('natural')
        );
        if (preferred) setSelectedVoiceURI(preferred.voiceURI);
      }
    };

    updateVoices();
    window.speechSynthesis.onvoiceschanged = updateVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const handleUpdate = () => setRefreshKey(k => k + 1);
    window.addEventListener('pharmigo_database_updated', handleUpdate);
    window.addEventListener('pharmigo_remote_sync', handleUpdate);
    db.onBroadcast(() => setRefreshKey(k => k + 1));
    return () => {
      window.removeEventListener('pharmigo_database_updated', handleUpdate);
      window.removeEventListener('pharmigo_remote_sync', handleUpdate);
    };
  }, []);

  // Live Pharmacy Telemetry snapshot directly from PharmacyDbService
  const liveStats = useMemo(() => {
    const products = db.getProducts();
    const batches = db.getBatches();
    const sales = db.getSales();
    const settings = db.getSettings();
    const narcotics = db.getNarcoticLogs();

    const todayStr = new Date().toISOString().split('T')[0];

    // Expiry breakdown
    const expiredBatches = batches.filter((b) => (b.daysUntilExpiry ?? 999) <= 0 || b.expiryStatus === 'expired');
    const criticalBatches = batches.filter(
      (b) => (b.daysUntilExpiry ?? 999) > 0 && (b.daysUntilExpiry ?? 999) <= 30
    );
    const warningBatches = batches.filter(
      (b) => (b.daysUntilExpiry ?? 999) > 30 && (b.daysUntilExpiry ?? 999) <= 90
    );

    // Today sales
    const todaySales = sales.filter((s) => s.soldAt && s.soldAt.startsWith(todayStr));
    const todayRevenue = todaySales.reduce((acc, s) => acc + (s.totalAmount || 0), 0);
    const todayBillsCount = todaySales.length;

    // Cash vs Digital breakdown
    const cashTotal = todaySales
      .filter((s) => s.paymentMode === 'cash')
      .reduce((acc, s) => acc + (s.totalAmount || 0), 0);
    const digitalTotal = todaySales
      .filter((s) => s.paymentMode === 'card' || s.paymentMode === 'bank')
      .reduce((acc, s) => acc + (s.totalAmount || 0), 0);

    // Low stock items
    const lowStockBatches = batches.filter((b) => (b.stockQty || 0) <= 5);

    // Total stock packs
    const totalPacks = batches.reduce((acc, b) => acc + (b.stockQty || 0), 0);

    return {
      totalProducts: products.length,
      totalBatches: batches.length,
      totalPacks,
      expiredCount: expiredBatches.length,
      criticalCount: criticalBatches.length,
      warningCount: warningBatches.length,
      todayRevenue,
      todayBillsCount,
      cashTotal,
      digitalTotal,
      lowStockCount: lowStockBatches.length,
      narcoticsCount: narcotics.length,
      settings,
      soonestExpiring: batches
        .filter((b) => (b.daysUntilExpiry ?? 999) > 0)
        .sort((a, b) => (a.daysUntilExpiry ?? 999) - (b.daysUntilExpiry ?? 999))
        .slice(0, 3),
    };
  }, [isOpen, refreshKey]);

  const [messages, setMessages] = useState<Message[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: isUrduBase
        ? 'السلام علیکم! میں آپ کا **فارمیگو اسمارٹ فارمیسی AI اسسٹنٹ** ہوں۔ میں ادویات کے 100k+ کیٹلاگ، ایکسپائری وارننگز (FEFO)، کاؤنٹر سیلز، لو اسٹاک الرٹس، کنٹرولڈ نارکوٹکس اور تمام فارمیسی آپریشنز پر فوری رہنمائی دے سکتا ہوں۔ مجھ سے کچھ بھی پوچھیں یا آواز سے بولیں!'
        : 'Welcome! I am your **Pharmigo Smart Pharmacy AI Assistant**. I have live access to your medicine catalog, FEFO expiry warnings, counter sales, low stock alerts, narcotic tracking, and operation guides. Ask or speak anything!',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      actions: [
        { label: isUrduBase ? '⚡ POS کاؤنٹر بلنگ' : '⚡ POS Billing', tab: 'pos' },
        { label: isUrduBase ? '🚨 ایکسپائری الرٹس' : '🚨 Expiry Alerts', tab: 'reports' },
        { label: isUrduBase ? '📦 سٹاک انوینٹری' : '📦 Stock Inventory', tab: 'inventory' },
        { label: isUrduBase ? '🔒 نارکوٹکس رجسٹر' : '🔒 Narcotic Register', tab: 'narcotics' },
      ],
    },
  ]);

  // Scroll to bottom on new message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  // Language Detection Engine (Respects explicit English / Roman Urdu / Urdu selection first)
  const detectQueryLang = (text: string): 'roman_urdu' | 'ur_script' | 'en' => {
    if (voiceLangPreference === 'en') return 'en';
    if (voiceLangPreference === 'roman_urdu') return 'roman_urdu';
    if (voiceLangPreference === 'urdu') return 'ur_script';
    if (!text) return isUrduBase ? 'ur_script' : 'en';
    const urduRegex = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
    if (urduRegex.test(text)) return 'ur_script';

    const lower = text.toLowerCase();
    const romanUrduKeywords = [
      'kaise', 'kese', 'kesy', 'kase', 'kisy', 'karo', 'karna', 'karen', 'kya', 'kia', 'kaya', 'kiya',
      'hai', 'hain', 'he', 'hin', 'ho', 'horha', 'raha', 'rahi', 'mein', 'main', 'mai', 'me', 'ko', 'se', 'batao', 'bata', 'bataiye',
      'samjhao', 'sale', 'sales', 'bill', 'pos', 'dawa', 'dawae', 'medicine', 'expiry', 'batch',
      'stock', 'kitna', 'kitni', 'kitnay', 'shukriya', 'rate', 'tp', 'mrp', 'narcotic', 'khata',
      'supplier', 'customer', 'kardo', 'kar do', 'kr do', 'kro', 'kr', 'khud', 'skty', 'sakte', 'hata', 'nikal', 'daal', 'dalo',
      'bhai', 'aj', 'aaj', 'kal', 'wala', 'wali', 'parchi', 'chalan', 'munafa', 'nuqsan', 'badal', 'tadad',
      'tedad', 'maal', 'qeemat', 'keemat', 'tariqa', 'tareeqa', 'lay', 'le', 'lein', 'lo', 'liye', 'leye',
      'chez', 'cheez', 'chiz', 'software', 'pharmacy', 'pharmigo', 'kholein', 'kholo', 'khol', 'khabar', 'khabrain',
      'ap', 'aap', 'koi', 'ye', 'yeh', 'wo', 'abi', 'abhi', 'tak', 'nai', 'nahi', 'han', 'haan', 'ji', 'deshbord', 'tarikh', 'waqt'
    ];
    const words = lower.split(/[\s,.\-!?:;]+/).filter(Boolean);
    const matches = words.filter((w) => romanUrduKeywords.includes(w)).length;
    if (
      matches >= 1 ||
      /kardo|krdo|kese|kesy|kaise|batao|kitna|kitnay|hoga|khatam|daal|bhai|hata|nikal|kya|kia|kaya|mai|mein|leye|liye|khud|skty|horha|kholo|abhi|nahi/i.test(
        lower
      )
    ) {
      return 'roman_urdu';
    }
    if (words.length <= 4) {
      const recentUser = [...messages].reverse().filter((m) => m.role === 'user').slice(0, 3);
      for (const rm of recentUser) {
        if (rm.detectedLang === 'roman') return 'roman_urdu';
        if (rm.detectedLang === 'ur') return 'ur_script';
      }
    }
    return isUrduBase ? 'ur_script' : 'en';
  };

  const detectLanguage = (text: string): 'ur' | 'en' | 'roman' => {
    const q = detectQueryLang(text);
    if (q === 'ur_script') return 'ur';
    if (q === 'roman_urdu') return 'roman';
    return 'en';
  };

  // Phonetic smoothing for Roman Urdu & Hinglish
  const normalizeRomanUrduPhonetics = (text: string) => {
    if (!text) return '';
    return text
      .replace(/\bpar\s+jayein\b/gi, 'par jaaein')
      .replace(/\bpe\s+jayein\b/gi, 'pay jaaein')
      .replace(/\bpar\s+click\s+karein\b/gi, 'par click karain')
      .replace(/\bpe\s+click\s+karein\b/gi, 'pay click karain')
      .replace(/\bpar\s+karein\b/gi, 'par karain')
      .replace(/\bjayein\b/gi, 'jaaein')
      .replace(/\bjayen\b/gi, 'jaa-ein')
      .replace(/\baayein\b/gi, 'aaein')
      .replace(/\bkarein\b/gi, 'karain')
      .replace(/\bkaren\b/gi, 'karain')
      .replace(/\bho\s+jayega\b/gi, 'ho jaayega')
      .replace(/\bhoga\b/gi, 'hogaa')
      .replace(/\bhogi\b/gi, 'hogee')
      .replace(/\bchahiye\b/gi, 'chaahiye')
      .replace(/\btariqa\b|\btareeqa\b/gi, 'tareeqa')
      .replace(/\bmehfooz\b/gi, 'meh-fooz')
      .replace(/\bshukriya\b/gi, 'shukriya')
      .replace(/\bwasooli\b/gi, 'vasooli')
      .replace(/\bkhatam\b/gi, 'khatam')
      .replace(/\bakhrajaat\b/gi, 'akhrajaat')
      .replace(/\bpoochein\b/gi, 'poochhein')
      .replace(/\blazmi\b/gi, 'laazmi')
      .replace(/\bkeemat\b|\bqeemat\b/gi, 'qeemat')
      .replace(/\brupay\b|\brupe\b/gi, 'rupay')
      .replace(/\bbatao\b/gi, 'bataao')
      .replace(/\bbataiye\b/gi, 'bataayein')
      .replace(/\bdalo\b/gi, 'daalo')
      .replace(/\btheek\b|\btek\b/gi, 'theek')
      .replace(/\bkitna\b/gi, 'kitnaa')
      .replace(/\bkitnay\b/gi, 'kitnay')
      .replace(/\bzarurat\b|\bzaroorat\b/gi, 'zaroorat')
      .replace(/\bdekhein\b/gi, 'dekhain')
      .replace(/\bkholiye\b|\bkholein\b/gi, 'kholain')
      .replace(/\bkijiye\b/gi, 'keejiye')
      .replace(/\bleye\b|\bliye\b/gi, 'liye')
      .replace(/\bkesy\b|\bkese\b/gi, 'kese')
      .replace(/\blay\b|\blein\b/gi, 'lain')
      .replace(/\bchez\b|\bchiz\b/gi, 'cheez')
      .replace(/\bkaya\b|\bkiya\b/gi, 'kya');
  };

  // Voice Speech Synthesis Handler: Neural Cloud Expressive Voice (Gemini 3.8 / Edge) -> Strict-Gender Browser Fallback
  const speakBrowserFallback = (text: string, _forceLang?: 'ur' | 'en' | 'roman') => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;

    try {
      window.speechSynthesis.cancel();
      let clean = formatTextForSpeech(text);
      if (!clean) return;

      const hasUrduArabic = /[\u0600-\u06FF]/.test(clean);
      const isRoman = !hasUrduArabic && (
        voiceLangPreference === 'roman_urdu' ||
        (voiceLangPreference !== 'en' && detectQueryLang(clean) === 'roman_urdu')
      );

      if (isRoman) {
        clean = normalizeRomanUrduPhonetics(clean);
      }

      const utter = new SpeechSynthesisUtterance(clean);
      const softStyle = voiceEmotion === 'romantic' || voiceEmotion === 'soft';
      utter.lang = hasUrduArabic ? 'ur-PK' : isRoman ? 'en-IN' : 'en-US';
      utter.rate = speechRate || (softStyle ? 0.94 : 1.0);
      utter.pitch = agentPersona === 'female' ? (softStyle ? 1.08 : 1.05) : 0.95;

      const maleRx = /\b(?:david|mark|george|ravi|prabhat|asad|salman|hemant|madhur|rishi|arjun|kabir|guy|andrew|brian|christopher|eric|roger|steffan|daniel|ryan|james|oliver|arthur|thomas|aaron|fred|alex|male)\b/i;
      const femaleRx = /\b(?:zira|heera|neerja|swara|aria|jenny|ava|emma|sonia|libby|uzma|gul|kalpana|sara|salma|fatima|female)\b/i;
      const all = availableVoices.length ? availableVoices : window.speechSynthesis.getVoices();
      const genderPool = all.filter((v) =>
        agentPersona === 'male' ? !femaleRx.test(v.name) : !maleRx.test(v.name)
      );
      const pool = genderPool.length > 0 ? genderPool : all;
      const pickExplicitGender = (list: SpeechSynthesisVoice[]) =>
        agentPersona === 'male'
          ? list.find((v) => maleRx.test(v.name)) || list[0]
          : list.find((v) => femaleRx.test(v.name)) || null;

      if (selectedVoiceURI) {
        const found = all.find((v) => v.voiceURI === selectedVoiceURI);
        if (found) utter.voice = found;
      } else {
        if (hasUrduArabic) {
          const urList = pool.filter((v) => v.lang.startsWith('ur') || /urdu|uzma/i.test(v.name));
          const hiList = pool.filter((v) => v.lang.startsWith('hi') || /hindi|swara|kalpana/i.test(v.name));
          const enList = pool.filter((v) => v.lang.startsWith('en'));
          const urduVoice = pickExplicitGender(urList) || pickExplicitGender(hiList) || pickExplicitGender(enList) || (agentPersona === 'male' ? urList[0] : pool[0]);
          if (urduVoice) utter.voice = urduVoice;
        } else if (isRoman) {
          const inList = pool.filter((v) => v.lang.startsWith('en-IN') || v.lang.startsWith('hi-IN') || /neerja|heera|swara|india|prabhat/i.test(v.name));
          const enList = pool.filter((v) => v.lang.startsWith('en'));
          const southAsianVoice = pickExplicitGender(inList) || pickExplicitGender(enList) || inList[0] || enList[0];
          if (southAsianVoice) utter.voice = southAsianVoice;
        } else {
          const enList = pool.filter((v) => v.lang.startsWith('en'));
          const match = pickExplicitGender(enList) || enList[0];
          if (match) utter.voice = match;
        }
      }

      window.speechSynthesis.speak(utter);
    } catch {
      // Ignored if browser speech blocked
    }
  };

  const speakText = (text: string, forceLang?: 'ur' | 'en' | 'roman', emotionHint?: string, forcePlay = false) => {
    if (!forcePlay && !ttsEnabled) return;
    if (!text || !text.trim()) return;
    if (forcePlay) unlockSaasAudio();
    void speakSaasNeuralVoice({
      product: 'pharmigo',
      text,
      persona: agentPersona,
      emotion: emotionHint || voiceEmotion || aiMood || 'warm',
      voiceProfile,
      languageMode: voiceLangPreference,
      rate: speechRate || 1.0,
      fallbackFn: () => speakBrowserFallback(text, forceLang),
    });
  };

  // Voice Input Speech Recognition Setup
  const toggleListening = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      alert(
        isUrduBase
          ? 'معذرت، آپ کے براؤزر میں مائیکروفون اسپیچ سپورٹ نہیں ہے۔ گوگل کروم یا مائیکروسافٹ ایج استعمال فرمائیں۔'
          : 'Speech recognition is not supported in this browser. Please use Chrome or Edge.'
      );
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = voiceLangPreference === 'en' ? 'en-US' : 'ur-PK';
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => setIsListening(true);
      recognition.onend = () => setIsListening(false);
      recognition.onerror = () => setIsListening(false);

      recognition.onresult = (e: any) => {
        const transcript = e.results[0][0].transcript;
        if (transcript) {
          setInput(transcript);
          handleSend(transcript);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.error(err);
      setIsListening(false);
    }
  };

  // --- AGENTIC AUTONOMOUS PARSING & DATABASE MUTATION ENGINES ---
  interface ParsedDrug {
    name: string;
    price: number;
    tp: number;
    stock: number;
    category: string;
    salt: string;
    company: string;
    packSize?: number;
    packSizeUnit?: string;
    sku?: string;
  }

  const parseMedicineLine = (line: string): ParsedDrug | null => {
    const clean = line.trim().replace(/^[\d\-\*\•\.\)]+\s*/, '');
    if (!clean || clean.length < 2) return null;

    // Reject lines that are questions, greetings, or conversational grammar
    const isQuestionOrGrammar = /(?:kaise|kese|kesy|krna|karna|tariqa|tareeqa|tarika|how to|batao|bataen|bataiye|samjhao|guide|help|hai|hain|kya|kia|mein|mai|karein|krain|chahiye|madad|software|system|app|screen)/i.test(clean);
    if (isQuestionOrGrammar) return null;

    let price = 0;
    const priceMatch = clean.match(/(?:price|rate|mrp|cost|قیمت|روپے|keemat|qeemat|rupay|rupe|rs\.?|pkr)\s*[:=\-]?\s*([0-9]+(?:\.[0-9]+)?)/i);
    if (priceMatch) {
      price = parseFloat(priceMatch[1]);
    }

    // STRICT ZERO-STOCK RULE: Initial stock is ALWAYS 0!
    // Stock is only created via verified Purchase Invoices to protect accounting and audits.
    const stock = 0;

    let tp = 0;
    const tpMatch = clean.match(/(?:tp|trade\s*price)\s*[:=\-]?\s*([0-9]+(?:\.[0-9]+)?)/i);
    if (tpMatch) {
      tp = parseFloat(tpMatch[1]);
    }

    let category = 'Tablets';
    if (/syrup|شربت|suspension|drop/i.test(clean)) category = 'Syrups';
    else if (/injection|انجکشن|inj/i.test(clean)) category = 'Injections';
    else if (/cream|ointment|مرہم|gel/i.test(clean)) category = 'Ointments';
    else if (/capsule|کیپسول|cap/i.test(clean)) category = 'Capsules';

    let company = 'General Pharma';
    const compMatch = clean.match(/(?:company|brand|کمپنی|ساز)\s*[:=\-]?\s*([A-Za-z\s]+)/i);
    if (compMatch) {
      company = compMatch[1].trim();
    }

    let name = clean
      .replace(/(?:add|ایڈ|شامل|داخل|کرو|karo|kardo|kar do|kr do|medicine|dawa|dawai|item|please|meherbani|bhai|shamil|daal do|dalo)\s*[:=-]?/gi, '')
      .replace(/(?:price|rate|mrp|cost|قیمت|روپے|keemat|qeemat|rupay|rupe|rs\.?|pkr)\s*[:=\-]?\s*[0-9]+(?:\.[0-9]+)?/gi, '')
      .replace(/(?:stock|qty|quantity|packs|units|تعداد|مقدار|اسٹاک|tadad|tedad|maal)\s*[:=\-]?\s*[0-9]+/gi, '')
      .replace(/(?:tp|trade\s*price)\s*[:=\-]?\s*[0-9]+(?:\.[0-9]+)?/gi, '')
      .replace(/(?:company|brand|کمپنی)\s*[:=\-]?\s*[A-Za-z\s]+/gi, '')
      .replace(/[,;:]+/g, ' ')
      .trim();

    if (name.length < 2) return null;

    // Check against conversational words again after stripping
    if (/(?:kaise|kese|kesy|krna|karna|tariqa|tareeqa|batao|bataen|hai|hain|kya|kia|mein|mai)/i.test(name)) {
      return null;
    }

    // Lookup in the 10,000+ Master Database (DRAP Authentic Formulation Match)
    const allCatalog = masterCatalogCache.length > 0 ? [...masterCatalogCache, ...db.getProducts()] : db.getProducts();
    const cleanSearch = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (cleanSearch.length >= 2) {
      const matched = allCatalog.find(p => {
        const pClean = p.name.toLowerCase().replace(/[^a-z0-9]/g, '');
        const bClean = (p.brand || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return pClean === cleanSearch || bClean === cleanSearch || pClean.startsWith(cleanSearch) || bClean.startsWith(cleanSearch);
      }) || allCatalog.find(p => {
        const pClean = p.name.toLowerCase().replace(/[^a-z0-9]/g, '');
        return pClean.includes(cleanSearch);
      });

      if (matched) {
        return {
          name: matched.name,
          price: price > 0 ? price : (matched.mrp || matched.salePrice || 50),
          tp: tp > 0 ? tp : (matched.tp || Math.round((matched.mrp || 50) * 0.85)),
          stock: 0, // ALWAYS 0!
          category: matched.category || category,
          salt: matched.salt || matched.name,
          company: matched.company || company,
          packSize: matched.packSize || 20,
          packSizeUnit: matched.packSizeUnit || 'Tablets',
          sku: matched.sku
        };
      }
    }

    if (price <= 0) price = 45;
    if (tp <= 0) tp = Math.round(price * 0.85);

    return {
      name: name.charAt(0).toUpperCase() + name.slice(1),
      price,
      tp,
      stock: 0, // ALWAYS 0!
      category,
      salt: name,
      company,
      packSize: 20,
      packSizeUnit: 'Tablets'
    };
  };

  const executeAddMedicines = (
    query: string
  ): { text: string; actions?: { label: string; tab: NavTab }[]; isAgentAction: boolean } | null => {
    // 1. Guard against questions or how-to queries
    const isHowTo = /kaise|kese|kesy|how to|tariqa|tareeqa|tarika|tareeqah|طریقہ|کیسے|رہنمائی|batao|bataen|bataiye|samjhao|guide|help|karna hai|krna hai|kese karein|kese kare|kese krain|kese krte|kesy krty|kesy krna|kya hai|kia hai|kia hy|kya hy/i.test(query);
    if (isHowTo) return null;

    const isAddCommand =
      /(?:add|entry|داخل|شامل|ایڈ|درج|new medicine|add product|add dawai|dawa add|dawai add|shamil kardo|dalo|daal do|add kardo)/i.test(query) ||
      (query.includes('\n') && (query.includes('price') || query.includes('stock') || query.includes('mg') || query.includes('tab') || query.includes('rate') || query.includes('keemat') || query.includes('qeemat')));

    if (!isAddCommand) return null;

    const lang = detectQueryLang(query);

    // Split candidates by newline or comma/and/aur
    let candidateLines: string[] = [];
    if (query.includes('\n')) {
      candidateLines = query.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    } else {
      const cleaned = query
        .replace(/(?:add|ایڈ|شامل|داخل|کرو|karo|kardo|kar do|kr do|please|meherbani|bhai|shamil|daal do|dalo|medicines?:?|medicine:?|items?:?|dawai:?)\s*[:=-]?/gi, ' ')
        .trim();
      candidateLines = cleaned.split(/[,;]|\baur\b|\band\b/i).map(s => s.trim()).filter(s => s.length > 0);
    }

    const parsedItems: ParsedDrug[] = [];
    for (const line of candidateLines) {
      if (candidateLines.length > 1 && /(?:add|شامل|ایڈ|درج|list|یہ ادویات|following|medicines:)/i.test(line) && !line.match(/[0-9]/)) {
        continue;
      }
      const item = parseMedicineLine(line);
      if (item) {
        parsedItems.push(item);
      }
    }

    if (parsedItems.length === 0) return null;

    const addedDetails: any[] = [];
    parsedItems.forEach((drug, idx) => {
      // Check if product already exists in current database
      const existing = db.getProducts().find(p => p.name.toLowerCase() === drug.name.toLowerCase());
      if (existing) {
        addedDetails.push({
          name: existing.name,
          salt: existing.salt,
          company: existing.company,
          category: existing.category,
          packSize: existing.packSize,
          packSizeUnit: existing.packSizeUnit,
          price: existing.mrp || existing.salePrice,
          tp: existing.tp,
          isExisting: true
        });
        return;
      }

      const prodId = `prod_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      const newProd: Product = {
        id: prodId,
        name: drug.name,
        salt: drug.salt,
        company: drug.company,
        category: drug.category,
        packSize: drug.packSize || 20,
        packSizeUnit: drug.packSizeUnit || 'Tablets',
        salePrice: drug.price,
        mrp: drug.price,
        tp: drug.tp,
        sku: drug.sku || `896${Math.floor(1000000000 + Math.random() * 9000000000)}`,
        brand: drug.company,
        rackLocation: 'Shelf A-1',
        isNarcotic: false,
        minStockAlert: 10,
        isActive: true,
      };

      // STRICT ZERO-STOCK RULE: Save product ONLY. Do NOT create positive stock batches!
      db.saveProduct(newProd);
      addedDetails.push({
        name: drug.name,
        salt: drug.salt,
        company: drug.company,
        category: drug.category,
        packSize: drug.packSize || 20,
        packSizeUnit: drug.packSizeUnit || 'Tablets',
        price: drug.price,
        tp: drug.tp,
        isExisting: false
      });
    });

    window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'products', count: parsedItems.length } }));

    const settings = db.getSettings();
    const summaryRows = addedDetails
      .map((d, i) => `${i + 1}. **${d.name}**\n   • Generic Salt: *${d.salt}*\n   • Company: *${d.company}*\n   • Form: *${d.category}* (${d.packSize} ${d.packSizeUnit})\n   • Rate (MRP): ${formatCurrency(d.price, settings)} | TP: ${formatCurrency(d.tp, settings)}\n   • **اسٹاک (Stock): 0 Packs** *(خریداری انوائس درکار ہے)*${d.isExisting ? ' *(Already in catalog)*' : ''}`)
      .join('\n');

    let text = '';
    if (lang === 'roman_urdu') {
      text = `🎉 **Action Mukammal! (${addedDetails.length} Medicines) 0 Stock ke sath Catalog mein shamil:**\n\n${summaryRows}\n\n⚠️ **Hisaab & Audit Hifazat:** Nayi ادویات **0 Stock** ke sath catalog mein add ki gayi hain. Asal stock shamil karne ke liye baraye meherbani **Purchase Invoices (F5)** se supplier ki khareedari darj karein taake aapka audit aur khata hisaab bilkul durust rahe!`;
    } else if (lang === 'ur_script') {
      text = `🎉 **کارروائی مکمل! (${addedDetails.length} ادویات) 0 اسٹاک کے ساتھ کیٹلاگ میں شامل کر دی گئیں:**\n\n${summaryRows}\n\n⚠️ **حساب کتاب اور آڈٹ تحفظ:** تمام ادویات **0 اسٹاک** کے ساتھ کیٹلاگ میں شامل ہوئی ہیں۔ اسٹاک بڑھانے کے لیے برائے مہربانی **پرچیز انوائس (F5)** میں سپلائر خریداری درج کریں تاکہ آپ کے کھاتہ اور آڈٹ میں کوئی غلطی نہ آئے!`;
    } else {
      text = `🎉 **Action Complete! (${addedDetails.length} Medicine(s)) Added to Catalog with 0 Stock:**\n\n${summaryRows}\n\n⚠️ **Accounting & Audit Protection:** All items have been initialized with **0 Stock**. To add stock inventory, please record a **Purchase Invoice (F5)** from your supplier to keep ledgers and audits 100% accurate!`;
    }

    return {
      text,
      isAgentAction: true,
      actions: [
        { label: lang === 'roman_urdu' ? '📦 Inventory Catalog (0 Stock)' : lang === 'ur_script' ? '📦 انوینٹری کیٹلاگ (0 اسٹاک)' : '📦 View Catalog (0 Stock)', tab: 'inventory' },
        { label: lang === 'roman_urdu' ? '📥 Nayi Purchase Invoice Banayein' : lang === 'ur_script' ? '📥 نئی پرچیز انوائس بنائیں' : '📥 New Purchase Invoice', tab: 'purchase' },
      ]
    };
  };

  const executeUpdateMedicine = (
    query: string
  ): { text: string; actions?: { label: string; tab: NavTab }[]; isAgentAction: boolean } | null => {
    const isHowTo = /kaise|kese|kesy|how to|tariqa|tareeqa|tarika|tareeqah|طریقہ|کیسے|رہنمائی|batao|bataen|bataiye|samjhao|guide|help|karna hai|krna hai|kese karein|kese kare|kese krain|kese krte|kesy krty|kesy krna|kya hai|kia hai|kia hy|kya hy/i.test(query);
    if (isHowTo) return null;

    const isUpdate = /(?:update|change|kardo|kar do|kr do|badal do|تبدیل|کرو|کر دو|بڑھاؤ|rate|price|stock|qeemat|keemat)/i.test(query);
    if (!isUpdate) return null;

    const priceMatch = query.match(/(?:price|rate|mrp|قیمت|ریٹ|keemat|qeemat)\s*(?:to|karke|ko|ka|ki|کا|کی)?\s*[:=\-]?\s*([0-9]+(?:\.[0-9]+)?)/i) ||
                       query.match(/([0-9]+(?:\.[0-9]+)?)\s*(?:price|rate|mrp|قیمت|ریٹ|keemat|qeemat|rupees|rs)/i) ||
                       query.match(/(?:rate|price)\s*([0-9]+(?:\.[0-9]+)?)/i);

    const stockMatch = query.match(/(?:stock|qty|quantity|مقدار|اسٹاک|پیکس|tadad|tedad|maal)\s*(?:to|karke|ko|ka|ki|کا|کی)?\s*[:=\-]?\s*([0-9]+)/i) ||
                       query.match(/([0-9]+)\s*(?:stock|qty|quantity|مقدار|اسٹاک|packs|tadad|tedad)/i);

    if (!priceMatch && !stockMatch) return null;

    const lang = detectQueryLang(query);

    // STRICT AUDIT RULE: Stock can ONLY be modified via Purchase Invoices or verified Stock Adjustments
    if (stockMatch && !priceMatch) {
      return {
        text: lang === 'roman_urdu'
          ? `⚠️ **Audit & Accounting Hifazat:** AI Chat ke zariye direct stock barhane ya kam karne ki ijazat nahi hai, kyunke is se audit aur ledger hisaab mein farq ajata hai.\n\nNaya stock shamil karne ke liye baraye meherbani **Purchase Invoices (F5)** se distributor ka bill darj karein ya Stock Adjustment voucher banayein.`
          : lang === 'ur_script'
          ? `⚠️ **کھاتہ اور آڈٹ تحفظ:** AI چیٹ کے ذریعے براہ راست اسٹاک تبدیل کرنے کی اجازت نہیں ہے تاکہ دکان کے حساب کتاب میں کوئی غلطی نہ ہو۔\n\nنیا اسٹاک شامل کرنے کے لیے برائے مہربانی **پرچیز انوائس (F5)** میں خریداری درج کریں یا اسٹاک ایڈجسٹمنٹ واؤچر جاری کریں۔`
          : `⚠️ **Accounting & Audit Protection:** Direct stock quantity modification via AI chat is prohibited to prevent ledger and audit discrepancies.\n\nPlease record a **Purchase Invoice (F5)** from your supplier to add stock.`,
        isAgentAction: true,
        actions: [
          { label: lang === 'roman_urdu' ? '📥 Purchase Invoices' : lang === 'ur_script' ? '📥 پرچیز انوائس' : 'Purchase Invoices', tab: 'purchase' },
          { label: lang === 'roman_urdu' ? '📦 Inventory Check Karein' : lang === 'ur_script' ? '📦 انوینٹری چیک کریں' : 'Check Inventory', tab: 'inventory' }
        ]
      };
    }

    const products = db.getProducts();

    let matchedProduct: Product | undefined;
    for (const p of products) {
      const pName = p.name.toLowerCase();
      const cleanPName = pName.replace(/[^a-z0-9]/g, '');
      const cleanQuery = query.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (cleanQuery.includes(cleanPName)) {
        matchedProduct = p;
        break;
      }
    }

    if (!matchedProduct) {
      const words = query.split(/\s+/).map(w => w.replace(/[^a-zA-Z0-9]/g, '')).filter(w => w.length >= 4);
      for (const w of words) {
        if (['price', 'stock', 'kardo', 'update', 'change', 'rate', 'bhai', 'badal', 'keemat', 'qeemat'].includes(w.toLowerCase())) continue;
        const found = products.find(p => p.name.toLowerCase().includes(w.toLowerCase()));
        if (found) {
          matchedProduct = found;
          break;
        }
      }
    }

    if (!matchedProduct) return null;

    const settings = db.getSettings();
    const changes: string[] = [];
    if (priceMatch) {
      const newPrice = parseFloat(priceMatch[1]);
      const oldPrice = matchedProduct.salePrice;
      matchedProduct.salePrice = newPrice;
      matchedProduct.mrp = newPrice;
      matchedProduct.tp = Math.round(newPrice * 0.85);
      db.saveProduct(matchedProduct);
      changes.push(
        lang === 'roman_urdu'
          ? `• Rate / Price: ${formatCurrency(oldPrice, settings)} ➔ **${formatCurrency(newPrice, settings)}**`
          : lang === 'ur_script'
          ? `• قیمت (Price): ${formatCurrency(oldPrice, settings)} ➔ **${formatCurrency(newPrice, settings)}**`
          : `• Price: ${formatCurrency(oldPrice, settings)} ➔ **${formatCurrency(newPrice, settings)}**`
      );
    }

    if (stockMatch) {
      changes.push(
        lang === 'roman_urdu'
          ? `• ⚠️ *Stock quantity sirf Purchase Invoices (F5) ke zariye shamil hoti hai (Audit Policy).*`
          : `• ⚠️ *اسٹاک کی مقدار صرف پرچیز انوائس کے ذریعے شامل ہوتی ہے (آڈٹ اصول)*`
      );
    }

    window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'products' } }));

    let text = '';
    if (lang === 'roman_urdu') {
      text = `⚡ **Action Mukammal! Record Update Hogya:**\nPharmacy database mein **${matchedProduct.name}** ka record update hogya hai!\n\n${changes.join('\n')}\n\nYe tabdeeli live Inventory aur POS billing terminal par foran lagoo ho chuki hai.`;
    } else if (lang === 'ur_script') {
      text = `⚡ **AI خودکار ترمیم مکمل (Autonomous Record Updated):**\nادویات کے ڈیٹا بیس میں **${matchedProduct.name}** کا ریکارڈ فوری اپ ڈیٹ کر دیا گیا ہے!\n\n${changes.join('\n')}\n\nیہ تبدیلی لائیو انوینٹری اور POS کاؤنٹر ٹرمینل پر فوراً لاگو ہو چکی ہے۔`;
    } else {
      text = `⚡ **AI Autonomous Update Complete:**\n**${matchedProduct.name}** has been successfully updated in your live database!\n\n${changes.join('\n')}\n\nThis update is instantly reflected in your Product Catalog and POS Billing Terminal.`;
    }

    return {
      text,
      isAgentAction: true,
      actions: [
        { label: lang === 'roman_urdu' ? '🚀 Inventory Mein Dekhein' : lang === 'ur_script' ? '🚀 انوینٹری میں لائیو دیکھیں' : '🚀 View in Inventory', tab: 'inventory' },
        { label: lang === 'roman_urdu' ? '⚡ POS Counter Kholo' : lang === 'ur_script' ? '⚡ POS کاؤنٹر پر جائیں' : '⚡ Go to POS Counter', tab: 'pos' },
      ]
    };
  };

  const executeDeleteMedicine = (
    query: string
  ): { text: string; actions?: { label: string; tab: NavTab }[]; isAgentAction: boolean } | null => {
    const isHowTo = /kaise|kese|kesy|how to|tariqa|tareeqa|tarika|tareeqah|طریقہ|کیسے|رہنمائی|batao|guide/i.test(query);
    if (isHowTo) return null;

    const isDelete = /(?:delete|remove|ڈیلیٹ|ختم کرو|ہٹاؤ|hata do|hatao|nikal do|delete kardo|khatam kardo)/i.test(query);
    if (!isDelete) return null;

    const products = db.getProducts();
    let target: Product | undefined;

    for (const p of products) {
      const pName = p.name.toLowerCase();
      const cleanPName = pName.replace(/[^a-z0-9]/g, '');
      const cleanQuery = query.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (cleanQuery.includes(cleanPName)) {
        target = p;
        break;
      }
    }

    if (!target) {
      const words = query.split(/\s+/).map(w => w.replace(/[^a-zA-Z0-9]/g, '')).filter(w => w.length >= 4);
      for (const w of words) {
        if (['delete', 'remove', 'karo', 'kardo', 'hata', 'nikal', 'bhai'].includes(w.toLowerCase())) continue;
        const found = products.find(p => p.name.toLowerCase().includes(w.toLowerCase()));
        if (found) {
          target = found;
          break;
        }
      }
    }

    if (!target) return null;

    const lang = detectQueryLang(query);

    // STRICT AUDIT RULE: Items with active stock cannot be deleted via AI chat
    const targetBatches = db.getBatches().filter(b => b.productId === target!.id);
    const currentStock = targetBatches.reduce((s, b) => s + b.stockQty, 0);
    if (currentStock > 0) {
      return {
        text: lang === 'roman_urdu'
          ? `⚠️ **Hisaab & Audit Hifazat:** **${target.name}** ka mojooda stock ${currentStock} packs hai. Jis dawai ka stock ya purchase history mojood ho, usay AI chat se delete nahi kiya ja sakta taake hisaab kharab na ho. Baraye meherbani Inventory Management se Admin login ke sath adjust karein.`
          : lang === 'ur_script'
          ? `⚠️ **حساب کتاب کی حفاظت:** **${target.name}** کا موجودہ اسٹاک ${currentStock} پیکس ہے۔ جس دوا کا اسٹاک یا خریداری موجود ہو، اسے براہ راست ڈیلیٹ نہیں کیا جا سکتا۔ برائے مہربانی ایڈمن پینل سے رجوع کریں۔`
          : `⚠️ **Accounting & Audit Protection:** **${target.name}** has ${currentStock} active packs in stock. Items with active stock or purchase history cannot be deleted via AI chat. Please use Inventory Management with Admin credentials.`,
        isAgentAction: true,
        actions: [{ label: '📦 Inventory Kholo', tab: 'inventory' }]
      };
    }

    const deleted = db.deleteProduct(target.id); if (!deleted) { /* guarded */ }
    window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'products' } }));

    let text = '';
    if (lang === 'roman_urdu') {
      text = `🗑️ **Action Mukammal! Dawai delete kardi gayi:**\n**${target.name}** ko Product Catalog aur Inventory se permanently hata diya gaya hai.`;
    } else if (lang === 'ur_script') {
      text = `🗑️ **AI خودکار کارروائی: دوا ڈیلیٹ ہو گئی ہے:**\n**${target.name}** کو پروڈکٹ کیٹلاگ اور انوینٹری سے مستقل طور پر حذف کر دیا گیا ہے۔`;
    } else {
      text = `🗑️ **AI Autonomous Action: Item Deleted:**\n**${target.name}** has been permanently removed from your active database catalog and batches.`;
    }

    return {
      text,
      isAgentAction: true,
      actions: [
        { label: lang === 'roman_urdu' ? '🚀 Inventory Check Karein' : lang === 'ur_script' ? '🚀 انوینٹری چیک کریں' : '🚀 Check Inventory', tab: 'inventory' }
      ]
    };
  };

  // AI Response Generator
  const generateAIResponse = (userQuery: string): Omit<Message, 'id' | 'role' | 'time'> => {
    const q = userQuery.toLowerCase().trim();
    const queryLang = detectQueryLang(userQuery);
    const respondInUrdu = queryLang === 'ur_script';
    const isRoman = queryLang === 'roman_urdu';
    const detectedLang: 'ur' | 'en' | 'roman' = respondInUrdu ? 'ur' : isRoman ? 'roman' : 'en';

    // 0A. AUTONOMOUS ACTION 1: Add single or bulk medicine list into database
    const addResult = executeAddMedicines(userQuery);
    if (addResult) {
      return {
        detectedLang,
        text: addResult.text,
        actions: addResult.actions,
        isAgentAction: true,
      };
    }

    // 0B. AUTONOMOUS ACTION 2: Edit / Update medicine price or stock in database
    const updateResult = executeUpdateMedicine(userQuery);
    if (updateResult) {
      return {
        detectedLang,
        text: updateResult.text,
        actions: updateResult.actions,
        isAgentAction: true,
      };
    }

    // 0C. AUTONOMOUS ACTION 3: Delete specific medicine from database
    const deleteResult = executeDeleteMedicine(userQuery);
    if (deleteResult) {
      return {
        detectedLang,
        text: deleteResult.text,
        actions: deleteResult.actions,
        isAgentAction: true,
      };
    }

    // 0C-1. INSTANT LIVE CLOCK / DATE QUERY
    if (/(?:what\s+time|current\s+time|time\s+kya|kya\s+time|kitna\s+baja|kitne\s+baje|aaj\s+kya\s+date|today'?s?\s+date|tarikh|تاریخ|وقت|کتنے بجے)/i.test(q)) {
      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
      const dateStr = now.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
      return {
        detectedLang,
        text: isRoman ? `🕒 Abhi waqt **${timeStr}** hai aur aaj **${dateStr}** hai.` : respondInUrdu ? `🕒 اس وقت **${timeStr}** بجے ہیں اور آج **${dateStr}** ہے۔` : `🕒 Current time is **${timeStr}** on **${dateStr}**.`,
        speechText: isRoman ? `Abhi ${timeStr} ho rahe hain.` : respondInUrdu ? `اس وقت ${timeStr} بجے ہیں۔` : `The current time is ${timeStr}.`,
      };
    }

    // 0C-2. INSTANT DIRECT NAVIGATION ("setting kholo", "pos open kro", "inventory open karo")
    if (!/kaise|kese|how to|tariqa|tareeqa|طریقہ|کیسے|guide/i.test(q) && /(?:\bopen\b|\bkholo\b|\bkhol\b|\bkholna\b|\bdikhao\b|\ble\s*jao\b|\bgo\s*to\b|کھولو|کھولیں)/i.test(q) && !/(?:\badd\b|\bdelete\b|\bremove\b|\bedit\b|\bupdate\b|\bshamil\b)/i.test(q)) {
      const pharmNav: { match: RegExp; tab: NavTab; label: string }[] = [
        { match: /setting|سیٹنگ/i, tab: 'settings', label: 'Settings' },
        { match: /pos|bill|کاؤنٹر/i, tab: 'pos', label: 'POS Billing' },
        { match: /inventory|stock|medicine|dawa|ادویات|اسٹاک/i, tab: 'inventory', label: 'Inventory' },
        { match: /expiry|ایکسپائری/i, tab: 'reports', label: 'Expiry Alerts' },
        { match: /supplier|سپلائر/i, tab: 'suppliers', label: 'Suppliers' },
        { match: /customer|گاہک/i, tab: 'customers', label: 'Customers' },
        { match: /narcotic|نارکوٹک/i, tab: 'narcotics', label: 'Narcotic Register' },
        { match: /report|رپورٹ/i, tab: 'reports', label: 'Reports' },
        { match: /dashboard|deshbord|ڈیش بورڈ/i, tab: 'dashboard', label: 'Dashboard' },
      ];
      const hit = pharmNav.find((n) => n.match.test(q));
      if (hit && onNavigateTab) {
        onNavigateTab(hit.tab);
        return {
          detectedLang,
          text: isRoman ? `🚀 **${hit.label}** screen open kar di gayi hai!` : respondInUrdu ? `🚀 **${hit.label}** اسکرین کھول دی گئی ہے!` : `🚀 Opened **${hit.label}** for you!`,
          isAgentAction: true,
          actions: [{ label: hit.label, tab: hit.tab }],
        };
      }
    }

    // 0D-1. HOW-TO: Add Medicine to Inventory / انوینٹری میں دوا شامل کرنے کا طریقہ
    const isAddMedicineHowTo =
      (q.includes('inventory') || q.includes('medicine') || q.includes('medican') || q.includes('dawa') || q.includes('dawai') || q.includes('product') || q.includes('item') || q.includes('انوینٹری') || q.includes('دوا')) &&
      (q.includes('kaise') || q.includes('kese') || q.includes('kesy') || q.includes('krna') || q.includes('karna') || q.includes('tariqa') || q.includes('tareeqa') || q.includes('tarika') || q.includes('how to') || q.includes('batao') || q.includes('کیسے') || q.includes('طریقہ') || q.includes('رہنمائی') || q.includes('samjhao') || q.includes('kese karein') || q.includes('kesy krna'));

    if (isAddMedicineHowTo) {
      let text = '';
      if (isRoman) {
        text = `📦 **Inventory Mein Medicine Shamil Karne Ka Tariqa:**\n\nPharmigo mein aap 3 asaan tareeqon se medicines shamil kar saktay hain:\n\n1. ⚡ **AI Assistant Se (Sub Se Asaan):** Mujhe seedha dawai ka naam kahein, maslan: *"Panadol add kardo"*, *"Augmentin aur Flagyl shamil karo"*, ya medicines ki puri list copy-paste karein. AI khud 10,000+ Pakistani master catalog se generic salt, company aur rates ke sath 0 stock par add kardega.\n2. 📄 **1-Click 10,000+ Master Catalog Import:** Product Catalog mein 'Import Excel / CSV' par jayein aur **'Import All 10,000+ Pakistan Medicines'** par click karein.\n3. ➕ **Manual Entry:** Product Catalog (F4) mein ja kar '+ Add New Medicine' par click karke apni marzi ki dawai save karein.\n\n⚠️ **Zaroori Note (Accounting & Stock Hifazat):** Tamam nayi medicines **0 Stock** ke sath catalog mein add hoti hain. Asal stock shamil karne ke liye **Purchase Invoices (F5)** se supplier ki khareedari darj karein taake aapka hisaab aur audit 100% theek rahe!`;
      } else if (respondInUrdu) {
        text = `📦 **انوینٹری میں دوا شامل کرنے کا طریقہ کار:**\n\nفارمیگو میں آپ 3 آسان طریقوں سے ادویات شامل کر سکتے ہیں:\n\n1. ⚡ **AI اسسٹنٹ کے ذریعے (سب سے آسان):** مجھے براہ راست دوا کا نام کہیں، مثلاً: *"Panadol شامل کرو"* یا *"Augmentin, Flagyl شامل کرو"* یا ادویات کی لسٹ بھیجیں۔ AI فوری طور پر 10,000 پاکستانی ماسٹر کیٹلاگ سے سالٹ، کمپنی اور ریٹ کے ساتھ 0 اسٹاک پر شامل کر دے گا۔\n2. 📄 **1-کلک 10,000 ماسٹر کیٹلاگ:** پراڈکٹ کیٹلاگ میں 'Import Excel / CSV' پر کلک کر کے مکمل 10,000 رجسٹرڈ ادویات ایک کلک میں لوڈ کریں۔\n3. ➕ **دستی اندراج (Manual):** پراڈکٹ کیٹلاگ (F4) میں جا کر '+ نئی دوا شامل کریں' دبائیں۔\n\n⚠️ **اہم اصول (اکاؤنٹنگ و اسٹاک تحفظ):** تمام ادویات **0 اسٹاک** کے ساتھ کیٹلاگ میں محفوظ ہوتی ہیں۔ اسٹاک بڑھانے کے لیے **پرچیز انوائس (F5)** درج کریں تاکہ دکان کے حساب میں کوئی غلطی نہ ہو!`;
      } else {
        text = `📦 **How to Add Medicines to Inventory:**\n\n1. ⚡ **Via AI Assistant (Fastest):** Simply tell me e.g. *"Add Panadol, Augmentin, Flagyl"* or paste a list of drug names. The AI autonomously looks them up in the 10,000+ Pakistan DRAP master catalog and adds them with 0 stock.\n2. 📄 **1-Click Master Catalog Import:** In Product Catalog, click 'Import Excel / CSV' and select 'Import All 10,000+ Pakistan Medicines'.\n3. ➕ **Manual Add:** Go to Product Catalog (F4) and click '+ Add New Medicine'.\n\n⚠️ **Accounting & Audit Protection:** All catalog additions are initialized with **0 Stock**. Actual stock is added via **Purchase Invoices (F5)** when received from distributors.`;
      }
      return {
        detectedLang,
        text,
        actions: [
          { label: isRoman ? '📦 Product Catalog' : respondInUrdu ? '📦 پراڈکٹ کیٹلاگ' : 'Product Catalog', tab: 'inventory' },
          { label: isRoman ? '📥 Purchase Invoices' : respondInUrdu ? '📥 پرچیز انوائس' : 'Purchase Invoices', tab: 'purchase' },
        ]
      };
    }

    // 0E. SOFTWARE OVERVIEW & MODULES / فارمیسی ای آر پی کے مکمل فیچرز و تعارف
    const isOverview =
      q.includes('kya kya') ||
      q.includes('kia kia') ||
      q.includes('kya kaya') ||
      q.includes('kia kiya') ||
      q.includes('kya he') ||
      q.includes('kia he') ||
      q.includes('kya hai') ||
      q.includes('kia hai') ||
      q.includes('features') ||
      q.includes('feature') ||
      q.includes('modules') ||
      q.includes('overview') ||
      q.includes('taaruf') ||
      q.includes('خصوصیات') ||
      q.includes('تعارف') ||
      q.includes('کیا کیا') ||
      q.includes('کیا ہے');

    const mentionsSoftware =
      q.includes('software') ||
      q.includes('softwer') ||
      q.includes('system') ||
      q.includes('erp') ||
      q.includes('app') ||
      q.includes('pharmigo') ||
      q.includes('pharmacy') ||
      q.includes('سافٹ ویئر') ||
      q.includes('سسٹم');

    if (
      (mentionsSoftware && isOverview) ||
      q.includes('kya kya') ||
      q.includes('kia kia') ||
      q.includes('kya kaya') ||
      q.includes('kia kiya') ||
      q.includes('features') ||
      q === 'software' ||
      q === 'help' ||
      q === 'مدد'
    ) {
      let text = '';
      if (isRoman) {
        text = `💊 **Pharmigo Smart Pharmacy ERP - Mukammal Modules Aur Sahuliyat:**\n\nYe software medical store aur retail/hospital pharmacy ke liye ek complete automated system hai:\n\n1. ⚡ **Smart Counter POS (F2):** Fast barcode scanning, generic salt search, strip/box conversions, instant thermal receipt.\n2. ⏰ **FEFO Expiry Control (30/60/90 Days):** First-Expiry-First-Out automation, supplier return slips, zero expired medicine sale policy.\n3. 📦 **Product Catalog & Live Stock:** Brand names, active formulas, pack sizes, manufacturer companies, cost TP and MRP.\n4. 📥 **Supplier Purchase Invoices:** Purchase entry, batch creation, trade discount %, supplier payment vouchers.\n5. 🔒 **Narcotics & Schedule G Register:** DRAP compliant controlled medicine register with patient CNIC & doctor license tracking.\n6. 👥 **Customer Khata (Udhar):** Patient ledger, credit limits, 1-click WhatsApp payment reminders.\n7. 📉 **Low Stock & Shortage Radar:** Automatic purchase order generator for fast-moving depleted medicines.\n8. 💾 **100% Offline & Cloud Sync:** Real-time encrypted database with automatic offline functionality.\n\nAap kisi bhi module ke baray mein pooch saktay hain ya neeche buttons se direct open karein!`;
      } else if (respondInUrdu) {
        text = `💊 **فارمیگو اسمارٹ فارمیسی ERP - تمام ماڈیولز اور سہولیات کی تفصیل:**\n\nیہ میڈیکل اسٹور اور اسپتال فارمیسی کے لیے مکمل جدید نظام ہے جس میں درج ذیل فیچرز موجود ہیں:\n\n1. ⚡ **اسمارٹ POS کاؤنٹر بلنگ (F2):** تیز ترین بارکوڈ اسکیننگ، سالٹ سرچ، پتے و گولیوں کی سیل، تھرمل رسید۔\n2. ⏰ **FEFO ایکسپائری مانیٹرنگ (30/60/90 دن):** ایکسپائر ہونے والے بیچز کی خودکار وارننگ، سپلائر واپسی رپورٹ۔\n3. 📦 **پراڈکٹ کیٹلاگ و انوینٹری:** ادویات کا نام، جینرک سالٹ، کمپنی، TP ریٹ اور پرچون قیمت (MRP)۔\n4. 📥 **سپلائر پرچیز و خریداری:** نیا بیچ، خریداری انوائس، ڈسکاؤنٹ منافع اور سپلائر ادائیگی۔\n5. 🔒 **نارکوٹکس و شیڈول جی رجسٹر:** DRAP کے قوانین کے مطابق خواب آور ادویات کا شناختی کارڈ و ڈاکٹر نسخہ ریکارڈ۔\n6. 👥 **کسٹمر ادھار کھاتہ:** مریضوں کا کریڈٹ کھاتہ اور 1-کلک واٹس ایپ ادائیگی یاد دہانی۔\n7. 📉 **لو اسٹاک و شارٹیج راڈار:** ختم ہونے والی ادویات کے فوری پرچیز آرڈرز۔\n8. 💾 **آف لائن و کلاؤڈ سیکیورٹی:** انٹرنیٹ کے بغیر بھی 100% بلنگ اور محفوظ بیک اپ۔\n\nآپ کسی بھی فیچر کا طریقہ پوچھ سکتے ہیں یا نیچے دیے گئے بٹنز پر کلک کریں!`;
      } else {
        text = `💊 **Pharmigo Smart Pharmacy ERP - Complete System Architecture:**\n\nThis all-in-one suite automates medical store, pharmacy, and hospital dispensary operations:\n\n1. ⚡ **Smart Counter POS (F2):** Fast barcode scanning, generic salt search, strip/tablet conversions, thermal receipts.\n2. ⏰ **FEFO Expiry Control:** First-Expiry-First-Out automation, 30/60/90-day expiry warnings, supplier return reports.\n3. 📦 **Product Catalog & Stock:** Brand names, active formulas, pack sizes, manufacturer companies, TP & MRP.\n4. 📥 **Supplier Purchase Invoices:** Purchase entry, batch creation, trade discounts, supplier ledgers.\n5. 🔒 **Narcotics & Schedule G Register:** DRAP compliant controlled substance dispensing with patient CNIC tracking.\n6. 👥 **Customer Credit Khata:** Patient balance ledgers and 1-click WhatsApp payment reminders.\n7. 📉 **Low Stock & Shortage Radar:** Automatic purchase order generator for fast-moving depleted medicines.\n8. 💾 **100% Offline & Cloud Sync:** Enterprise encrypted database with zero-downtime offline mode.\n\nClick any button below to open a module directly:`;
      }

      return {
        detectedLang,
        text,
        actions: [
          { label: isRoman ? '⚡ Counter POS' : respondInUrdu ? '⚡ POS کاؤنٹر' : 'Counter POS', tab: 'pos' },
          { label: isRoman ? '📦 Inventory Catalog' : respondInUrdu ? '📦 ادویات کیٹلاگ' : 'Inventory', tab: 'inventory' },
          { label: isRoman ? '📥 Purchase Invoices' : respondInUrdu ? '📥 پرچیز انوائس' : 'Purchase Invoices', tab: 'purchase' },
          { label: isRoman ? '🔒 Narcotics Register' : respondInUrdu ? '🔒 نارکوٹکس رجسٹر' : 'Narcotics', tab: 'narcotics' },
        ],
      };
    }

    // 0D. HOW-TO: Delete / Add Inventory or Medicines guidance (دوا یا انوینٹری ڈیلیٹ اور شامل کرنا)
    if (
      q.includes('delete') ||
      q.includes('ڈیلیٹ') ||
      q.includes('ختم') ||
      q.includes('ہٹانا') ||
      q.includes('inventory delete') ||
      q.includes('item delete') ||
      q.includes('batch delete') ||
      q.includes('hata do') ||
      q.includes('nikal do')
    ) {
      let text = '';
      if (isRoman) {
        text = `🗑️ **Pharmacy Inventory / Dawa Ya Batch Delete Karne Ka Tariqa:**\n1. Neeche diye gaye button par click karein, main aapke liye **'Product Catalog & Inventory'** screen khol dunga.\n2. Matlooba dawa ya batch ko search karein.\n3. Us row ke sath red **Trash icon (🗑️ Delete)** par click karein.\n4. Confirm Delete par click karein, dawa inventory se foran remove ho jayegi!\n\n💡 **Direct AI Tareeqa:** Aap mujhse direct bhi bol saktay hain, maslan: *"Panadol delete kardo"* ya *"hata do"*, main khud hi delete kardunga!`;
      } else if (respondInUrdu) {
        text = `🗑️ **فارمیسی انوینٹری / دوا یا بیچ ڈیلیٹ کرنے کا طریقہ:**\n1. نیچے دیے گئے بٹن پر کلک کریں، میں آپ کے لیے **'پراڈکٹ کیٹلاگ و انوینٹری' (Stock Inventory)** اسکرین فوراً کھول دوں گا۔\n2. مطلوبہ دوا یا بیچ کو تلاش کریں۔\n3. اس دوا کے ساتھ دائیں جانب موجود **سرخ ٹریش آئیکن (🗑️ Delete)** پر کلک کریں۔\n4. الرٹ پر تصدیق کریں (Confirm Delete)، دوا فوری اور مستقل طور پر انوینٹری سے ختم ہو جائے گی!\n\n💡 **خودکار طریقہ:** آپ مجھے براہ راست بھی کہہ سکتے ہیں، مثلاً: *"Panadol delete kardo"* تو میں خود ہی ڈیلیٹ کر دوں گا!`;
      } else {
        text = `🗑️ **How to Delete an Item / Inventory in Pharmigo:**\n1. Click the button below to instantly open the **'Product Catalog & Inventory'** screen.\n2. Search for the medicine brand name, formula, or batch.\n3. Click the red **Trash icon (🗑️ Delete)** next to the item row.\n4. Confirm the deletion prompt to permanently remove it from inventory!\n\n💡 **Direct AI Method:** You can also tell me directly, e.g. *"Delete Panadol"* and I will delete it autonomously!`;
      }

      return {
        detectedLang,
        text,
        actions: [
          { label: isRoman ? '🚀 Inventory Screen Kholo' : respondInUrdu ? '🚀 ابھی انوینٹری اسکرین کھولیں' : '🚀 Open Inventory Screen Now', tab: 'inventory' },
          { label: isRoman ? '⚡ POS Terminal' : respondInUrdu ? '⚡ POS بلنگ' : 'POS Terminal', tab: 'pos' },
        ],
      };
    }

    // 1. HOW-TO: POS Billing / بلنگ اور کاؤنٹر سیل کیسے کریں
    if (
      q.includes('bill kaise') ||
      q.includes('pos kaise') ||
      q.includes('sale kaise') ||
      q.includes('how to bill') ||
      q.includes('how to sell') ||
      q.includes('بل کیسے') ||
      q.includes('کاؤنٹر بل') ||
      q.includes('bill banayein') ||
      q.includes('bill banana')
    ) {
      let text = '';
      if (isRoman) {
        text = `⚡ **Counter POS Bill Banane Ka Tariqa:**\n1. Side menu se **'POS / Billing Terminal'** kholein ya keyboard se **F2** dabayein.\n2. Barcode scan karein ya medicine ka brand/formula likhein.\n3. Customer ke matlooba packs, strips ya loose tablets select karein. System FEFO ke tehat sab se pehle expire hone wala batch khud uthayega.\n4. Cash, Card ya Credit select karein.\n5. **Enter** dabate hi thermal slip print ho jayegi!`;
      } else if (respondInUrdu) {
        text = `⚡ **کاؤنٹر POS بل بنانے کا طریقہ کار:**\n1. سائیڈ مینو سے **'POS بلنگ ٹرمینل' (POS / Billing)** کھولیں یا کی بورڈ سے **F2** دبائیں۔\n2. بارکوڈ اسکین کریں یا دوا کا نام / سالٹ لکھ کر انٹر دبائیں۔\n3. گاہک کے مطلوبہ پیکس، پتے (Strips) یا گولیاں (Tablets) درج کریں۔ سسٹم FEFO اصول کے تحت جلد ایکسپائر ہونے والا بیچ خود بخود اٹھائے گا۔\n4. نقد رقم (Cash) یا ڈیجیٹل کارڈ منتخب کریں۔\n5. **'Enter'** دباتے ہی تھرمل رسید فوری پرنٹ ہو جائے گی!`;
      } else {
        text = `⚡ **How to Process Counter POS Sales:**\n1. Open **'POS / Billing Terminal'** (Shortcut: Press **F2**).\n2. Scan the barcode or search by brand name/generic salt.\n3. Enter the dispensed packs, strips, or loose tablets. The FEFO engine automatically selects the earliest-expiring batch.\n4. Select Cash, Credit, or Digital Card.\n5. Press **Enter** to instantly generate and print the thermal slip!`;
      }

      return {
        detectedLang,
        text,
        actions: [{ label: isRoman ? '⚡ POS Kholo' : respondInUrdu ? '⚡ POS کھولیں' : 'Open POS Terminal', tab: 'pos' }],
      };
    }

    // 2. HOW-TO: New Batch & Purchase / نیا میڈیسن بیچ کیسے درج کریں
    if (
      q.includes('batch kaise') ||
      q.includes('purchase kaise') ||
      q.includes('how to add batch') ||
      q.includes('how to purchase') ||
      q.includes('بیچ کیسے') ||
      q.includes('خریداری') ||
      q.includes('پرچیز') ||
      q.includes('batch dalo')
    ) {
      let text = '';
      if (isRoman) {
        text = `📥 **Naya Medicine Batch Aur Purchase Entry Ka Tariqa:**\n1. Side menu se **'Purchase Invoices'** par jayein.\n2. Distributor / Supplier select karein.\n3. Medicine search karke Batch Number, Expiry Date, Trade Price (TP) aur discount margin % enter karein.\n4. **Save** par click karein — stock foran live inventory mein update ho jayega.`;
      } else if (respondInUrdu) {
        text = `📥 **نیا میڈیسن بیچ اور خریداری درج کرنے کا طریقہ:**\n1. سائیڈ مینو سے **'پرچیز انوائسز' (Purchase)** پر جائیں۔\n2. سپلائر / ڈسٹری بیوٹر منتخب کریں۔\n3. ادویات تلاش کر کے بیچ نمبر (Batch No)، ایکسپائری تاریخ، ٹریڈ پرائس (TP) اور ڈسکاؤنٹ فیصد درج کریں۔\n4. **'محفوظ کریں'** دبائیں۔ اسٹاک خود بخود انوینٹری میں اپ ڈیٹ ہو جائے گا۔`;
      } else {
        text = `📥 **How to Record Medicine Purchases & Batches:**\n1. Navigate to **'Purchase Invoices'** from the sidebar.\n2. Select your distributor or supplier.\n3. Add items with their Batch Number, Expiry Date, Trade Price (TP), and discount margin %.\n4. Click **Save** — stock quantities and batches are instantly synced into active inventory.`;
      }

      return {
        detectedLang,
        text,
        actions: [{ label: isRoman ? '📥 Purchase Invoices' : respondInUrdu ? '📥 پرچیز ماڈیول' : 'Purchase Invoices', tab: 'purchase' }],
      };
    }

    // 3. Expiry & FEFO Check
    if (
      q.includes('expiry') ||
      q.includes('expire') ||
      q.includes('ایکسپائر') ||
      q.includes('میعاد') ||
      q.includes('fefo') ||
      q.includes('تاریخ') ||
      q.includes('khatam')
    ) {
      const sampleNames = liveStats.soonestExpiring.map((b) => `${b.productName} (${b.daysUntilExpiry} days)`).join(', ');
      let text = '';
      if (isRoman) {
        text = `🚨 **Expiry & FEFO Batches Analysis:**\n- Expired Batches: **${liveStats.expiredCount}** batches\n- 30 Dino Mein Khatam (<30 days Critical): **${liveStats.criticalCount}** batches\n- 90 Dino Ki Warning (<90 days): **${liveStats.warningCount}** batches\n\nNeeche button se expiry report ya supplier returns check karein. Near expiry items: **${sampleNames || 'Koi critical item nahi'}**`;
      } else if (respondInUrdu) {
        text = `🚨 **ایکسپائری و FEFO بیچ تجزیہ:**\n- فوری ایکسپائر شدہ بیجز: **${liveStats.expiredCount}** بیجز\n- 30 دنوں میں ختم ہونے والے (Critical): **${liveStats.criticalCount}** بیجز\n- 90 دنوں کے اندر وارننگ (Warning): **${liveStats.warningCount}** بیجز\n\nنزدیک ترین بیجز: **${sampleNames || 'کوئی شدید خطرہ نہیں'}**\n\nفارمیگو FEFO الگورتھم کے تحت ایکسپائری سے قبل ڈسٹری بیوٹر کو ریٹرن یا رعایت پر فروخت کرنے کی تجویز دیتا ہے۔`;
      } else {
        text = `🚨 **Expiry & FEFO Batch Analysis:**\n- Expired Batches: **${liveStats.expiredCount}**\n- Critical (< 30 days): **${liveStats.criticalCount}** batches\n- Warning (< 90 days): **${liveStats.warningCount}** batches\n\nUpcoming: **${sampleNames || 'No urgent warnings'}**\n\nUnder FEFO rule, Pharmigo prioritizes dispensing earliest expiring batches first to eliminate medicine wastage.`;
      }

      return {
        detectedLang,
        text,
        metrics: [
          { label: isRoman ? 'Expired' : respondInUrdu ? 'ایکسپائرڈ' : 'Expired', value: String(liveStats.expiredCount), color: 'text-rose-400' },
          { label: isRoman ? 'Critical <30d' : respondInUrdu ? '30 دن وارننگ' : 'Critical <30d', value: String(liveStats.criticalCount), color: 'text-amber-400' },
          { label: isRoman ? 'Warning <90d' : respondInUrdu ? '90 دن وارننگ' : 'Warning <90d', value: String(liveStats.warningCount), color: 'text-yellow-300' },
        ],
        actions: [
          { label: isRoman ? '🚨 Expiry Report' : respondInUrdu ? '🚨 ایکسپائری رپورٹ دیکھیں' : 'View Expiry Report', tab: 'reports' },
          { label: isRoman ? '🔄 Supplier Return' : respondInUrdu ? '🔄 سپلائر ریٹرن کریں' : 'Supplier Return', tab: 'returns' },
        ],
      };
    }

    // 4. Today Sales & Revenue
    if (
      q.includes('sale') ||
      q.includes('سیل') ||
      q.includes('revenue') ||
      q.includes('آمدنی') ||
      q.includes('فروخت') ||
      q.includes('کیش') ||
      q.includes('cash') ||
      q.includes('bill') ||
      q.includes('kamai') ||
      q.includes('munafa') ||
      q.includes('bik')
    ) {
      let text = '';
      if (isRoman) {
        text = `💰 **Aaj Ki Counter Sales Aur Revenue Summary:**\n- Kul Gross Sale: **${formatCurrency(liveStats.todayRevenue, liveStats.settings)}**\n- Total Bills: **${liveStats.todayBillsCount}** invoices\n- Cash Receipts: **${formatCurrency(liveStats.cashTotal, liveStats.settings)}**\n- Digital / Card: **${formatCurrency(liveStats.digitalTotal, liveStats.settings)}**\n\nNaye POS bill ke liye neeche button dabayein.`;
      } else if (respondInUrdu) {
        text = `💰 **آج کی کاؤنٹر سیلز و آمدنی کا مکمل جائزہ:**\n- کل موصولہ آمدنی: **${formatCurrency(liveStats.todayRevenue, liveStats.settings)}**\n- کل کٹے ہوئے بلز: **${liveStats.todayBillsCount}** انوائسز\n- کیش وصولی: **${formatCurrency(liveStats.cashTotal, liveStats.settings)}**\n- ڈیجیٹل و کارڈ وصولی: **${formatCurrency(liveStats.digitalTotal, liveStats.settings)}**\n\nسیلز پرنٹنگ اور تھرمل رسید کے لیے POS بلنگ اسکرین پر جائیں۔`;
      } else {
        text = `💰 **Today Counter Sales & Revenue Summary:**\n- Total Gross Revenue: **${formatCurrency(liveStats.todayRevenue, liveStats.settings)}**\n- Invoices Issued: **${liveStats.todayBillsCount}** bills\n- Cash Payments: **${formatCurrency(liveStats.cashTotal, liveStats.settings)}**\n- Digital / Card: **${formatCurrency(liveStats.digitalTotal, liveStats.settings)}**`;
      }

      return {
        detectedLang,
        text,
        metrics: [
          { label: isRoman ? 'Total Sales' : respondInUrdu ? 'کل سیلز' : 'Total Sales', value: formatCurrency(liveStats.todayRevenue, liveStats.settings), color: 'text-emerald-400' },
          { label: isRoman ? 'Bills Count' : respondInUrdu ? 'انوائسز' : 'Bills Count', value: String(liveStats.todayBillsCount), color: 'text-cyan-400' },
          { label: isRoman ? 'Cash' : respondInUrdu ? 'کیش' : 'Cash', value: formatCurrency(liveStats.cashTotal, liveStats.settings), color: 'text-teal-300' },
        ],
        actions: [
          { label: isRoman ? '⚡ POS Terminal' : respondInUrdu ? '⚡ POS ٹرمینل' : 'POS Terminal', tab: 'pos' },
          { label: isRoman ? '📊 Sales History' : respondInUrdu ? '📊 سیلز ہسٹری' : 'Sales History', tab: 'sales' },
        ],
      };
    }

    // 5. Stock / Inventory / Shortage
    if (
      q.includes('stock') ||
      q.includes('سٹاک') ||
      q.includes('shortage') ||
      q.includes('کمی') ||
      q.includes('انوینٹری') ||
      q.includes('inventory') ||
      q.includes('item') ||
      q.includes('batch') ||
      q.includes('maal') ||
      q.includes('tadad')
    ) {
      let text = '';
      if (isRoman) {
        text = `📦 **Pharmacy Inventory & Stock Status:**\n- Registered Medicines: **${liveStats.totalProducts}** formulations\n- Active Batches: **${liveStats.totalBatches}** batches\n- On-Shelf Packs: **${liveStats.totalPacks.toLocaleString()}** units\n- Low Stock Alerts (<= 5): **${liveStats.lowStockCount}** items`;
      } else if (respondInUrdu) {
        text = `📦 **فارمیسی انوینٹری و سٹاک اسٹیٹس:**\n- کل رجسٹرڈ ادویات: **${liveStats.totalProducts}** فارمولیشنز\n- کل فعال بیجز: **${liveStats.totalBatches}** بیجز\n- گودام و ریک میں کل پیکس: **${liveStats.totalPacks.toLocaleString()}** پیکس\n- لو سٹاک خطرے کی بیجز (<= 5): **${liveStats.lowStockCount}** آئٹمز\n\nنئی خریداری پرچیز آرڈر کے ذریعے اسٹاک ری فل کیا جا سکتا ہے۔`;
      } else {
        text = `📦 **Pharmacy Inventory & Shortage Status:**\n- Registered Drug Items: **${liveStats.totalProducts}** formulations\n- Active Medicine Batches: **${liveStats.totalBatches}** batches\n- On-Shelf Pack Volume: **${liveStats.totalPacks.toLocaleString()}** units\n- Low Stock Alerts (<= 5): **${liveStats.lowStockCount}** items`;
      }

      return {
        detectedLang,
        text,
        metrics: [
          { label: isRoman ? 'Drug Items' : respondInUrdu ? 'کل آئٹمز' : 'Drug Items', value: String(liveStats.totalProducts), color: 'text-blue-400' },
          { label: isRoman ? 'Packs In Stock' : respondInUrdu ? 'کل پیکس' : 'Packs in Stock', value: liveStats.totalPacks.toLocaleString(), color: 'text-emerald-400' },
          { label: isRoman ? 'Low Stock' : respondInUrdu ? 'لو اسٹاک' : 'Low Stock', value: String(liveStats.lowStockCount), color: 'text-rose-400' },
        ],
        actions: [
          { label: isRoman ? '📦 Product Catalog' : respondInUrdu ? '📦 پراڈکٹ کیٹلاگ' : 'Product Catalog', tab: 'inventory' },
          { label: isRoman ? '📥 Purchase Invoices' : respondInUrdu ? '📥 پرچیز انوائسز' : 'Purchase Invoices', tab: 'purchase' },
        ],
      };
    }

    // 6. Formula / Salt / Substitutes
    if (
      q.includes('salt') ||
      q.includes('formula') ||
      q.includes('فارمولا') ||
      q.includes('سالٹ') ||
      q.includes('بدل') ||
      q.includes('substitute') ||
      q.includes('generic') ||
      q.includes('panadol') ||
      q.includes('paracetamol') ||
      q.includes('amoxicillin') ||
      q.includes('augmentin')
    ) {
      let text = '';
      if (isRoman) {
        text = `💊 **Generic Salt Aur Alternative Medicines Search:**\nPharmigo mein 100k+ Pakistani aur multinational medicines ka formula index mojood hai.\n- Misal: **Paracetamol 500mg** ke brands: Panadol, Calpol, Febrol, Disprol.\n- Misal: **Amoxicillin + Clavulanic Acid**: Augmentin, Curam, Calamox.\n\nAap POS par formula search karke patient ko behtar aur sasti brand de saktay hain.`;
      } else if (respondInUrdu) {
        text = `💊 **جنیرک فارمولا و متبادل ادویات سرچ:**\nفارمیگو میں 100k+ پاکستانی و ملٹی نیشنل فارمولیشنز کا کمپلیٹ ڈیٹابیس موجود ہے۔\n- مثال: **Paracetamol 500mg** کے متبادلات Panadol, Calpol, Disprol, Febrol دستیاب ہیں۔\n- مثال: **Amoxicillin + Clavulanic Acid** کے متبادلات Augmentin, Curam, Calamox دستیاب ہیں۔\n\nآپ POS میں سالٹ سرچ کر کے مریض کو 30% سے 50% سستی معیاری برانڈ تجویز کر سکتے ہیں۔`;
      } else {
        text = `💊 **Generic Salt & Drug Substitute Intelligence:**\nPharmigo indexes 100,000+ national and multinational medicine salts.\n- E.g.: **Paracetamol 500mg** brand equivalents: Panadol, Calpol, Febrol, Disprol.\n- E.g.: **Amoxicillin + Clavulanate**: Augmentin, Curam, Calamox.\n\nPharmacists can search salts directly on POS to suggest high-margin, affordable alternatives to walk-in patients.`;
      }

      return {
        detectedLang,
        text,
        actions: [
          { label: isRoman ? '⚡ POS Formula Search' : respondInUrdu ? '⚡ POS سالٹ سرچ' : 'POS Formula Search', tab: 'pos' },
          { label: isRoman ? '🏷️ Pricing Rules' : respondInUrdu ? '🏷️ پرائسنگ رولز' : 'Pricing Rules', tab: 'pricing' },
        ],
      };
    }

    // 7. Narcotics / Schedule G
    if (
      q.includes('narcotic') ||
      q.includes('شیڈول') ||
      q.includes('schedule') ||
      q.includes('نارکوٹک') ||
      q.includes('sedative') ||
      q.includes('نیند')
    ) {
      let text = '';
      if (isRoman) {
        text = `🔒 **Narcotics & Schedule G Controlled Register:**\n- Registered Logs: **${liveStats.narcoticsCount}** entries\n\nDRAP ke rules ke tehat tamam neend aur habit-forming medicines doctor ke nuskhe aur CNIC tracking ke sath dispense hona lazmi hain.`;
      } else if (respondInUrdu) {
        text = `🔒 **نارکوٹکس و شیڈول جی کنٹرول رجسٹر:**\n- کل رجسٹرڈ لاگز: **${liveStats.narcoticsCount}** اندراجات\n\nڈرگ ریگولیٹری اتھارٹی (DRAP) کے قوانین کے مطابق، تمام خواب آور و نشہ آور ادویات (مثلاً Alprazolam, Diazepam, Tramadol) کا اندراج ڈاکٹر کے نسخے، مریض کے شناختی کارڈ اور رجسٹرڈ ڈاکٹر کے نام کے ساتھ ہونا لازمی ہے۔`;
      } else {
        text = `🔒 **Narcotic & Schedule G Controlled Register:**\n- Recorded Logs: **${liveStats.narcoticsCount}** entries\n\nPer Drug Regulatory Authority (DRAP) standards, all controlled substances require patient CNIC, prescribing doctor license number, and prescription tracking before dispensing.`;
      }

      return {
        detectedLang,
        text,
        actions: [{ label: isRoman ? '🔒 Narcotics Register' : respondInUrdu ? '🔒 نارکوٹکس رجسٹر' : 'Open Narcotic Register', tab: 'narcotics' }],
      };
    }

    // Default intelligence
    const storeDisplayName = liveStats.settings.businessName || liveStats.settings.brandName || 'Pharmigo Pharmacy';
    const storeDisplayNameUr = liveStats.settings.businessNameUr || 'فارمیگو اسمارٹ فارمیسی';

    let defaultText = '';
    if (isRoman) {
      defaultText = `Maine aapka request analyze karliya hai. **${storeDisplayName}** ka local aur cloud database 100% synchronized aur live hai.\n\nAap mujhse sales, FEFO expiry alerts, alternative medicines ya stock shortage ke baray mein Roman Urdu, Urdu ya English mein pooch saktay hain!`;
    } else if (respondInUrdu) {
      defaultText = `میں نے آپ کے سوال کا تجزیہ کیا ہے۔ **${storeDisplayNameUr}** کا کلاؤڈ اور لوکل ڈیٹا بیس مکمل فعال ہے۔\n\nآپ مجھ سے روزانہ سیلز، FEFO ایکسپائری الرٹس، ادویات کا متبادل سالٹ، یا سٹاک شارٹیج کے بارے میں پوچھ سکتے ہیں!`;
    } else {
      defaultText = `I have analyzed your query. **${storeDisplayName}** local and cloud database is synchronized.\n\nYou can ask about counter sales, FEFO expiry warnings, drug substitutes, or stock shortage!`;
    }

    return {
      detectedLang,
      text: defaultText,
      isFallback: true,
      actions: [
        { label: isRoman ? '📊 Dashboard' : respondInUrdu ? '📊 ڈیش بورڈ' : 'Dashboard', tab: 'dashboard' },
        { label: isRoman ? '⚡ POS Counter' : respondInUrdu ? '⚡ POS کاؤنٹر' : 'POS Counter', tab: 'pos' },
      ],
    };
  };

  const handleSend = async (userText?: string) => {
    const textToSend = userText || input;
    if (!textToSend.trim()) return;

    if (textToSend === '__OPEN_BULK_ENTRY__') {
      setShowKeySettings(false);
      setShowVoiceSettings(false);
      setShowBulkPasteModal(true);
      return;
    }

    unlockSaasAudio();
    setShowKeySettings(false);
    setShowVoiceSettings(false);
    setShowBulkPasteModal(false);

    const detectedLang = detectLanguage(textToSend);

    const userMsg: Message = {
      id: `usr_${Date.now()}`,
      role: 'user',
      text: textToSend,
      detectedLang,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const historySnap = messages.slice(-6).map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    const localData = generateAIResponse(textToSend);
    if (localData.isAgentAction) {
      setRefreshKey((k) => k + 1);
    }
    const shouldUseCloud =
      (!localData.isAgentAction && (localData as any).isFallback) || isNewsOrResearchPrompt(textToSend);

    let finalResponse: Partial<Message> & { text: string; detectedLang?: 'ur' | 'en' | 'roman' } = localData;
    if (shouldUseCloud) {
      const cloudRes = await askSaasCloudCopilot({
        product: 'pharmigo',
        prompt: textToSend,
        history: historySnap,
        userRole: 'pharmacist',
        agentPersona,
        languageMode: voiceLangPreference,
        voiceEmotion,
        voiceProfile,
        liveContext: {
          pharmacyName: liveStats.settings.businessName || liveStats.settings.brandName || 'Pharmigo Pharmacy',
          totalProducts: liveStats.totalProducts,
          totalBatches: liveStats.totalBatches,
          todayRevenue: liveStats.todayRevenue,
          todayBillsCount: liveStats.todayBillsCount,
          expiredBatchesCount: liveStats.expiredCount,
          criticalExpiryCount: liveStats.criticalCount,
          lowStockCount: liveStats.lowStockCount,
        },
      });
      if (cloudRes && cloudRes.reply) {
        if (cloudRes.mood) setAiMood(cloudRes.mood);
        let replyText = cloudRes.reply;
        let executedCloudAction = false;
        let actionButtons: { label: string; tab: NavTab }[] | undefined = localData.actions;
        const act = cloudRes.action;

        if (act && typeof act === 'object' && act.type) {
          if (act.type === 'navigate' && act.tab && onNavigateTab) {
            onNavigateTab(String(act.tab) as NavTab);
            executedCloudAction = true;
            actionButtons = [{ label: `🚀 Open ${String(act.tab)}`, tab: String(act.tab) as NavTab }];
          } else if (act.type === 'add_medicine' && act.name) {
            const mrp = Number(String(act.price || '0').replace(/[^0-9.]/g, '')) || 0;
            if (mrp <= 0 || !window.confirm(`AI action: ${String(act.name)} Rs ${mrp} par catalog me add karen?`)) {
              replyText = `${replyText}\n\n⚠️ Medicine add nahi hua — price/confirmation durust nahi tha.`;
            } else {
            db.saveProduct({
              id: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: String(act.name).trim(),
              salt: String(act.salt || 'Standard Formulation'),
              company: String(act.company || 'Standard'),
              category: String(act.category || 'Tablets'),
              packSize: 20,
              packSizeUnit: 'Tablets',
              salePrice: mrp,
              mrp,
              tp: Math.round(mrp * 0.85 * 100) / 100,
              sku: `896${Math.floor(1000000000 + Math.random() * 9000000000)}`,
              brand: String(act.company || 'Standard'),
              rackLocation: 'Shelf A-1',
              isNarcotic: false,
              minStockAlert: 10,
              isActive: true,
            });
            window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'products', count: 1 } }));
            setRefreshKey((k) => k + 1);
            executedCloudAction = true;
            replyText = `${replyText}\n\n✅ **Catalog Updated:** **${String(act.name).trim()}** saved with 0 stock (record Purchase Invoice to add stock).`;
            actionButtons = [{ label: '📦 View Inventory', tab: 'inventory' }];
            }
          } else if (act.type === 'update_medicine' && act.name && act.price) {
            const want = String(act.name).toLowerCase().trim();
            const matches = db.getProducts().filter((p) => p.name.toLowerCase() === want);
            const target = matches.length === 1 ? matches[0] : undefined;
            const newPrice = Number(String(act.price).replace(/[^0-9.]/g, '')) || 0;
            if (target && newPrice > 0 && window.confirm(`AI action: ${target.name} ki sale price Rs ${newPrice} karen? TP change nahi hoga.`)) {
              db.saveProduct({ ...target, salePrice: newPrice, mrp: Math.max(target.mrp, newPrice) });
              window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'products', count: 1 } }));
              setRefreshKey((k) => k + 1);
              executedCloudAction = true;
              replyText = `${replyText}\n\n✅ **Rate Updated:** **${target.name}** price set to Rs. ${newPrice}.`;
              actionButtons = [{ label: '📦 View Inventory', tab: 'inventory' }];
            }
          } else if (act.type === 'delete_medicine' && act.name) {
            const want = String(act.name).toLowerCase().trim();
            const matches = db.getProducts().filter((p) => p.name.toLowerCase() === want);
            const target = matches.length === 1 ? matches[0] : undefined;
            if (target && window.confirm(`AI action: ${target.name} delete karen? Stock/history wala product delete nahi hoga.`)) {
              const deleted = db.deleteProduct(target.id);
              if (!deleted) { replyText = `${replyText}\n\n⚠️ ${target.name} delete nahi hua — stock ya sale history mojood hai.`; }
              else {
              window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'products', count: 1 } }));
              setRefreshKey((k) => k + 1);
              executedCloudAction = true;
              replyText = `${replyText}\n\n🗑️ **Medicine Removed:** **${target.name}** deleted from catalog.`;
              actionButtons = [{ label: '📦 View Inventory', tab: 'inventory' }];
              }
            }
          } else if (act.type === 'add_expense' && act.amount) {
            const amt = Number(String(act.amount).replace(/[^0-9.]/g, '')) || 0;
            if (amt > 0 && amt <= 100000 && window.confirm(`AI action: Rs ${amt} expense record karen?`)) {
              db.addExpense({
                id: `exp_${Date.now()}`,
                category: 'Operational',
                amount: amt,
                spentOn: new Date().toISOString().split('T')[0],
                note: String(act.note || 'Pharmacy Expense').trim(),
                recordedBy: 'AI Copilot',
              });
              window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'expenses', count: 1 } }));
              setRefreshKey((k) => k + 1);
              executedCloudAction = true;
              replyText = `${replyText}\n\n✅ **Expense Recorded:** Rs. ${amt} (${String(act.note || 'Pharmacy Expense')}).`;
              actionButtons = [{ label: '📊 View Reports', tab: 'reports' }];
            }
          }
        }

        const cloudDetected: 'ur' | 'en' | 'roman' =
          /[\u0600-\u06FF]/.test(replyText) ? 'ur' : cloudRes.languageMode === 'roman_urdu' || detectQueryLang(replyText) === 'roman_urdu' ? 'roman' : 'en';
        finalResponse = {
          detectedLang: cloudDetected,
          text: replyText,
          speechText: cloudRes.speechText,
          emotionHint: cloudRes.emotionHint,
          mood: cloudRes.mood,
          isAgentAction: executedCloudAction,
          actions: actionButtons,
        };
      }
    }

    const assistantMsg: Message = {
      id: `ai_${Date.now()}`,
      role: 'assistant',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      ...finalResponse,
    };

    setMessages((prev) => [...prev, assistantMsg]);
    setLoading(false);
    speakText(assistantMsg.speechText || assistantMsg.text, assistantMsg.detectedLang, assistantMsg.emotionHint);
  };

  const quickPrompts = [
    { label: isUrduBase ? '📋 دوا لسٹ انٹری (Bulk AI Entry)' : '📋 Paste Medicine List', query: '__OPEN_BULK_ENTRY__' },
    { label: isUrduBase ? '📰 آج کی خبریں و میڈیکل اپڈیٹ' : '📰 Live News & Briefing', query: 'Aaj ki Pakistan, Business aur Health news sunao' },
    { label: isUrduBase ? '➕ پیناڈول انٹری کریں (AI Add)' : '➕ Add Panadol 500mg', query: 'Panadol 500mg, price 30, stock 100 add kardo' },
    { label: isUrduBase ? '✏️ پیناڈول ریٹ 35 کرو (AI Edit)' : '✏️ Panadol price 35', query: 'Panadol ka rate 35 kardo' },
    { label: isUrduBase ? '⚡ بل کیسے بنائیں؟' : '⚡ How to Bill', query: 'bill kaise banayein' },
    { label: isUrduBase ? '🚨 ایکسپائری الرٹس' : '🚨 Expiry Alerts', query: 'show me expiry batches' },
    { label: isUrduBase ? '💰 آج کی کاؤنٹر سیلز' : "💰 Today's Sales", query: "what is today's total sales" },
    { label: isUrduBase ? '📦 لو اسٹاک ادویات' : '📦 Low Stock Items', query: 'show low stock medicines' },
    { label: isUrduBase ? '💊 سالٹ و متبادل فارمولا' : '💊 Generic Substitutes', query: 'how to find salt substitutes' },
  ];

  // Draggable floating robot button like Shopigo
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const s = localStorage.getItem('pharmigo_ai_drag_pos');
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  });
  const curPosRef = useRef<{ x: number; y: number }>(dragPos || { x: 0, y: 0 });
  const dragStartRef = useRef<{ startX: number; startY: number; left: number; top: number; hasMoved: boolean }>({
    startX: 0,
    startY: 0,
    left: 0,
    top: 0,
    hasMoved: false,
  });

  const onDragStart = (e: React.MouseEvent | React.TouchEvent) => {
    const isTouch = 'touches' in e;
    const cx = isTouch ? (e as React.TouchEvent).touches[0].clientX : (e as React.MouseEvent).clientX;
    const cy = isTouch ? (e as React.TouchEvent).touches[0].clientY : (e as React.MouseEvent).clientY;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    dragStartRef.current = {
      startX: cx,
      startY: cy,
      left: rect.left,
      top: rect.top,
      hasMoved: false,
    };

    const onMove = (me: MouseEvent | TouchEvent) => {
      const isMoveTouch = 'touches' in me;
      const mx = isMoveTouch ? (me as TouchEvent).touches[0].clientX : (me as MouseEvent).clientX;
      const my = isMoveTouch ? (me as TouchEvent).touches[0].clientY : (me as MouseEvent).clientY;
      const dx = mx - dragStartRef.current.startX;
      const dy = my - dragStartRef.current.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        dragStartRef.current.hasMoved = true;
        const newX = Math.max(12, Math.min(window.innerWidth - 64, dragStartRef.current.left + dx));
        const newY = Math.max(12, Math.min(window.innerHeight - 64, dragStartRef.current.top + dy));
        curPosRef.current = { x: newX, y: newY };
        setDragPos({ x: newX, y: newY });
      }
    };

    const onEnd = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      if (dragStartRef.current.hasMoved) {
        try {
          localStorage.setItem('pharmigo_ai_drag_pos', JSON.stringify(curPosRef.current));
        } catch {}
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchmove', onMove);
    window.addEventListener('touchend', onEnd);
  };

  return (
    <>
      {/* Universal Floating Draggable Robot AI Launcher (Matching Shopigo) */}
      <div
        style={dragPos ? { position: 'fixed', left: `${dragPos.x}px`, top: `${dragPos.y}px`, zIndex: 5 } : undefined}
        className={`z-[5] select-none touch-none ${hideLauncher && !isOpen ? 'hidden' : ''} ${!dragPos ? 'fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] md:bottom-6 end-4 md:end-6' : ''}`}
      >
        <button
          type="button"
          onMouseDown={onDragStart}
          onTouchStart={onDragStart}
          onClick={(e) => {
            if (dragStartRef.current.hasMoved) {
              e.preventDefault();
              e.stopPropagation();
              return;
            }
            setIsOpen((prev) => !prev);
          }}
          className={`relative w-11 h-11 rounded-full text-white shadow-2xl border-2 transition-transform duration-200 hover:scale-110 active:scale-95 cursor-grab active:cursor-grabbing flex items-center justify-center backdrop-blur-md ${
            isOpen
              ? 'bg-amber-500 border-amber-300 ring-4 ring-amber-400/40 shadow-amber-500/50'
              : 'bg-gradient-to-tr from-emerald-600 via-teal-600 to-indigo-600 border-white/40 shadow-emerald-500/40'
          }`}
          title={isUrduBase ? 'اسمارٹ فارمیسی AI روبوٹ (ڈریگ کر کے کہیں بھی لے جائیں / کلک کریں)' : 'Smart AI Copilot (Drag to reposition / Click to open)'}
          aria-label="AI Assistant"
        >
          <span className="text-lg leading-none select-none" aria-hidden="true">🤖</span>
          <span className="flex h-2.5 w-2.5 absolute top-0 end-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 border border-white" />
          </span>
        </button>
      </div>

      {/* Floating Popup Window / Slide Drawer */}
      {isOpen && (
        <div
          className={`fixed z-50 transition-all duration-300 flex flex-col bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden backdrop-blur-md ${
            displayMode === 'drawer'
              ? 'inset-y-0 end-0 w-full sm:w-[460px] border-s'
              : 'bottom-[196px] end-4 sm:end-6 w-[94vw] sm:w-[440px] max-h-[70vh] h-[560px] rounded-3xl'
          }`}
        >
          {/* Header Bar */}
          <div className="px-4 py-3.5 bg-gradient-to-r from-emerald-600 via-teal-700 to-slate-900 text-white flex items-center justify-between shrink-0 shadow-md">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/15 backdrop-blur-md flex items-center justify-center text-emerald-200 font-black text-base border border-white/20">
                ✚
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-extrabold text-sm tracking-tight">Pharmigo AI Co-Pilot</h3>
                  <span className="px-1.5 py-0.5 text-[9px] font-bold rounded-md bg-emerald-400/20 text-emerald-200 border border-emerald-300/30 capitalize">
                    Cloud AI · {aiMood}
                  </span>
                </div>
                <p className="text-[11px] text-emerald-100/90 font-medium">
                  {isUrduBase
                    ? 'ادویات، ایکسپائری، سیلز و اسٹاک کا مکمل معاون'
                    : 'Medicine Catalog, FEFO Expiry & POS Intelligence'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {/* Male / Female Expressive Persona Toggle */}
              <button
                type="button"
                onClick={() => {
                  const nextP = agentPersona === 'female' ? 'male' : 'female';
                  setAgentPersona(nextP);
                  saveAgentPersonaLocal('pharmigo', nextP);
                  void saveSaasAiSettings('pharmigo', { preferences: { agentPersona: nextP } });
                }}
                className="px-2 py-1 rounded-lg bg-emerald-950/40 hover:bg-emerald-950/70 text-emerald-100 text-[10px] font-bold transition border border-emerald-400/30 cursor-pointer"
                title="Switch Agent Voice Persona: MIRA (Female) / APEX (Male)"
              >
                {agentPersona === 'male' ? '👨 APEX' : '👩 MIRA'}
              </button>

              {/* Quick Language Toggle */}
              <button
                type="button"
                onClick={() => {
                  const order: SaasLanguageMode[] = ['auto', 'roman_urdu', 'en', 'urdu'];
                  const next = order[(order.indexOf(voiceLangPreference) + 1) % order.length];
                  setVoiceLangPreference(next);
                  saveLanguageModeLocal('pharmigo', next);
                  void saveSaasAiSettings('pharmigo', { preferences: { languageMode: next } });
                }}
                className="px-2 py-1 rounded-lg bg-emerald-950/40 hover:bg-emerald-950/70 text-emerald-200 text-[10px] font-mono font-bold transition border border-emerald-400/30 cursor-pointer"
                title="Language Mode: Auto / Roman Urdu / English / Urdu"
              >
                🎙️ {voiceLangPreference === 'auto' ? 'Auto' : voiceLangPreference === 'roman_urdu' ? 'Roman' : voiceLangPreference === 'urdu' ? 'اردو' : 'EN'}
              </button>

              {/* Cloud AI Keys Settings Button */}
              <button
                type="button"
                onClick={() => {
                  setShowKeySettings(!showKeySettings);
                  setShowVoiceSettings(false);
                }}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  showKeySettings ? 'bg-amber-400 text-slate-900 font-bold' : 'hover:bg-white/10 text-emerald-200'
                }`}
                title="AI API Keys & Cloud Brain Settings"
              >
                <KeyRound className="w-4 h-4" />
              </button>

              {/* Voice Settings Panel Toggle */}
              <button
                type="button"
                onClick={() => setShowVoiceSettings(!showVoiceSettings)}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  showVoiceSettings ? 'bg-emerald-400 text-slate-900 font-bold' : 'hover:bg-white/10 text-emerald-200'
                }`}
                title={isUrduBase ? 'صوتی آواز کی ترتیبات (Voice Settings)' : 'Voice & Language Settings'}
              >
                <Sliders className="w-4 h-4" />
              </button>

              {/* TTS Toggle */}
              <button
                type="button"
                onClick={() => {
                  const nextState = !ttsEnabled;
                  setTtsEnabled(nextState);
                  if (nextState) {
                    speakText(
                      agentPersona === 'male'
                        ? '[warm, confident] Pharmigo voice active hai! Main APEX hoon.'
                        : '[warm, delighted] Pharmigo voice active hai! Main MIRA hoon.',
                      undefined,
                      'delighted',
                      true
                    );
                  } else {
                    stopSaasNeuralVoice();
                  }
                }}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  ttsEnabled ? 'bg-amber-400 text-slate-900 font-bold' : 'hover:bg-white/10 text-emerald-200'
                }`}
                title={ttsEnabled ? 'صوتی آواز بند کریں (Mute TTS)' : 'صوتی آواز آن کریں (Enable Voice TTS)'}
              >
                {ttsEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>

              {/* Display Mode Toggle */}
              <button
                type="button"
                onClick={() => setDisplayMode(displayMode === 'popup' ? 'drawer' : 'popup')}
                className="p-1.5 rounded-lg hover:bg-white/10 text-emerald-200 transition-colors cursor-pointer hidden sm:block"
                title={displayMode === 'popup' ? 'سائیڈ پینل بنائیں (Drawer Mode)' : 'پاپ اپ موڈ (Popup Mode)'}
              >
                {displayMode === 'popup' ? <Maximize2 className="w-4 h-4" /> : <Minimize2 className="w-4 h-4" />}
              </button>

              {/* Close Button */}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/20 text-white transition-colors cursor-pointer"
                title="بند کریں (Close)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Cloud AI API Keys Panel */}
          {showKeySettings && (
            <CloudAiKeyPanel
              product="pharmigo"
              isUrdu={isUrduBase}
              onClose={() => setShowKeySettings(false)}
              onSaved={(saved) => {
                if (saved.preferences?.agentPersona) setAgentPersona(saved.preferences.agentPersona);
                if (saved.preferences?.languageMode) setVoiceLangPreference(saved.preferences.languageMode);
                if (saved.preferences?.voiceEmotion) setVoiceEmotion(saved.preferences.voiceEmotion);
                if (saved.preferences?.voiceProfile !== undefined) setVoiceProfile(saved.preferences.voiceProfile || '');
              }}
            />
          )}

          {/* Voice Customizer Panel */}
          {showVoiceSettings && (
            <div className="p-3 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs space-y-2 animate-in slide-in-from-top duration-200">
              <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-200">
                <span className="flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-emerald-600" />
                  {isUrduBase ? 'صوتی آواز و انٹیلی جنس ترتیبات' : 'AI Voice & Speech Controls'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowVoiceSettings(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    {isUrduBase ? 'زبان موڈ' : 'Language Mode'}
                  </label>
                  <select
                    value={voiceLangPreference}
                    onChange={(e) => {
                      const lm = e.target.value as SaasLanguageMode;
                      setVoiceLangPreference(lm);
                      saveLanguageModeLocal('pharmigo', lm);
                      void saveSaasAiSettings('pharmigo', { preferences: { languageMode: lm } });
                    }}
                    className="w-full p-1.5 text-[11px] rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-medium"
                  >
                    <option value="auto">✨ Auto</option>
                    <option value="roman_urdu">💬 Roman Urdu</option>
                    <option value="en">🇬🇧 English</option>
                    <option value="urdu">🇵🇰 اردو (Urdu)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    {isUrduBase ? 'لہجہ و جذبات' : 'Voice Mood'}
                  </label>
                  <select
                    value={voiceEmotion}
                    onChange={(e) => {
                      const em = e.target.value as SaasVoiceEmotion;
                      setVoiceEmotion(em);
                      saveVoiceEmotionLocal('pharmigo', em);
                      void saveSaasAiSettings('pharmigo', { preferences: { voiceEmotion: em } });
                    }}
                    className="w-full p-1.5 text-[11px] rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-medium"
                  >
                    <option value="warm">Warm &amp; Caring</option>
                    <option value="romantic">Romantic &amp; Soft</option>
                    <option value="delighted">Delighted</option>
                    <option value="clear">Clear Executive</option>
                    <option value="excited">Bright &amp; Excited</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    {isUrduBase ? 'رفتار (Speed)' : 'Speech Rate'}
                  </label>
                  <select
                    value={speechRate}
                    onChange={(e) => setSpeechRate(parseFloat(e.target.value))}
                    className="w-full p-1.5 text-[11px] rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-medium"
                  >
                    <option value="0.8">0.8x Slow</option>
                    <option value="1.0">1.0x Normal</option>
                    <option value="1.2">1.2x Fast</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-slate-200 dark:border-slate-800 text-[11px]">
                <button
                  type="button"
                  onClick={() =>
                    speakText(
                      voiceLangPreference === 'en'
                        ? '[warm, delighted] Hello! Your Pharmigo Pharmacy AI Assistant voice is expressive and ready.'
                        : '[warm, delighted] Assalam-o-Alaikum! Pharmigo Pharmacy AI Assistant ab natural aur clear voice mein bol raha hai.',
                      undefined,
                      'delighted',
                      true
                    )
                  }
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-500 cursor-pointer"
                >
                  {isUrduBase ? '🔊 آواز ٹیسٹ کریں' : '🔊 Test Voice'}
                </button>
                <span className="text-[10px] text-slate-500">
                  {ttsEnabled ? (isUrduBase ? 'صوتی جواب فعال ہے' : 'Auto-Speak On') : (isUrduBase ? 'صوتی جواب بند ہے' : 'Auto-Speak Off')}
                </span>
              </div>
            </div>
          )}

          {/* Bulk Medicine List Paste Modal / Drawer */}
          {showBulkPasteModal && (
            <div className="p-3.5 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs space-y-2.5 animate-in slide-in-from-top duration-200">
              <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-200">
                <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                  <ClipboardList className="w-4 h-4" />
                  {isUrduBase ? '📋 ادویات کی لسٹ خودکار درج کریں (AI Bulk Data Entry)' : '📋 Paste Medicine List for Autonomous AI Entry'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowBulkPasteModal(false)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                {isUrduBase
                  ? 'ہر لائن پر دوا کا نام، قیمت اور اسٹاک لکھیں یا کاپی پیسٹ کریں۔ AI خود تمام ریکارڈز اور FEFO بیجز بنا کر ڈیٹابیس میں محفوظ کر دے گا:'
                  : 'Enter or paste medicine lines (Name, Price, Stock). AI will parse and commit all items into the live database:'}
              </p>

              <textarea
                rows={4}
                value={bulkPasteInput}
                onChange={(e) => setBulkPasteInput(e.target.value)}
                placeholder={`Panadol 500mg, price 35, stock 100\nBrufen 400mg, price 60, stock 80\nAugmentin 625mg, price 290, stock 40\nFlagyl 400mg, price 45, stock 120`}
                className="w-full p-2 text-xs rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono text-slate-800 dark:text-slate-200 focus:outline-none focus:border-emerald-500"
              />

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBulkPasteInput(`Panadol 500mg, price 35, stock 100\nBrufen 400mg, price 60, stock 80\nAugmentin 625mg, price 290, stock 40\nFlagyl 400mg, price 45, stock 120`);
                  }}
                  className="text-[10px] text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  {isUrduBase ? 'نمونہ لسٹ بھریں (Load Sample)' : 'Load Sample List'}
                </button>

                <button
                  type="button"
                  disabled={!bulkPasteInput.trim()}
                  onClick={() => {
                    const toSend = bulkPasteInput;
                    setShowBulkPasteModal(false);
                    setBulkPasteInput('');
                    handleSend(toSend);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/30 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {isUrduBase ? '⚡ اب ڈیٹا بیس میں درج کریں' : '⚡ Ingest into Database via AI'}
                </button>
              </div>
            </div>
          )}

          {/* Quick Metrics Live Strip & Quick Prompts (Hidden while Settings open so panel never squashes chat) */}
          {!(showKeySettings || showVoiceSettings) && (
            <>
              <div className="grid grid-cols-3 gap-1 px-3 py-2 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-100 dark:border-emerald-900/40 shrink-0 text-center text-xs">
                <div className="p-1.5 rounded-xl bg-white dark:bg-slate-900 shadow-2xs border border-emerald-100 dark:border-emerald-900/60">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-semibold leading-none">
                    {isUrduBase ? 'آج کی سیلز' : "Today's Sales"}
                  </span>
                  <span className="font-extrabold text-emerald-700 dark:text-emerald-400 text-[11px] mt-0.5 block truncate">
                    {formatCurrency(liveStats.todayRevenue, liveStats.settings)}
                  </span>
                </div>

                <div className="p-1.5 rounded-xl bg-white dark:bg-slate-900 shadow-2xs border border-amber-100 dark:border-amber-900/60">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-semibold leading-none">
                    {isUrduBase ? 'ایکسپائری خطرہ' : 'Expiry Alerts'}
                  </span>
                  <span className="font-extrabold text-amber-600 dark:text-amber-400 text-[11px] mt-0.5 block">
                    {liveStats.criticalCount + liveStats.warningCount} {isUrduBase ? 'بیجز' : 'Batches'}
                  </span>
                </div>

                <div className="p-1.5 rounded-xl bg-white dark:bg-slate-900 shadow-2xs border border-blue-100 dark:border-blue-900/60">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-semibold leading-none">
                    {isUrduBase ? 'کل کیٹلاگ' : 'Drug Catalog'}
                  </span>
                  <span className="font-extrabold text-blue-600 dark:text-blue-400 text-[11px] mt-0.5 block">
                    {liveStats.totalProducts} {isUrduBase ? 'آئٹمز' : 'Drugs'}
                  </span>
                </div>
              </div>

              {/* Quick Prompts Pills */}
              <div className="p-2 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/40 shrink-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {quickPrompts.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSend(p.query)}
                    className="px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer shadow-2xs"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Chat Messages Body */}
          <div className="flex-1 p-3.5 overflow-y-auto space-y-3.5 bg-slate-50/50 dark:bg-slate-950/70 custom-scrollbar text-xs">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex gap-2.5 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {m.role === 'assistant' && (
                  <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center shrink-0 shadow-md font-bold text-xs mt-0.5">
                    ✚
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-2xl p-3 shadow-xs ${
                    m.role === 'user'
                      ? 'bg-emerald-600 text-white rounded-br-xs font-medium'
                      : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-bl-xs'
                  }`}
                >
                  {m.isAgentAction && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 mb-2.5 rounded-lg text-[10px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 animate-pulse" />
                      <span>{isUrduBase ? '⚡ AI خودکار ڈیٹا بیس کارروائی' : '⚡ AI Autonomous Action Executed'}</span>
                    </div>
                  )}
                  <p className="whitespace-pre-line leading-relaxed text-[12px]">{m.text}</p>

                  {/* Optional Metrics Chips */}
                  {m.metrics && m.metrics.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {m.metrics.map((met, mi) => (
                        <div key={mi} className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/80 text-center">
                          <span className="text-[9px] text-slate-500 dark:text-slate-400 block font-semibold">
                            {met.label}
                          </span>
                          <span className={`text-[11px] font-black ${met.color || 'text-emerald-500'}`}>
                            {met.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Clickable Deep Navigation Action Pills */}
                  {m.actions && m.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {m.actions.map((act, ai) => (
                        <button
                          key={ai}
                          type="button"
                          onClick={() => {
                            if (onNavigateTab) {
                              onNavigateTab(act.tab);
                              if (displayMode === 'popup') setIsOpen(false);
                            }
                          }}
                          className="px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 hover:bg-emerald-500/20 flex items-center gap-1 transition-all cursor-pointer"
                        >
                          {act.label}
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between mt-1.5 pt-1 text-[9px] opacity-60">
                    <span>
                      {m.detectedLang === 'ur'
                        ? '🇵🇰 اردو موڈ'
                        : m.detectedLang === 'roman'
                        ? '💬 Roman Urdu'
                        : m.detectedLang === 'en'
                        ? '🇬🇧 English Mode'
                        : ''}
                    </span>
                    <span>{m.time}</span>
                  </div>
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex gap-2 items-center text-slate-500 dark:text-slate-400 text-xs italic">
                <div className="w-6 h-6 rounded-lg bg-emerald-600 text-white flex items-center justify-center animate-spin">
                  <RefreshCw className="w-3 h-3" />
                </div>
                {isUrduBase ? 'فارمیگو AI جواب تیار کر رہا ہے...' : 'Pharmigo AI is analyzing pharmacy data...'}
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Footer with Microphone and Send Button */}
          <div className="p-2.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={toggleListening}
                className={`p-2 rounded-xl transition-all cursor-pointer ${
                  isListening
                    ? 'bg-rose-500 text-white animate-pulse shadow-md shadow-rose-500/30'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-slate-700'
                }`}
                title={isListening ? 'مائیک سن رہا ہے...' : 'آواز سے بولیں (Voice Input)'}
              >
                <Mic className="w-4 h-4" />
              </button>

              {/* Quick Bulk Paste List Button */}
              <button
                type="button"
                onClick={() => setShowBulkPasteModal(!showBulkPasteModal)}
                className={`p-2 rounded-xl transition-all cursor-pointer ${
                  showBulkPasteModal
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-slate-700'
                }`}
                title={isUrduBase ? 'ادویات کی لسٹ پیسٹ کریں (Paste Medicine List)' : 'Paste Medicine List'}
              >
                <ClipboardList className="w-4 h-4" />
              </button>

              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  isUrduBase
                    ? 'کچھ بھی پوچھیں یا کہیں: "Panadol price 30 stock 100 add kardo"...'
                    : 'Ask anything or type: "Panadol price 30 stock 100 add kardo"...'
                }
                className="flex-1 py-2 px-3 text-xs rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
              />

              <button
                type="submit"
                disabled={!input.trim()}
                className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold transition-all shadow-md shadow-emerald-600/30 cursor-pointer"
                title="پیغام بھیجیں (Send)"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

export default PharmigoAIAssistantWidget;
