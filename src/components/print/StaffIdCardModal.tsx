import React, { useState, useMemo } from 'react';
import { Employee, AgencyBranch } from '../../types/pharmacy.ts';
import { useQrCode } from '../../utils/qrCode.ts';
import { 
  Printer, X, User, Building2, Palette, Sparkles, Check, 
  Award, QrCode as QrIcon, Shield, CreditCard, Layers, Phone
} from 'lucide-react';

interface StaffIdCardModalProps {
  employee: Employee | null;
  agency?: AgencyBranch;
  allEmployees?: Employee[];
  isOpen: boolean;
  onClose: () => void;
}

type CardColor = 'indigo' | 'emerald' | 'blue' | 'amber' | 'rose' | 'slate';
type CardFormat = '9_16_vertical' | 'cr80_landscape';

const COLOR_MAP: Record<CardColor, {
  headerBg: string;
  accentBorder: string;
  badgeBg: string;
  badgeText: string;
  accentText: string;
  gradient: string;
  glow: string;
}> = {
  indigo: {
    headerBg: 'bg-indigo-600',
    accentBorder: 'border-indigo-500',
    badgeBg: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
    badgeText: 'text-indigo-600 dark:text-indigo-400',
    accentText: 'text-indigo-600',
    gradient: 'from-indigo-600 via-indigo-700 to-indigo-950',
    glow: 'shadow-indigo-500/30'
  },
  emerald: {
    headerBg: 'bg-emerald-600',
    accentBorder: 'border-emerald-500',
    badgeBg: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    badgeText: 'text-emerald-600 dark:text-emerald-400',
    accentText: 'text-emerald-600',
    gradient: 'from-emerald-600 via-teal-700 to-slate-950',
    glow: 'shadow-emerald-500/30'
  },
  blue: {
    headerBg: 'bg-blue-600',
    accentBorder: 'border-blue-500',
    badgeBg: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
    badgeText: 'text-blue-600 dark:text-blue-400',
    accentText: 'text-blue-600',
    gradient: 'from-blue-600 via-sky-700 to-slate-950',
    glow: 'shadow-blue-500/30'
  },
  amber: {
    headerBg: 'bg-amber-600',
    accentBorder: 'border-amber-500',
    badgeBg: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
    badgeText: 'text-amber-600 dark:text-amber-400',
    accentText: 'text-amber-600',
    gradient: 'from-amber-600 via-orange-700 to-slate-950',
    glow: 'shadow-amber-500/30'
  },
  rose: {
    headerBg: 'bg-rose-600',
    accentBorder: 'border-rose-500',
    badgeBg: 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
    badgeText: 'text-rose-600 dark:text-rose-400',
    accentText: 'text-rose-600',
    gradient: 'from-rose-600 via-pink-700 to-slate-950',
    glow: 'shadow-rose-500/30'
  },
  slate: {
    headerBg: 'bg-slate-800',
    accentBorder: 'border-slate-700',
    badgeBg: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
    badgeText: 'text-slate-700 dark:text-slate-300',
    accentText: 'text-slate-800 dark:text-slate-200',
    gradient: 'from-slate-800 via-slate-900 to-black',
    glow: 'shadow-slate-500/30'
  }
};

export const StaffIdCardModal: React.FC<StaffIdCardModalProps> = ({
  employee: initialEmployee,
  agency,
  allEmployees = [],
  isOpen,
  onClose
}) => {
  const [selectedEmpId, setSelectedEmpId] = useState<string>(initialEmployee?.id || allEmployees[0]?.id || '');
  const activeEmp = useMemo(() => {
    return allEmployees.find(e => e.id === selectedEmpId) || initialEmployee || allEmployees[0];
  }, [allEmployees, selectedEmpId, initialEmployee]);

  // Card format toggle: 9:16 Vertical Lanyard Badge vs CR-80 Landscape
  const [cardFormat, setCardFormat] = useState<CardFormat>('9_16_vertical');

  // Card customization fields
  const [companyName, setCompanyName] = useState(agency?.name || 'Pharmigo Pharmacy & Distribution');
  const [branchCity, setBranchCity] = useState(agency?.city || 'Main Branch');
  const [empName, setEmpName] = useState(activeEmp?.name || 'Staff Member');
  const [empRole, setEmpRole] = useState(activeEmp?.role || 'Staff');
  const [empIdNo, setEmpIdNo] = useState(activeEmp?.id ? `EMP-${activeEmp.id.toUpperCase()}` : 'EMP-001');
  const [empCnic, setEmpCnic] = useState(activeEmp?.cnic || '54400-0000000-1');
  const [empPhone, setEmpPhone] = useState(activeEmp?.phone || '0300-1234567');
  const [bloodGroup, setBloodGroup] = useState('B+');
  const [issueDate, setIssueDate] = useState('01-01-2026');
  const [validUntil, setValidUntil] = useState('31-12-2027');
  const [emergencyContact, setEmergencyContact] = useState(agency?.phone || '0333-7766554');
  const [cardTheme, setCardTheme] = useState<CardColor>('indigo');
  const [activeSide, setActiveSide] = useState<'both' | 'front' | 'back'>('both');

  // Sync state when activeEmp changes
  React.useEffect(() => {
    if (activeEmp) {
      setEmpName(activeEmp.name);
      setEmpRole(activeEmp.role);
      setEmpIdNo(activeEmp.id ? `EMP-${activeEmp.id.toUpperCase()}` : 'EMP-001');
      if (activeEmp.cnic) setEmpCnic(activeEmp.cnic);
      if (activeEmp.phone) setEmpPhone(activeEmp.phone);
    }
  }, [activeEmp]);

  // Scannable Attendance QR Code: encodes format 'pharmigo:attendance:EMP_ID:EMP_NAME:AGENCY_ID'
  const qrData = useMemo(() => {
    return `pharmigo:attendance:${activeEmp?.id || empIdNo}:${empName}:${agency?.id || 'main'}`;
  }, [activeEmp?.id, empIdNo, empName, agency?.id]);

  const qrCodeUrl = useQrCode(qrData, 120);

  const colors = COLOR_MAP[cardTheme];

  const handlePrint = () => {
    window.print();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto animate-fadeIn">
      {/* Modal Card */}
      <div className="relative w-full max-w-6xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        
        {/* Modal Top Header (Hidden in Print) */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900/50 print:hidden">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white flex items-center justify-center shadow-lg shadow-indigo-600/30">
              <Award className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <span>Ultra-Premium Staff ID & Attendance Pass / شناختی و حاضری کارڈ</span>
                <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-600 dark:text-purple-400 text-[10px] font-mono font-bold uppercase">
                  9:16 Smart Badge & CR-80
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Lanyard ready, NFC chip graphic, machine-scannable attendance QR code & barcode pass.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="py-2.5 px-5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-black flex items-center gap-2 shadow-lg shadow-indigo-600/25 transition-all cursor-pointer hover:scale-105"
            >
              <Printer className="w-4 h-4" />
              <span>Print Card / کارڈ پرنٹ کریں</span>
            </button>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body: Two Columns (Controls on Left, Live Card Preview on Right) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 custom-scrollbar">
          
          {/* LEFT: Customization Form (Hidden in Print) */}
          <div className="lg:col-span-5 space-y-4 print:hidden">
            <div className="bg-slate-50 dark:bg-slate-900/80 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3.5 text-xs">
              
              {/* Format Switcher */}
              <div>
                <label className="block font-black text-slate-900 dark:text-white uppercase tracking-wider mb-1.5 flex items-center gap-1.5 text-[11px]">
                  <Layers className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Card Design Format / کارڈ کی بناوٹ</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCardFormat('9_16_vertical')}
                    className={`py-2.5 px-3 rounded-2xl text-xs font-black flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                      cardFormat === '9_16_vertical'
                        ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-md shadow-indigo-600/30 ring-2 ring-indigo-400 -translate-y-0.5'
                        : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-400'
                    }`}
                  >
                    <span className="text-sm">🪪</span>
                    <span>9:16 Vertical Lanyard</span>
                    <span className="text-[9.5px] opacity-80 font-normal">عمودی اسمارٹ بیج (9:16)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCardFormat('cr80_landscape')}
                    className={`py-2.5 px-3 rounded-2xl text-xs font-black flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                      cardFormat === 'cr80_landscape'
                        ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-md shadow-indigo-600/30 ring-2 ring-indigo-400 -translate-y-0.5'
                        : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-400'
                    }`}
                  >
                    <span className="text-sm">💳</span>
                    <span>CR-80 Landscape</span>
                    <span className="text-[9.5px] opacity-80 font-normal">کلاسک لینڈ اسکیپ کارڈ</span>
                  </button>
                </div>
              </div>

              {/* Employee Picker */}
              {allEmployees.length > 0 && (
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Select Staff Member / ملازم منتخب کریں
                  </label>
                  <select
                    value={selectedEmpId}
                    onChange={e => setSelectedEmpId(e.target.value)}
                    className="w-full py-2 px-3 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  >
                    {allEmployees.map(emp => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} — {emp.role} ({emp.agencyName || 'Branch'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Color Theme Selector */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Card Accent Color / کارڈ کا رنگ
                </label>
                <div className="grid grid-cols-6 gap-1.5">
                  {(Object.keys(COLOR_MAP) as CardColor[]).map(colorKey => (
                    <button
                      key={colorKey}
                      type="button"
                      onClick={() => setCardTheme(colorKey)}
                      className={`h-7 rounded-lg border-2 flex items-center justify-center transition-all cursor-pointer ${
                        cardTheme === colorKey ? 'border-slate-900 dark:border-white scale-105 shadow-md' : 'border-transparent opacity-80 hover:opacity-100'
                      } ${COLOR_MAP[colorKey].headerBg}`}
                      title={colorKey}
                    >
                      {cardTheme === colorKey && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                    </button>
                  ))}
                </div>
              </div>

              {/* Editable Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                    Employee Name / نام
                  </label>
                  <input
                    type="text"
                    value={empName}
                    onChange={e => setEmpName(e.target.value)}
                    className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-bold text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                    Designation / Role
                  </label>
                  <input
                    type="text"
                    value={empRole}
                    onChange={e => setEmpRole(e.target.value)}
                    className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-bold text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                    Staff ID Number
                  </label>
                  <input
                    type="text"
                    value={empIdNo}
                    onChange={e => setEmpIdNo(e.target.value)}
                    className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono font-bold text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                    Blood Group / بلڈ گروپ
                  </label>
                  <input
                    type="text"
                    value={bloodGroup}
                    onChange={e => setBloodGroup(e.target.value)}
                    className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-bold text-rose-600"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                    CNIC / شناختی کارڈ
                  </label>
                  <input
                    type="text"
                    value={empCnic}
                    onChange={e => setEmpCnic(e.target.value)}
                    className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                    Phone / موبائل نمبر
                  </label>
                  <input
                    type="text"
                    value={empPhone}
                    onChange={e => setEmpPhone(e.target.value)}
                    className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                    Issue Date
                  </label>
                  <input
                    type="text"
                    value={issueDate}
                    onChange={e => setIssueDate(e.target.value)}
                    className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                    Expiry / Validity
                  </label>
                  <input
                    type="text"
                    value={validUntil}
                    onChange={e => setValidUntil(e.target.value)}
                    className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                  Pharmacy / Company Header Title
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={e => setCompanyName(e.target.value)}
                  className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                  Emergency Contact / برانچ ہیلپ لائن
                </label>
                <input
                  type="text"
                  value={emergencyContact}
                  onChange={e => setEmergencyContact(e.target.value)}
                  className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>

              {/* View Selector */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Card Display Mode
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['both', 'front', 'back'] as const).map(mode => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setActiveSide(mode)}
                      className={`py-1.5 px-2 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer ${
                        activeSide === mode
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                          : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {mode === 'both' ? 'Both Sides' : `${mode} Only`}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: Live Visual Card Preview (Printable Target Area) */}
          <div className="lg:col-span-7 flex flex-col items-center justify-center p-4 sm:p-6 bg-slate-100 dark:bg-slate-900/40 rounded-3xl border border-slate-200 dark:border-slate-800/80 min-h-[560px]">
            
            {/* Printable Container with CSS Isolation */}
            <div id="staff-id-card-printable" className="flex flex-col sm:flex-row items-center justify-center gap-8 p-2">
              
              {/* ========================================================================= */}
              {/* FORMAT 1: 9:16 VERTICAL LANYARD BADGE                                    */}
              {/* ========================================================================= */}
              {cardFormat === '9_16_vertical' && (
                <>
                  {/* === VERTICAL FRONT FACE === */}
                  {(activeSide === 'both' || activeSide === 'front') && (
                    <div 
                      className="preserve-dark w-[280px] h-[498px] bg-slate-950 text-white rounded-3xl shadow-2xl overflow-hidden border border-slate-700/80 flex flex-col justify-between relative select-none print:shadow-none print:border print:m-2"
                      style={{ width: '54mm', height: '96mm', minWidth: '54mm', minHeight: '96mm' }}
                    >
                      {/* Lanyard Hole Punch Cutout Graphic */}
                      <div className="pt-2 pb-1 text-center bg-slate-900/80 border-b border-white/10">
                        <div className="w-10 h-1.5 rounded-full bg-slate-950 border border-white/30 mx-auto shadow-inner" />
                      </div>

                      {/* Header Metallic Banner */}
                      <div className={`px-3 py-2 bg-gradient-to-r ${colors.gradient} text-white flex items-center justify-between border-b border-white/20 shadow-md`}>
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-lg bg-white/20 backdrop-blur-md flex items-center justify-center shadow-xs">
                            <Building2 className="w-3.5 h-3.5 text-white" />
                          </div>
                          <div>
                            <div className="text-[10px] font-black uppercase tracking-wider leading-tight truncate max-w-[170px]">
                              {companyName}
                            </div>
                            <div className="text-[7.5px] text-white/80 font-medium">
                              {branchCity} • SMART STAFF PASS
                            </div>
                          </div>
                        </div>

                        <span className="px-1.5 py-0.5 rounded bg-white/25 text-[7px] font-mono font-black tracking-widest text-white uppercase shadow-xs">
                          VERIFIED
                        </span>
                      </div>

                      {/* Main Portrait Section */}
                      <div className="p-3 flex-1 flex flex-col items-center justify-between text-center">
                        
                        {/* Framed Photo with Glowing Ring */}
                        <div className="relative mt-1">
                          <div className="w-[84px] h-[98px] rounded-2xl border-2 border-white/90 bg-slate-900 flex flex-col items-center justify-center overflow-hidden shadow-xl relative">
                            {activeEmp?.photo ? (
                              <img src={activeEmp.photo} alt={empName} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center preserve-dark bg-gradient-to-b from-slate-800 to-slate-900 text-slate-400">
                                <User className="w-10 h-10 opacity-70 text-indigo-400" />
                                <span className="text-[7px] font-bold mt-1 tracking-widest">OFFICIAL PHOTO</span>
                              </div>
                            )}
                            <span className="absolute bottom-0 inset-x-0 bg-rose-600/90 text-[8px] font-mono font-black text-center text-white py-0.5">
                              {bloodGroup}
                            </span>
                          </div>

                          {/* Pulsing Active Beacon */}
                          <span className="w-3 h-3 rounded-full bg-emerald-400 border-2 border-slate-950 absolute -top-1 -right-1 shadow-md shadow-emerald-500/50" />
                        </div>

                        {/* Name & Designation */}
                        <div className="space-y-0.5 mt-1">
                          <h4 className="text-xs font-black text-white tracking-wide uppercase leading-tight truncate max-w-[240px]">
                            {empName}
                          </h4>
                          <div className="inline-block px-2.5 py-0.5 rounded-full bg-gradient-to-r from-indigo-500/30 to-purple-500/30 border border-indigo-400/40 text-indigo-300 text-[8px] font-black uppercase tracking-wider">
                            {empRole}
                          </div>
                          <div className="text-[9px] font-mono font-bold text-amber-400">
                            {empIdNo}
                          </div>
                        </div>

                        {/* EMV Smart Chip Simulation Graphic */}
                        <div className="flex items-center gap-1.5 my-1">
                          <div className="w-7 h-5 rounded bg-gradient-to-br from-amber-300 via-amber-400 to-amber-500 border border-amber-600 grid grid-cols-2 gap-[1px] p-[2px] shadow-xs">
                            <div className="border-r border-b border-amber-700/50 rounded-tl-[1px]" />
                            <div className="border-b border-amber-700/50 rounded-tr-[1px]" />
                            <div className="border-r border-amber-700/50 rounded-bl-[1px]" />
                            <div className="rounded-br-[1px]" />
                          </div>
                          <span className="text-[6.5px] font-mono text-slate-400 font-bold uppercase tracking-widest">
                            NFC CONTACTLESS • BIOMETRIC
                          </span>
                        </div>

                        {/* Scannable Attendance QR Code */}
                        <div className="flex flex-col items-center justify-center p-1.5 bg-white rounded-xl shadow-lg border border-white/20">
                          <div className="w-[66px] h-[66px] flex items-center justify-center">
                            {qrCodeUrl ? (
                              <img src={qrCodeUrl} alt="Attendance QR" className="w-full h-full object-contain" />
                            ) : (
                              <QrIcon className="w-10 h-10 text-slate-900" />
                            )}
                          </div>
                          <span className="text-[6px] font-mono font-black text-slate-900 uppercase mt-0.5 tracking-tighter">
                            SCAN FOR ATTENDANCE
                          </span>
                        </div>

                        {/* Quick Specs Grid */}
                        <div className="w-full grid grid-cols-2 gap-1 text-[7.5px] text-slate-300 font-mono text-start px-2 mt-1">
                          <div className="truncate">
                            <span className="text-slate-500 font-bold">CNIC: </span>
                            <span>{empCnic}</span>
                          </div>
                          <div className="truncate text-end">
                            <span className="text-slate-500 font-bold">VALID: </span>
                            <span className="text-emerald-400 font-bold">{validUntil}</span>
                          </div>
                        </div>
                      </div>

                      {/* Bottom Bar: Barcode Representation */}
                      <div className="px-3 py-1 bg-slate-900 border-t border-white/10 flex items-center justify-between text-[7px] text-slate-400 font-mono">
                        <div className="flex items-center gap-1.5">
                          <div className="flex items-center h-3 space-x-[1.5px] bg-white px-1 py-0.5 border border-slate-400 rounded">
                            <div className="w-[1.5px] h-full bg-black" />
                            <div className="w-[3px] h-full bg-black" />
                            <div className="w-[1px] h-full bg-black" />
                            <div className="w-[2.5px] h-full bg-black" />
                            <div className="w-[1px] h-full bg-black" />
                            <div className="w-[3px] h-full bg-black" />
                            <div className="w-[1.5px] h-full bg-black" />
                          </div>
                          <span className="font-bold text-white">{empIdNo}</span>
                        </div>
                        <span className="text-[6.5px] uppercase font-bold text-indigo-400 tracking-widest">
                          CLOUD PASS 9:16
                        </span>
                      </div>
                    </div>
                  )}

                  {/* === VERTICAL BACK FACE === */}
                  {(activeSide === 'both' || activeSide === 'back') && (
                    <div 
                      className="preserve-dark w-[280px] h-[498px] bg-slate-950 text-white rounded-3xl shadow-2xl overflow-hidden border border-slate-700/80 flex flex-col justify-between relative select-none print:shadow-none print:border print:m-2"
                      style={{ width: '54mm', height: '96mm', minWidth: '54mm', minHeight: '96mm' }}
                    >
                      {/* Lanyard Cutout */}
                      <div className="pt-2 pb-1 text-center bg-slate-900/80 border-b border-white/10">
                        <div className="w-10 h-1.5 rounded-full bg-slate-950 border border-white/30 mx-auto shadow-inner" />
                      </div>

                      {/* Magnetic Stripe */}
                      <div className="h-8 bg-slate-900 w-full border-y border-white/10 flex items-center justify-center">
                        <div className="w-full h-4 bg-gradient-to-r from-slate-800 via-slate-700 to-slate-800" />
                      </div>

                      {/* Terms & Conditions Body */}
                      <div className="p-3 flex-1 flex flex-col justify-between text-start text-[8px] space-y-2">
                        <div className="space-y-1.5 text-slate-300 leading-tight">
                          <div className="font-black text-amber-400 uppercase tracking-wider text-[8.5px] flex items-center gap-1">
                            <Shield className="w-3 h-3 text-amber-400" />
                            <span>RULES & INSTRUCTIONS / ہدایات</span>
                          </div>
                          <ul className="list-disc pl-3.5 space-y-1 text-[7.5px] text-slate-300">
                            <li>This card is non-transferable property of {companyName}.</li>
                            <li>حاضری لگانے کے لیے روزانہ برانچ POS یا کلاؤڈ اسکینر پر اس کارڈ کو اسکین کریں۔</li>
                            <li>Cardholder must wear this card during operational duty hours.</li>
                            <li>If found, please hand over to nearest branch or post to:</li>
                          </ul>
                          <div className="p-1.5 rounded bg-slate-900 border border-slate-800 text-[7px] text-slate-400">
                            {agency?.address || 'Main Distribution Complex, Pakistan'}
                          </div>
                        </div>

                        {/* Helpline & Emergency Contact */}
                        <div className="p-2 rounded-xl bg-slate-900/90 border border-slate-800 space-y-0.5 text-[7.5px]">
                          <div className="text-slate-400 uppercase font-bold flex items-center gap-1">
                            <Phone className="w-2.5 h-2.5 text-emerald-400" />
                            <span>Emergency Helpline:</span>
                          </div>
                          <div className="font-mono font-bold text-white text-[8.5px]">
                            {emergencyContact}
                          </div>
                        </div>

                        {/* Signatures & Seal */}
                        <div className="pt-2 flex items-end justify-between border-t border-slate-800 text-[7px]">
                          <div>
                            <div className="w-20 border-b border-slate-500 mb-1" />
                            <span className="text-slate-400 font-bold uppercase">Cardholder Sign</span>
                          </div>
                          <div className="text-end">
                            <div className="w-20 border-b border-slate-500 mb-1" />
                            <span className="text-slate-400 font-bold uppercase">Authorized Stamp</span>
                          </div>
                        </div>
                      </div>

                      {/* Footer */}
                      <div className={`py-1 px-3 bg-gradient-to-r ${colors.gradient} text-white text-[7px] text-center font-mono font-bold tracking-wider uppercase`}>
                        PHARMIGO CLOUD ERP • MULTI-AGENCY ECOSYSTEM
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* ========================================================================= */}
              {/* FORMAT 2: CLASSIC CR-80 LANDSCAPE (85.6mm x 54mm)                        */}
              {/* ========================================================================= */}
              {cardFormat === 'cr80_landscape' && (
                <>
                  {/* === LANDSCAPE FRONT FACE === */}
                  {(activeSide === 'both' || activeSide === 'front') && (
                    <div 
                      className="preserve-dark w-[336px] h-[212px] bg-slate-950 text-white rounded-2xl shadow-xl overflow-hidden border border-slate-700 flex flex-col justify-between relative select-none print:shadow-none print:border print:m-2"
                      style={{ width: '85.6mm', height: '54mm', minWidth: '85.6mm', minHeight: '54mm' }}
                    >
                      {/* Top Color Banner */}
                      <div className={`px-3 py-1.5 bg-gradient-to-r ${colors.gradient} text-white flex items-center justify-between border-b border-white/20`}>
                        <div className="flex items-center gap-1.5">
                          <div className="w-5 h-5 rounded-md bg-white/20 flex items-center justify-center">
                            <Building2 className="w-3.5 h-3.5 text-white" />
                          </div>
                          <div>
                            <div className="text-[10px] font-black uppercase tracking-wider leading-tight truncate max-w-[190px]">
                              {companyName}
                            </div>
                            <div className="text-[7.5px] text-white/80 leading-none">
                              {branchCity} • OFFICIAL STAFF PASS
                            </div>
                          </div>
                        </div>
                        <span className="px-1.5 py-0.5 rounded bg-white/20 text-[7.5px] font-mono font-black uppercase tracking-widest text-white">
                          VERIFIED
                        </span>
                      </div>

                      {/* Front Main Body */}
                      <div className="p-2.5 flex-1 flex gap-2.5 items-center">
                        {/* Left: Photo & Blood Group */}
                        <div className="flex flex-col items-center flex-shrink-0">
                          <div className="w-[62px] h-[72px] rounded-xl border-2 border-slate-700 bg-slate-900 flex flex-col items-center justify-center overflow-hidden shadow-xs relative">
                            {activeEmp?.photo ? (
                              <img src={activeEmp.photo} alt={empName} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 text-slate-400">
                                <User className="w-8 h-8 opacity-60 text-indigo-400" />
                                <span className="text-[7px] font-bold mt-0.5">PHOTO</span>
                              </div>
                            )}
                            <span className="absolute bottom-0 inset-x-0 bg-rose-600 text-[7px] font-mono font-bold text-center text-white py-0.5">
                              {bloodGroup}
                            </span>
                          </div>
                          <div className="text-[8px] font-mono font-black text-amber-400 mt-1">
                            {empIdNo}
                          </div>
                        </div>

                        {/* Center: Details */}
                        <div className="flex-1 min-w-0 space-y-0.5 text-[9px]">
                          <div>
                            <div className="text-xs font-black text-white truncate leading-tight">
                              {empName}
                            </div>
                            <div className="inline-block px-1.5 py-0.2 rounded-md bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-[8px] font-bold uppercase tracking-wider mt-0.5">
                              {empRole}
                            </div>
                          </div>

                          <div className="pt-1 text-[8.5px] space-y-0.5 text-slate-300 font-medium">
                            <div className="flex items-center gap-1 truncate">
                              <span className="text-slate-400 font-bold">CNIC:</span>
                              <span className="font-mono">{empCnic}</span>
                            </div>
                            <div className="flex items-center gap-1 truncate">
                              <span className="text-slate-400 font-bold">PHONE:</span>
                              <span className="font-mono">{empPhone}</span>
                            </div>
                            <div className="flex items-center gap-1 truncate">
                              <span className="text-slate-400 font-bold">VALID:</span>
                              <span className="font-mono text-emerald-400 font-bold">{validUntil}</span>
                            </div>
                          </div>
                        </div>

                        {/* Right: Machine-Scannable Attendance QR */}
                        <div className="flex flex-col items-center justify-center flex-shrink-0">
                          <div className="w-[58px] h-[58px] p-0.5 bg-white border border-slate-300 rounded-lg shadow-xs flex items-center justify-center">
                            {qrCodeUrl ? (
                              <img src={qrCodeUrl} alt="Attendance QR" className="w-full h-full object-contain" />
                            ) : (
                              <QrIcon className="w-8 h-8 text-slate-900" />
                            )}
                          </div>
                          <span className="text-[6.5px] font-mono font-bold text-slate-400 uppercase mt-0.5 tracking-tighter text-center">
                            SCAN ATTENDANCE
                          </span>
                        </div>
                      </div>

                      {/* Front Bottom Bar: Barcode representation */}
                      <div className="px-3 py-1 bg-slate-900 border-t border-slate-800 flex items-center justify-between text-[7px] text-slate-400 font-mono">
                        <div className="flex items-center gap-1">
                          <div className="flex items-center h-3 space-x-[1.5px] bg-white px-1 py-0.5 border border-slate-300 rounded">
                            <div className="w-[1.5px] h-full bg-black" />
                            <div className="w-[3px] h-full bg-black" />
                            <div className="w-[1px] h-full bg-black" />
                            <div className="w-[2px] h-full bg-black" />
                            <div className="w-[1px] h-full bg-black" />
                            <div className="w-[2.5px] h-full bg-black" />
                            <div className="w-[1px] h-full bg-black" />
                          </div>
                          <span className="font-bold text-white">{empIdNo}</span>
                        </div>
                        <span className="tracking-widest uppercase font-bold text-[6.5px] text-indigo-400">
                          PHARMIGO SECURE ID
                        </span>
                      </div>
                    </div>
                  )}

                  {/* === LANDSCAPE BACK FACE === */}
                  {(activeSide === 'both' || activeSide === 'back') && (
                    <div 
                      className="preserve-dark w-[336px] h-[212px] bg-slate-950 text-white rounded-2xl shadow-xl overflow-hidden border border-slate-700 flex flex-col justify-between relative select-none print:shadow-none print:border print:m-2"
                      style={{ width: '85.6mm', height: '54mm', minWidth: '85.6mm', minHeight: '54mm' }}
                    >
                      {/* Top Strip */}
                      <div className="h-2 bg-slate-900" />

                      {/* Magnetic Stripe */}
                      <div className="h-7 bg-slate-900 w-full border-y border-white/10" />

                      {/* Terms & Instructions */}
                      <div className="px-3 py-1.5 text-[7.5px] text-slate-300 leading-tight space-y-1">
                        <p className="font-bold text-amber-400">
                          TERMS & CONDITIONS / ضروری ہدایات:
                        </p>
                        <ul className="list-disc pl-3 space-y-0.5 text-[7px] text-slate-400">
                          <li>This identity card is property of {companyName}.</li>
                          <li>حاضری کے لیے روزانہ POS یا موبائل اسکینر پر اس کارڈ کو اسکین کریں۔</li>
                          <li>If found, please return to: {agency?.address || 'Branch Office'}</li>
                        </ul>
                      </div>

                      {/* Signature and Stamp section */}
                      <div className="px-3 pb-2 pt-1 flex items-end justify-between border-t border-slate-800">
                        <div>
                          <div className="text-[6.5px] text-slate-500 uppercase font-bold">Helpline / Emergency:</div>
                          <div className="text-[8px] font-mono font-bold text-white">{emergencyContact}</div>
                        </div>

                        <div className="text-center">
                          <div className="w-20 border-b border-slate-500 mb-0.5" />
                          <div className="text-[6.5px] font-bold text-slate-400 uppercase">
                            Authorized Signature / مہر
                          </div>
                        </div>
                      </div>

                      {/* Bottom Footer */}
                      <div className={`py-1 px-3 bg-gradient-to-r ${colors.gradient} text-white text-[7px] text-center font-mono font-bold tracking-wider uppercase`}>
                        CLOUD ATTENDANCE CONNECTED • PHARMIGO ERP
                      </div>
                    </div>
                  )}
                </>
              )}

            </div>

            {/* Print Note */}
            <div className="mt-4 text-center text-xs text-slate-500 dark:text-slate-400 print:hidden flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
              <span>
                {cardFormat === '9_16_vertical'
                  ? '9:16 Vertical Lanyard Pass (54mm × 96mm). Perfect for standard vertical badge holders & PVC card printers.'
                  : 'Standard ISO/IEC 7810 ID-1 card dimensions (85.6mm × 54mm). Formatted for PVC landscape card printing.'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Global CSS for Clean Printing of the ID Card */}
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #staff-id-card-printable, #staff-id-card-printable * {
            visibility: visible !important;
          }
          #staff-id-card-printable {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            height: 100% !important;
            display: flex !important;
            flex-direction: row !important;
            flex-wrap: wrap !important;
            align-items: flex-start !important;
            justify-content: center !important;
            gap: 15mm !important;
            padding: 10mm !important;
            background: white !important;
            margin: 0 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>
    </div>
  );
};
