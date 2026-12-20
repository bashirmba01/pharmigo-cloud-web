import React, { useState, useMemo } from 'react';
import { AgencyBranch, Customer } from '../../types/pharmacy.ts';
import { db } from '../../services/db.ts';
import { getLocalDateKey } from '../../utils/dateTime.ts';
import { useQrCode } from '../../utils/qrCode.ts';
import { 
  Printer, X, FileText, Check, ShieldCheck, 
  Building2, Phone, MapPin, Mail, Globe, Award, Sparkles,
  Palette, Edit3, Copy, RefreshCw
} from 'lucide-react';

interface OfficialLetterheadModalProps {
  agency?: AgencyBranch;
  isOpen: boolean;
  onClose: () => void;
}

type LetterheadColor = 'navy' | 'emerald' | 'maroon' | 'slate';

const LETTERHEAD_COLORS: Record<LetterheadColor, {
  headerText: string;
  accentBar: string;
  borderAccent: string;
  stampBorder: string;
  primaryBadge: string;
}> = {
  navy: {
    headerText: 'text-blue-900',
    accentBar: 'bg-blue-900',
    borderAccent: 'border-blue-900',
    stampBorder: 'border-blue-800 text-blue-900',
    primaryBadge: 'bg-blue-900 text-white'
  },
  emerald: {
    headerText: 'text-emerald-900',
    accentBar: 'bg-emerald-800',
    borderAccent: 'border-emerald-800',
    stampBorder: 'border-emerald-700 text-emerald-800',
    primaryBadge: 'bg-emerald-800 text-white'
  },
  maroon: {
    headerText: 'text-rose-950',
    accentBar: 'bg-rose-900',
    borderAccent: 'border-rose-900',
    stampBorder: 'border-rose-800 text-rose-900',
    primaryBadge: 'bg-rose-900 text-white'
  },
  slate: {
    headerText: 'text-slate-900',
    accentBar: 'bg-slate-900',
    borderAccent: 'border-slate-800',
    stampBorder: 'border-slate-700 text-slate-800',
    primaryBadge: 'bg-slate-900 text-white'
  }
};

interface LetterTemplate {
  id: string;
  title: string;
  subject: string;
  recipient: string;
  content: string;
}

export const OfficialLetterheadModal: React.FC<OfficialLetterheadModalProps> = ({
  agency,
  isOpen,
  onClose
}) => {
  const settings = db.getSettings();
  const companyName = agency?.name || settings.businessName || '';
  const city = agency?.city || '';
  const address = agency?.address || settings.address || '';
  const phone = agency?.phone || settings.phone || '';
  const partnerName = agency?.partnerName || 'Managing Partner';
  const [recoveryCustomerId, setRecoveryCustomerId] = useState<string>('');
  const recoveryCustomers = db.getCustomers().filter(c => (c.currentDue || 0) > 0);
  const buildRecovery = (cust?: Customer) => {
    if (!cust) {
      return {
        recipient: 'Customer select karen (khata recovery notice ke liye)',
        content: `Dear Valued Partner,

Pehle upar se customer select karen — notice me usi customer ka asal credit limit, overdue amount aur ageing ayegi (koi farzi rakam nahi).

You are formally requested to clear the outstanding balance within seven (7) business days of this notice.`
      };
    }
    const ledger = [...db.getCustomerLedger(cust.id)].reverse();
    const open: { date: string; remaining: number }[] = [];
    for (const e of ledger) {
      if ((e.debit || 0) > 0) open.push({ date: e.date, remaining: e.debit });
      let creditLeft = e.credit || 0;
      while (creditLeft > 0 && open.length > 0) {
        const take = Math.min(open[0].remaining, creditLeft);
        open[0].remaining -= take; creditLeft -= take;
        if (open[0].remaining <= 0.001) open.shift();
      }
    }
    const oldest = open[0]?.date ? getLocalDateKey(open[0].date) : '';
    const ageDays = oldest ? Math.max(0, Math.round((Date.parse(getLocalDateKey()) - Date.parse(oldest)) / 86400000)) : 0;
    return {
      recipient: [cust.name, cust.address || '', cust.phone || ''].filter(Boolean).join(String.fromCharCode(10)),
      content: `Dear ${cust.name},

Our distribution ledger audit reveals that an outstanding credit balance has remained overdue against supplies delivered to your medical store past the agreed credit period.

Details of Outstanding Khata:
- Sanctioned Credit Limit: Rs. ${(cust.creditLimit || 0).toLocaleString()}
- Overdue Due Amount: Rs. ${(cust.currentDue || 0).toLocaleString()}
- Oldest Open Debit: ${oldest || '—'} (${ageDays} days)

You are formally requested to clear the outstanding balance within seven (7) business days of this notice, either by handing over cash to our authorized field order booker or depositing directly into our agency bank account. Failure to do so may result in temporary suspension of credit supply lines.`
    };
  };

  const TEMPLATES: LetterTemplate[] = [
    {
      id: 'quotation',
      title: '1. Medicine Price Quotation / ادویات ریٹ کوٹیشن',
      recipient: 'The Purchase Committee / Medical Superintendent\nCivil Hospital / Combined Military Hospital, ' + city,
      subject: 'QUOTATION FOR SUPPLY OF REGISTERED PHARMACEUTICAL PRODUCTS & DRUGS',
      content: `Dear Sir / Madam,

With reference to your inquiry regarding the supply of high-quality registered pharmaceutical medicines and vaccines for your esteemed medical institution, we are pleased to submit our most competitive institutional trade prices (TP) inclusive of all applicable distribution discounts.

1. All products quoted are 100% genuine, DRAP approved, and stored strictly under prescribed cold chain (2°C - 8°C) and temperature-controlled conditions.
2. Delivery will be executed at your pharmacy doorstep within 24 hours of receiving the official purchase order.
3. Form 2-A Warranty Certificates will accompany every batch delivery invoice.
4. Credit terms of 30 days are extended to your healthcare facility.

We assure you of our highest professional standards and uncompromised medicine quality at all times.`
    },
    {
      id: 'appointment',
      title: '2. Field Order Booker Authorization / آرڈر بکر اتھرائزیشن لیٹر',
      recipient: 'To All Medical Stores, Doctors & Hospital Pharmacies\n' + city + ' Regional Distribution Territory',
      subject: 'OFFICIAL APPOINTMENT & AUTHORIZATION OF FIELD SALES ORDER BOOKER',
      content: `To Whom It May Concern,

This is to officially certify that the bearer of this letter, representing our distribution agency, is our authorized Field Order Booker & Medical Sales Representative for the ${city} territory.

The representative is legally authorized to:
1. Present company medicine catalogs, Trade Price (TP) schedules, and promotional discounts.
2. Book field supply orders on our cloud ERP system.
3. Deliver dispatched medical supplies and collect cash/cheque recovery receipts on behalf of ${companyName}.

All pharmacy owners and doctors are requested to extend full professional cooperation. In case of any verification, please contact our branch management hotline at ${phone}.`
    },
    {
      id: 'recovery',
      title: '3. Khata Payment Demand Notice / ادھار ادائیگی کا حتمی نوٹس',
      recipient: buildRecovery(undefined).recipient,
      subject: 'FINAL DEMAND NOTICE: SETTLEMENT OF OVERDUE CREDIT PHARMACY KHATA',
      content: buildRecovery(undefined).content
    },
    {
      id: 'warranty',
      title: '4. Drugs Act Form 2-A Warranty Certificate / ڈرگ وارنٹی سرٹیفکیٹ',
      recipient: 'All Licensed Retail Pharmacies & Wholesale Distributors\nProvince of Balochistan / Pakistan',
      subject: 'WARRANTY UNDER SECTION 23(1)(a) OF THE DRUGS ACT, 1976 (FORM 2-A)',
      content: `I / We, ${companyName}, carrying on business as licensed pharmaceutical distributors at ${address}, hereby give this warranty that the drugs and medicines sold and dispatched by us under our sale invoices do not contravene in any way the provisions of Section 23 of the Drugs Act, 1976.

We further certify that:
1. Every batch supplied is manufactured by licensed pharmaceutical manufacturers.
2. The batch numbers, expiry dates, and MRP are genuine as stamped by the principal manufacturer.
3. Complete cold chain and humidity controls have been preserved throughout transit and warehouse storage.`
    },
    {
      id: 'blank',
      title: '5. Blank Official Letterhead / سادہ لیٹر پیڈ برائے تحریر',
      recipient: 'To Whom It May Concern,',
      subject: 'OFFICIAL COMMUNICATION / دفتری مراسلہ',
      content: `Type your official correspondence here...

(یہاں اپنا کوئی بھی دفتری لیٹر، سرٹیفکیٹ یا ہدایات تحریر فرمائیں)`
    }
  ];

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('quotation');
  const [colorTheme, setColorTheme] = useState<LetterheadColor>('navy');
  const [dslNo, setDslNo] = useState(settings.drugLicenseNo || '');
  const [ntnNo, setNtnNo] = useState('');
  const [email, setEmail] = useState('');
  const [web, setWeb] = useState('');
  const [refNo, setRefNo] = useState(`REF/${agency?.code || 'PHM'}/${new Date().getFullYear()}/${Date.now().toString().slice(-6)}`);
  const [letterDate, setLetterDate] = useState(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' }));
  const [recipient, setRecipient] = useState(TEMPLATES[0].recipient);
  const [subject, setSubject] = useState(TEMPLATES[0].subject);
  const [bodyContent, setBodyContent] = useState(TEMPLATES[0].content);
  const [signatoryName, setSignatoryName] = useState(partnerName);
  const [signatoryTitle, setSignatoryTitle] = useState('Managing Partner & Chief Pharmacist');

  const handleSelectTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const found = TEMPLATES.find(t => t.id === tplId);
    if (found) {
      setRecipient(found.recipient);
      setSubject(found.subject);
      setBodyContent(found.content);
    }
  };

  const qrData = useMemo(() => {
    return `pharmigo:letterhead:${refNo}:${companyName}:${letterDate}`;
  }, [refNo, companyName, letterDate]);

  const qrCodeUrl = useQrCode(qrData, 90);

  const colors = LETTERHEAD_COLORS[colorTheme];

  const handlePrint = () => {
    window.print();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto animate-fadeIn">
      {/* Modal Container */}
      <div className="relative w-full max-w-6xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        
        {/* Top Header (Hidden on Print) */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900/50 print:hidden">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-900 text-white flex items-center justify-center shadow-md shadow-blue-900/30">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <span>Official Pharmacy Letterhead Designer / آفیشل لیٹر پیڈ</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Government Drug Sale License compliant A4 stationery for quotations, warranties, notices, and appointments.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="py-2 px-4 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-2 shadow-lg shadow-blue-900/25 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print Letterhead / پرنٹ لیٹر</span>
            </button>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body: Left Controls & Right A4 Live Sheet */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 custom-scrollbar">
          
          {/* LEFT: Template & Field Editor Controls (Hidden in Print) */}
          <div className="lg:col-span-5 space-y-4 print:hidden text-xs">
            <div className="bg-slate-50 dark:bg-slate-900/80 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3.5">
              
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                <span className="font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                  <Palette className="w-4 h-4 text-blue-600" />
                  <span>Letterhead Stationery Setup</span>
                </span>
                <span className="text-[10px] text-slate-500 font-mono">Standard A4 Format</span>
              </div>

              {/* Template Picker */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Choose Letter Template / ٹیمپلیٹ منتخب کریں
                </label>
                <select
                  value={selectedTemplateId}
                  onChange={e => handleSelectTemplate(e.target.value)}
                  className="w-full py-2 px-3 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                >
                  {TEMPLATES.map(tpl => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.title}
                    </option>
                  ))}
                </select>
              </div>

              {selectedTemplateId === 'recovery' && (
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Khata Customer (asal due wala)
                  </label>
                  <select
                    value={recoveryCustomerId}
                    onChange={e => {
                      setRecoveryCustomerId(e.target.value);
                      const cust = recoveryCustomers.find(c => c.id === e.target.value);
                      const built = buildRecovery(cust);
                      setRecipient(built.recipient);
                      setBodyContent(built.content);
                    }}
                    className="w-full py-2 px-3 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                  >
                    <option value="">— Customer select karen —</option>
                    {recoveryCustomers.map(c => (
                      <option key={c.id} value={c.id}>{c.name} — Due Rs. {(c.currentDue || 0).toLocaleString()}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Theme Color Picker */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Letterhead Accent Color
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {(['navy', 'emerald', 'maroon', 'slate'] as LetterheadColor[]).map(color => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setColorTheme(color)}
                      className={`py-1.5 px-2 rounded-xl border-2 capitalize font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        colorTheme === color
                          ? 'border-slate-900 dark:border-white bg-slate-200 dark:bg-slate-800'
                          : 'border-transparent bg-white dark:bg-slate-950 text-slate-600'
                      }`}
                    >
                      <span className={`w-3 h-3 rounded-full ${LETTERHEAD_COLORS[color].accentBar}`} />
                      <span>{color}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Header Info */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                    Govt Drug License (D.S.L.)
                  </label>
                  <input
                    type="text"
                    value={dslNo}
                    onChange={e => setDslNo(e.target.value)}
                    className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                    Tax NTN Number
                  </label>
                  <input
                    type="text"
                    value={ntnNo}
                    onChange={e => setNtnNo(e.target.value)}
                    className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold"
                  />
                </div>
              </div>

              {/* Reference & Date */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                    Reference Number
                  </label>
                  <input
                    type="text"
                    value={refNo}
                    onChange={e => setRefNo(e.target.value)}
                    className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                    Letter Date
                  </label>
                  <input
                    type="text"
                    value={letterDate}
                    onChange={e => setLetterDate(e.target.value)}
                    className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg font-bold"
                  />
                </div>
              </div>

              {/* Recipient */}
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                  Recipient Details (To:)
                </label>
                <textarea
                  rows={2}
                  value={recipient}
                  onChange={e => setRecipient(e.target.value)}
                  className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg font-bold"
                />
              </div>

              {/* Subject */}
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                  Subject Line / عنوان
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                  className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg font-black text-slate-900 dark:text-white"
                />
              </div>

              {/* Main Content Area */}
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                  Letter Content / متن مراسلہ
                </label>
                <textarea
                  rows={8}
                  value={bodyContent}
                  onChange={e => setBodyContent(e.target.value)}
                  className="w-full py-2 px-3 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl font-serif text-xs leading-relaxed"
                />
              </div>

              {/* Signatory */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                    Authorized Signatory
                  </label>
                  <input
                    type="text"
                    value={signatoryName}
                    onChange={e => setSignatoryName(e.target.value)}
                    className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                    Signatory Designation
                  </label>
                  <input
                    type="text"
                    value={signatoryTitle}
                    onChange={e => setSignatoryTitle(e.target.value)}
                    className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg font-bold"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: Live Visual A4 Letterhead Preview (Printable Target Area) */}
          <div className="lg:col-span-7 flex flex-col items-center justify-start p-3 sm:p-6 bg-slate-200/70 dark:bg-slate-900/60 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            
            {/* The Actual A4 Sheet */}
            <div 
              id="official-letterhead-printable" 
              className="w-[210mm] min-h-[297mm] bg-white text-slate-900 shadow-2xl p-10 flex flex-col justify-between relative overflow-hidden select-none border border-slate-300 print:shadow-none print:border-none print:m-0 print:p-8"
              style={{ width: '210mm', minHeight: '297mm' }}
            >
              {/* Background Watermark Crest */}
              <div className="absolute inset-0 flex items-center justify-center opacity-[0.035] pointer-events-none select-none">
                <div className="text-center">
                  <Building2 className="w-96 h-96 mx-auto" />
                  <div className="text-4xl font-black uppercase tracking-widest mt-4">{companyName}</div>
                </div>
              </div>

              {/* TOP: Official Letterhead Header */}
              <div>
                {/* Accent Top Bar */}
                <div className={`h-2.5 w-full ${colors.accentBar} mb-4 rounded-full`} />

                <div className="flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-4">
                  {/* Left: Brand / Company Info */}
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className={`w-10 h-10 rounded-xl ${colors.primaryBadge} flex items-center justify-center shadow-md`}>
                        <Building2 className="w-6 h-6" />
                      </div>
                      <div>
                        <h1 className={`text-xl font-black uppercase tracking-tight ${colors.headerText}`}>
                          {companyName}
                        </h1>
                        <div className="text-[10px] uppercase tracking-wider font-bold text-slate-600">
                          Licensed Wholesale Pharmaceutical Distributors & Supply Chain
                        </div>
                      </div>
                    </div>

                    <div className="text-[9.5px] text-slate-600 font-medium pt-1 space-y-0.5">
                      {address && <div>📍 {address}</div>}
                      {(phone || email) && <div>{phone && <>📞 {phone}</>}{phone && email && ' • '}{email && <>✉️ {email}</>}</div>}
                      {web && <div>🌐 {web}</div>}
                    </div>
                  </div>

                  {/* Right: Regulatory Badges & QR */}
                  <div className="text-end space-y-1">
                    {(dslNo || ntnNo) && (
                      <div className="inline-block px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 text-[9px] font-mono font-bold text-slate-800">
                        {dslNo && <div>D.S.L: <strong>{dslNo}</strong></div>}
                        {ntnNo && <div>NTN: <strong>{ntnNo}</strong></div>}
                      </div>
                    )}

                    {qrCodeUrl && (
                      <div className="flex justify-end pt-1">
                        <img src={qrCodeUrl} alt="Verify QR" className="w-14 h-14 border border-slate-200 p-0.5 rounded shadow-xs" />
                      </div>
                    )}
                  </div>
                </div>

                {/* Sub-bar: Reference & Date */}
                <div className="pt-3 pb-4 flex items-center justify-between text-[11px] font-mono border-b border-slate-200 font-bold">
                  <div>
                    <span className="text-slate-500">Ref No: </span>
                    <span className="text-slate-900 underline">{refNo}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Date: </span>
                    <span className="text-slate-900">{letterDate}</span>
                  </div>
                </div>
              </div>

              {/* MIDDLE: Letter Recipient, Subject & Body */}
              <div className="flex-1 py-6 space-y-4 text-xs font-serif leading-relaxed text-slate-900">
                {/* Recipient */}
                <div className="whitespace-pre-line font-sans font-bold text-slate-800 text-[11px] border-l-2 border-slate-400 pl-3">
                  {recipient}
                </div>

                {/* Subject Line */}
                <div className="pt-2">
                  <div className="font-sans font-black text-xs text-slate-950 uppercase tracking-wide underline underline-offset-4 decoration-2">
                    {subject}
                  </div>
                </div>

                {/* Main Body */}
                <div className="pt-2 whitespace-pre-line text-justify text-slate-800 text-[11.5px] leading-6">
                  {bodyContent}
                </div>
              </div>

              {/* BOTTOM: Signatures, Stamp & Footer */}
              <div className="pt-4">
                <div className="flex items-end justify-between border-t border-slate-200 pt-6">
                  {/* Left: Official Circular Stamp Seal */}
                  <div className="flex items-center gap-3">
                    <div className={`w-20 h-20 rounded-full border-2 border-dashed ${colors.stampBorder} flex flex-col items-center justify-center p-1 text-center select-none rotate-[-4deg]`}>
                      <div className="text-[6.5px] font-black uppercase tracking-tighter">OFFICIAL SEAL</div>
                      <div className="text-[7.5px] font-black uppercase leading-none py-0.5">{city}</div>
                      <div className="text-[6px] font-mono">DISTRIBUTION</div>
                      <ShieldCheck className="w-3.5 h-3.5 mt-0.5 opacity-80" />
                    </div>
                    <div className="text-[9px] text-slate-400 font-mono leading-tight">
                      <div>VERIFIED & STAMPED</div>
                      <div>DRUG REGULATION CELL</div>
                    </div>
                  </div>

                  {/* Right: Signature Line */}
                  <div className="text-center w-56">
                    <div className="h-10 flex items-end justify-center mb-1">
                      <span className="font-serif italic text-base text-blue-900 font-bold select-none opacity-80">
                        {signatoryName}
                      </span>
                    </div>
                    <div className="border-b-2 border-slate-800 w-full mb-1" />
                    <div className="font-sans font-bold text-[10.5px] text-slate-900">{signatoryName}</div>
                    <div className="font-sans text-[9px] text-slate-600">{signatoryTitle}</div>
                    <div className="font-sans text-[8px] text-slate-500 font-bold uppercase">{companyName}</div>
                  </div>
                </div>

                {/* Bottom Legal Notice Strip */}
                <div className="mt-6 pt-2 border-t border-slate-200 flex items-center justify-between text-[8px] text-slate-400 font-mono">
                  <span>Authorized Pharmacy ERP System • Valid throughout Pakistan</span>
                  <span>Page 1 of 1 • System Generated</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Global CSS for Clean A4 Printing */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #official-letterhead-printable, #official-letterhead-printable * {
            visibility: visible;
          }
          #official-letterhead-printable {
            position: fixed;
            left: 0;
            top: 0;
            width: 210mm !important;
            height: 297mm !important;
            margin: 0 !important;
            padding: 12mm 15mm !important;
            background: white !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>
    </div>
  );
};
