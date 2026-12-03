import { 
  Product, MedicineBatch, Customer, Supplier, Employee, StoreSettings, 
  PricingRule, SaleInvoice, AgencyBranch, AgencyOrder, BranchCounter, 
  CashSubmission, PartnerDeposit, SalaryPayment, BookerSettlementRecord, StockIndentOrder, ThermalSlipConfig, A4MemoConfig, PosTableConfig, VoucherConfig 
} from '../types/pharmacy.ts';

export const INITIAL_AGENCIES: AgencyBranch[] = [];

export const INITIAL_PARTNER_DEPOSITS: PartnerDeposit[] = [];

export const INITIAL_SALARY_PAYMENTS: SalaryPayment[] = [];



export const DEFAULT_THERMAL_SLIP_CONFIG: ThermalSlipConfig = {
  slipTitle: "Purchase Slip",
  pharmacyName: "Life Pharmacy",
  taglineOrSubtitle: "Retail & Wholesale Healthcare",
  address: "Airport Road Quetta",
  phone: "081-2820000",
  posNumber: "POS-01",
  ntn: "5298899",
  strn: "3277876123456",
  drugLicenseNo: "BLN-QTA-R/W-2024/9912",
  enableFbrIntegration: true,
  fbrPosId: "POS-01",
  fbrServicesFee: 1,
  enableFbrQrCode: true,
  fbrQrPayloadType: "url",
  fbrNoticeText: "Verify this invoice through FBR TaxAsaan MobileApp or SMS at 9966 and win exciting prizes in draw",
  showBatchNo: true,
  showExpiryDate: false,
  showRackLocation: false,
  showDiscountCol: true,
  showSalesTaxCol: true,
  showGrossTotalRow: true,
  showPaidAndChange: true,
  urduNoteHeading: "نوٹ:",
  urduNoteLine1: "تبدیلی یا واپسی کے لیے بل اور اصل پیکنگ لازمی ہے۔",
  urduNoteLine2: "فریج والی دوائی تبدیل یا واپس نہیں ہوگی۔",
  urduNoteLine3: "کٹے ہوئے پتے یا کھلی شربت واپس نہیں ہوگی۔",
  englishNote: "Thank you for your visit",
  softwareBrandingLine1: "⚡ Software Developed by MBA Software Hub",
  softwareBrandingLine2: "🌐 www.mbasofthub.com • mbasofthub@gmail.com",
  slipWidth: "80mm",
  fontSize: "small"
};

export const DEFAULT_A4_MEMO_CONFIG: A4MemoConfig = {
  memoTitle: "AGENCY CASH MEMO / DELIVERY CHALLAN",
  subTitle: "HS ENTERPRISES - Wholesale & Distribution Division",
  showWatermark: true,
  watermarkText: "MBA SOFTWARE HUB",
  showDrugLicense: true,
  drugLicenseNo: "BLN-QTA-R/W-2024/9912",
  showWarrantyAct: true,
  warrantyActText: "Warranty under Section 23(1)(a) of The Drugs Act 1976: I/We hereby give warranty that the drugs specified in this invoice do not contravene the provisions of Section 23 of the Drugs Act 1976.",
  showBankDetails: true,
  bankDetails: {
    bankName: "Meezan Bank Ltd (Islamic Banking)",
    accountTitle: "Pharmigo Healthcare Enterprises",
    accountNo: "0102-0105849-01",
    iban: "PK45MEZN0001020105849001"
  },
  showSignatures: true,
  preparedByLabel: "Prepared By (Booker)",
  checkedByLabel: "Checked By (Pharmacist)",
  receivedByLabel: "Customer Signature & Stamp",
  showCustomerBalance: true,
  showBatchNo: true,
  showExpiryDate: true,
  showPackSize: true,
  showTpRate: true,
  showMrp: true,
  showDiscountCol: true,
  showTaxCol: false,
  termsHeading: "Terms & Conditions (شرائط و ضوابط):",
  termsNotes: [
    "1. Goods once sold will not be taken back or exchanged without original invoice within 7 days.",
    "2. Fridge items, injectables and vaccines are strictly non-returnable and non-refundable.",
    "3. Payment must be cleared within the agreed credit cycle as per signed distributor khata contract."
  ],
  paperSize: "a4"
};

export const DEFAULT_POS_TABLE_CONFIG: PosTableConfig = {
  showTpColumn: false,
  showDiscountColumn: false,
  showBatchColumn: true,
  showUnitColumn: true,
  showShelfLocation: true,
  showPurchasePriceColumn: true,
  maxDiscountAllowedPercent: 5,
  autoFillPaidAmountRetail: true,

  wholesaleShowTpColumn: true,
  wholesaleShowDiscountColumn: true,
  wholesaleShowBatchColumn: true,
  wholesaleShowUnitColumn: true,
  wholesaleShowShelfLocation: true,
  wholesaleShowPurchasePriceColumn: true,
  wholesaleMaxDiscountAllowedPercent: 10,
  wholesaleEnableBonusScheme: true,
  wholesaleShowBonusColumn: true,
  autoFillPaidAmountWholesale: false
};

export const DEFAULT_VOUCHER_CONFIG: VoucherConfig = {
  voucherType: 'salary',
  titleEn: 'PAYMENT & SALARY VOUCHER',
  titleUr: 'تنخواہ و ادائیگی واؤچر',
  organizationName: 'PHARMIGO HEALTHCARE & PHARMACEUTICALS',
  organizationSubtitle: 'Distribution, Retail & Multi-Branch Network',
  address: 'Airport Road Quetta / Commercial Hub Pakistan',
  phone: '081-2820000 / 0300-1234567',
  ntn: 'NTN: 5298899-7',
  paperFormat: 'a4',
  showUrduDeclaration: true,
  urduDeclarationText: 'مذکورہ بالا رقم میں نے کیش / آن لائن بینک ٹرانسفر کے ذریعے مکمل وصول پائی اور اب کوئی بقایا یا مطالبہ نہیں۔',
  preparedByTitle: 'Prepared By (اکاؤنٹس / کیشیئر)',
  checkedByTitle: 'Checked By (آڈیٹر / فارماسسٹ)',
  approvedByTitle: 'Approved By (مینجر / پارٹنر)',
  receivedByTitle: 'Payee Signature (وصول کنندہ دستخط و انگوٹھا)',
  watermarkText: 'PAID'
};

export const INITIAL_SETTINGS: StoreSettings = {
  brandName: "PHARMIGO",
  businessName: "Life Pharmacy",
  businessSubtitle: "by HS Enterprises",
  tagline: "Smart Pharmacy Management Simplified.",
  loginHeroImage: "",
  brandTheme: "emerald",
  brandCustomColor: "#10b981",
  brandCustomColorEnd: "#14b8a6",
  brandTextColor: "#34d399",
  businessNameUr: "لائف فارمیسی اینڈ سرجیکل",
  businessNamePs: "لائف درملتون",
  address: "Airport Road Quetta",
  phone: "081-2820000",
  email: "info@lifepharmacy.pk",
  ntn: "5298899",
  strn: "3277876123456",
  drugLicenseNo: "BLN-QTA-R/W-2024/9912",
  act1aTerms: "Goods supplied are subject to applicable Drug Act/Rules and vendor warranty requirements.",
  invoiceOtherTerms: "1. Goods once sold will not be taken back without original packing and bill. | 2. Fridge items cannot be returned.",
  lowStockAlert: 15,
  defaultPaymentMode: "cash",
  currencyCode: "PKR",
  currencySymbol: "Rs.",
  currencyPosition: "prefix",
  currencyDecimalPlaces: 2,
  countryPreset: "PK",
  taxEnabled: false,
  taxName: "GST",
  taxRate: 0,
  taxRegistrationNo: "",
  dateFormat: "DD/MM/YYYY",
  allowNegativeStock: false,
  soundFxEnabled: true,
  availableCounters: [
    'Counter 1 (Main Cashier)',
    'Counter 2 (Retail Front)',
    'Counter 3 (Wholesale Desk)',
    'Counter 4 (Agency Booker)'
  ],
  thermalSlip: DEFAULT_THERMAL_SLIP_CONFIG,
  a4Memo: DEFAULT_A4_MEMO_CONFIG,
  defaultPrintFormat: 'thermal',
  posTableConfig: DEFAULT_POS_TABLE_CONFIG,
  voucherConfig: DEFAULT_VOUCHER_CONFIG,
  customerWhatsappTemplate: `🏥 *{pharmacyName}*
📍 {address} | 📞 {phone}
--------------------------------
Assalam-o-Alaikum *{customerName}*,
Thank you for visiting us! Your medicine invoice details:

📄 *Invoice #:* {invoiceNo}
📅 *Date:* {date}
🏢 *Branch:* {branchName}

📦 *Medicines & Items:*
{itemsList}

💵 *Net Total:* Rs. {netTotal}
💰 *Paid Amount:* Rs. {paidAmount}
{balanceSection}
--------------------------------
_Wishing you quick recovery & good health!_`,
  doctorWhatsappTemplate: `🏥 *{pharmacyName}*
Respected *Dr. {doctorName}*,

Patient: *{customerName}*
Invoice #: *{invoiceNo}* ({date})
Branch: *{branchName}*

The prescribed medicines have been successfully dispensed to your patient:
{itemsList}

Total Bill: Rs. {netTotal}
Thank you for your trusted patient referral!`,
  customerSmsTemplate: `Thank you for choosing {pharmacyName}! Inv #{invoiceNo}, Total: Rs. {netTotal}, Paid: Rs. {paidAmount}. Get well soon! Contact: {phone}`,
  doctorSmsTemplate: `Dr. {doctorName}, prescription for patient {customerName} dispensed at {pharmacyName}. Inv #{invoiceNo}, Total: Rs. {netTotal}. Helpdesk: {phone}`,
  enableVipCommission: true,
  defaultDoctorCommissionPercent: 7,
  doctorCommissionWhatsappTemplate: `🏥 *{pharmacyName} — Doctor Referral Commission Statement*\nRespected *Dr. {doctorName}*,\nHope you are doing well!\n\nHere is your monthly prescription referral statement:\n📋 *Total Prescriptions:* {prescriptionsCount}\n💰 *Total Medicine Value:* Rs. {medicineValue}\n📊 *Agreed Commission Rate:* {commissionRate}%\n💵 *Net Commission Payable:* *Rs. {commissionAmount}*\n\nStatus: {paymentStatus}\nThank you for your trusted healthcare partnership!\n📞 Contact: {phone}`,
  enableVipCustomerLoyaltyPoints: true,
  loyaltyPointsRateRs: 100,
  enableVipNearExpiryExchange: true
};

export const INITIAL_PRODUCTS: Product[] = [];

export const INITIAL_BATCHES: MedicineBatch[] = [];

export const INITIAL_CUSTOMERS: Customer[] = [
  {
    id: "c1",
    name: "Walk-in Customer (کاؤنٹر سیل)",
    phone: "0000-0000000",
    type: "retail",
    creditLimit: 0,
    currentDue: 0,
    address: "Counter Sale",
    isActive: true
  }
];

export const INITIAL_SUPPLIERS: Supplier[] = [
  {
    id: "s1",
    name: "GSK Distributors Quetta",
    phone: "081-2840001",
    company: "GlaxoSmithKline Pakistan",
    address: "Industrial Area, Sirki Road, Quetta",
    currentPayable: 0,
    contactPerson: "Kamran Khan",
    ntn: "1234567-1",
    isActive: true
  },
  {
    id: "s2",
    name: "Lahore Prime Healthcare Logistics AG-3",
    phone: "081-2840002",
    company: "Getz Pharma International",
    address: "Pharma Complex, Sariab Road, Quetta",
    currentPayable: 0,
    contactPerson: "Arif Mehmood",
    ntn: "2345678-2",
    isActive: true
  },
  {
    id: "s3",
    name: "Martin Dow Allied",
    phone: "081-2840003",
    company: "Martin Dow Ltd",
    address: "Circular Road, Quetta",
    currentPayable: 0,
    contactPerson: "Shahid Ali",
    ntn: "3456789-3",
    isActive: true
  },
  {
    id: "s4",
    name: "Pfizer Distribution Hub",
    phone: "081-2840004",
    company: "Pfizer Pakistan",
    address: "Airport Road, Quetta",
    currentPayable: 0,
    contactPerson: "Waqas Qureshi",
    ntn: "4567890-4",
    isActive: true
  },
  {
    id: "s5",
    name: "Searle Pakistan Agency",
    phone: "081-2840005",
    company: "The Searle Company Ltd",
    address: "Fatima Jinnah Road, Quetta",
    currentPayable: 0,
    contactPerson: "Samiullah",
    ntn: "5678901-5",
    isActive: true
  }
];

export const INITIAL_EMPLOYEES: Employee[] = [
  {
    id: "e_superadmin",
    name: "Super Admin HQ (مرکزی ایڈمن)",
    phone: "0300-1122334",
    cnic: "54400-0000000-1",
    username: "admin",
    password: "123",
    role: "Super Admin",
    partnerType: "Lead Partner",
    counterNo: "Counter 1",
    shiftStatus: "on_duty",
    salary: 0,
    salaryType: "monthly",
    canLogin: true,
    monthlySalesTarget: 0,
    commissionPercent: 0,
    cashHandoverSettled: 0,
    cashHandoverPending: 0,
    joinDate: "2026-09-20",
    isActive: true,
    agencyId: "central",
    agencyName: "Main Branch / Central HQ"
  }
];

export const INITIAL_BRANCH_COUNTERS: BranchCounter[] = [
  {
    id: "cnt_main_1",
    name: "Counter 1 (Main Cashier & POS)",
    code: "C-01",
    agencyId: "central",
    agencyName: "Main Branch / Central HQ",
    assignedStaffId: "e_superadmin",
    assignedStaffName: "Super Admin HQ (مرکزی ایڈمن)",
    assignedStaffCnic: "54400-0000000-1",
    openingCash: 0,
    totalCollected: 0,
    totalSubmitted: 0,
    closingCash: 0,
    status: "active",
    notes: "Main customer check-out & retail sales"
  },
  {
    id: "cnt_main_2",
    name: "Counter 2 (Rx & Dispensing)",
    code: "C-02",
    agencyId: "central",
    agencyName: "Main Branch / Central HQ",
    assignedStaffId: "e_superadmin",
    assignedStaffName: "Super Admin HQ (مرکزی ایڈمن)",
    assignedStaffCnic: "54400-0000000-1",
    openingCash: 0,
    totalCollected: 0,
    totalSubmitted: 0,
    closingCash: 0,
    status: "active",
    notes: "Prescription verification & controlled drugs"
  }
];

export const INITIAL_CASH_SUBMISSIONS: CashSubmission[] = [];

export const INITIAL_AGENCY_ORDERS: AgencyOrder[] = [];

export const INITIAL_BOOKER_SETTLEMENTS: BookerSettlementRecord[] = [];

export const INITIAL_PRICING_RULES: PricingRule[] = [
  {
    id: "pr1",
    customerType: "retail",
    title: "Walk-in Retail Standard",
    mode: "mrp_minus_disc",
    value: 0, // 0% standard, flat MRP
    minQty: 1,
    description: "Standard retail price at MRP"
  },
  {
    id: "pr2",
    customerType: "doctor",
    title: "Doctor & Clinic Special",
    mode: "mrp_minus_disc",
    value: 10.0, // 10% discount off MRP
    minQty: 1,
    description: "10% automatic professional discount for licensed doctors"
  },
  {
    id: "pr3",
    customerType: "hospital",
    title: "Hospital Institutional Tender",
    mode: "mrp_minus_disc",
    value: 12.5, // 12.5% discount off MRP
    minQty: 5,
    description: "12.5% institutional discount on orders with minimum 5 units"
  },
  {
    id: "pr4",
    customerType: "distributor",
    title: "Wholesale Distributor Margin",
    mode: "cost_plus_margin",
    value: 5.0, // Cost (TP) + 5%
    minQty: 10,
    description: "Trade Price (TP) plus 5% handling margin for wholesale partners"
  }
];

export const INITIAL_SALES: SaleInvoice[] = [];

export const INITIAL_STOCK_INDENTS: StockIndentOrder[] = [];
