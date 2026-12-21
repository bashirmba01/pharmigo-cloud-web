export type CustomerType = 'retail' | 'doctor' | 'hospital' | 'distributor';
export type PaymentMode = 'cash' | 'card' | 'bank' | 'split' | 'credit';
export type UnitDispenseType = 'pack' | 'strip' | 'tablet';

export interface Product {
  id: string;
  name: string;
  salt: string;                // Generic Formula
  company: string;
  category: string;            // Tablets, Syrups, Injections, Ointments, Drops, etc.
  packSize: number;            // Number of units/tablets per pack
  packSizeUnit: string;        // 'Tablets', 'Capsules', 'Bottles', 'Vials'
  salePrice: number;           // Standard Retail Price per pack
  mrp: number;
  tp: number;                  // Trade Price
  tpPercent?: number;          // Trade Price Margin % (e.g. 15%)
  discountPercent?: number;    // Default Purchase Discount % (e.g. 10%)
  sku: string;                 // Barcode
  brand: string;
  rackLocation: string;        // e.g. Shelf A-3
  isNarcotic: boolean;         // Controlled / Schedule G drug flag
  minStockAlert: number;       // e.g. Alert if under 10 packs
  isActive: boolean;
  image?: string;
  agencyId?: string;
  agencyName?: string;
}

export interface MedicineBatch {
  id: string;
  productId: string;
  productName: string;
  batchNo: string;
  mfgDate: string;
  expiryDate: string;
  tp: number;
  tpPercent?: number;
  discountPercent?: number;    // Extra distributor discount % on TP (خریداری ڈسکاؤنٹ %)
  purchaseRate?: number;       // Net purchase rate after discount (خالص خریداری قیمت)
  mrp: number;
  salePrice: number;
  stockQty: number;            // Total units/packs in stock
  freeBonusQty: number;
  supplierId: string;
  supplierName?: string;
  daysUntilExpiry?: number;
  expiryStatus?: 'expired' | 'critical' | 'warning' | 'safe'; // expired (<=0), critical (<=30), warning (<=90), safe (>90)
  agencyId?: string;
  agencyName?: string;
}

export interface CartItem {
  id: string;
  productId: string;
  batchId: string;
  batchNo: string;
  productName: string;
  salt: string;
  packSize: number;
  unitType: UnitDispenseType;
  quantity: number;            // packs or fractional
  bonusQty?: number;           // Free bonus packs (بونس / مفت ادویات e.g. 10+1)
  unitPrice: number;
  tp?: number;
  tpPercent?: number;
  purchaseRate?: number;       // Net purchase cost rate (خریداری ریٹ)
  mrp: number;
  discountPercent: number;
  lineTotal: number;
  isNarcotic: boolean;
  availableStock: number;
  expiryDate: string;
  category?: string;
  image?: string;
  rackLocation?: string;
  returnedQty?: number;
}

export interface HoldCart {
  id: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  items: CartItem[];
  subtotal: number;
  totalAmount: number;
  discountPercent?: number;
  manualDiscountRs?: number;
  doctorName?: string;
  doctorPhone?: string;
  patientCnic?: string;
  billingMode?: 'agency' | 'retail';
  heldAt: string;
  note?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  type: CustomerType;
  creditLimit: number;
  currentDue: number;          // Khata Balance
  address: string;
  doctorName?: string;
  doctorClinic?: string;
  dcNo?: string;               // Delivery Challan / Client Code
  customDiscountPercent?: number;
  agencyId?: string;           // Franchise / Agency Branch ID
  agencyName?: string;
  createdBy?: string;          // User / Employee ID who registered this customer
  createdByName?: string;      // Name of Booker / Partner / Cashier
  createdByRole?: string;      // Role: 'order_booker' | 'partner' | 'cashier' | 'admin'
  assignedBookerId?: string;   // Order Booker ID assigned to service this customer
  assignedBookerName?: string; // Name of assigned Order Booker
  loyaltyPoints?: number;      // VIP Loyalty Points earned
  isVip?: boolean;             // VIP Customer status badge
  isActive: boolean;
}

export const WALK_IN_CUSTOMER: Customer = {
  id: 'c1',
  name: 'Walk-in Customer (کاؤنٹر سیل)',
  phone: '0000-0000000',
  type: 'retail',
  creditLimit: 0,
  currentDue: 0,
  address: 'Counter',
  isActive: true
};

export interface CustomerLedgerEntry {
  id: string;
  customerId: string;
  date: string;
  type: 'sale_credit' | 'payment_received' | 'return_credit';
  referenceInvoice?: string;
  debit: number;
  credit: number;
  balance: number;
  note?: string;
  collectedByBookerId?: string;
  collectedByBookerName?: string;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  company: string;
  address: string;
  currentPayable: number;
  contactPerson: string;
  ntn?: string;
  isActive: boolean;
}

export interface SaleInvoice {
  id: string;
  invoiceNo: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  items: CartItem[];
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  changeAmount: number;
  balanceDue?: number;
  fbrInvoiceNo?: string; // stamped at sale time; reprints never change it
  fbrFee?: number;       // FBR services fee charged on this invoice (in totalAmount)
  paymentMode: PaymentMode;
  orderType?: 'agency_wholesale' | 'retail';
  splitDetails?: {
    cashAmount: number;
    digitalAmount: number;
    digitalProvider: string;    // JazzCash, EasyPaisa, Meezan Bank, HBL, POS Machine
  };
  soldAt: string;
  cashierId?: string;
  cashierName: string;
  cashierCnic?: string;
  counterId?: string;
  counterNo?: string;
  doctorName?: string;
  doctorPhone?: string;
  salesmanName?: string;
  patientCnic?: string;
  isNarcoticDispensed?: boolean;
  agencyId?: string;
  agencyName?: string;
  status?: 'completed' | 'pending_payment' | 'cancelled' | 'returned' | 'partially_returned';
  paymentStatus?: 'paid' | 'unpaid' | 'partially_paid' | 'refunded';
  tokenNo?: string;
  shiftType?: 'morning' | 'evening' | 'night';
  returnedAmount?: number;
  returnHistory?: Array<{
    returnId: string;
    returnNo: string;
    returnedAt: string;
    refundAmount: number;
    refundMethod: 'cash' | 'credit_adjust';
    reason: string;
    processedBy: string;
    items: Array<{
      productId: string;
      productName: string;
      batchNo: string;
      qty: number;
      refundAmount: number;
      condition: string;
    }>;
  }>;
  discountAdjustments?: Array<{
    adjustedAt: string;
    oldDiscount: number;
    newDiscount: number;
    difference: number;
    reason: string;
    adjustedBy: string;
  }>;
}



export interface SalesReturn {
  id: string;
  returnNo: string;
  originalInvoiceNo: string;
  customerName: string;
  returnDate: string;
  totalRefund: number;
  refundMethod: 'cash' | 'credit_adjust';
  reasonCategory: string;
  reasonNotes?: string;
  items: {
    batchId?: string;
    productId: string;
    productName: string;
    batchNo: string;
    qty: number;
    unitType?: 'pack' | 'strip' | 'tablet';
    packSize?: number;
    refundAmount: number;
    condition: 'good' | 'damaged' | 'expired' | 'wrong';
  }[];
}

export interface Expense {
  id: string;
  category: string;
  amount: number;
  spentOn: string;
  note: string;
  recordedBy: string;
  agencyId?: string;
  agencyName?: string;
}

export interface Employee {
  id: string;
  name: string;
  phone: string;
  cnic?: string;
  photo?: string;
  username?: string;
  password?: string; // LEGACY (pre-Round 12): migrated to passwordHash on read; never written
  passwordHash?: string; // Round 12: salted password hash — syncs to cloud (backend keeps *Hash fields)
  role: 'Chief Pharmacist' | 'Dispenser' | 'Counter Sales' | 'Manager' | 'Order Booker / Salesman' | 'Cook / Peon / Office Boy' | 'Security Guard' | 'Delivery Rider' | 'Accountant' | string;
  counterNo?: string;
  counterId?: string;
  partnerType?: 'Lead Partner' | 'Partner' | 'Staff Cashier' | 'Pharmacist' | 'Sales Rep / Booker';
  shiftStatus?: 'on_duty' | 'off_duty' | 'on_break';
  salary: number;
  salaryType?: 'monthly' | 'daily' | 'fixed';
  canLogin?: boolean;
  mustChangePassword?: boolean; // Round 7: one-time password must be changed at first login
  pinHash?: string; // Round 7 Phase 3: hashed 4-digit cashier PIN for PIN-pad login (never plaintext)
  address?: string;
  emergencyPhone?: string;
  monthlySalesTarget?: number;
  commissionPercent?: number;
  cashHandoverSettled?: number;
  cashHandoverPending?: number;
  joinDate: string;
  isActive: boolean;
  agencyId?: string;
  agencyName?: string;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string;
  status: 'present' | 'absent' | 'leave' | 'late';
  checkIn?: string;
}

export interface PayrollSlip {
  id: string;
  employeeId: string;
  employeeName: string;
  month: string;
  basicSalary: number;
  bonus: number;
  deduction: number;
  advanceDeduction: number;
  netPaid: number;
  paidOn: string;
  paymentMode: string;
}

export interface PricingRule {
  id: string;
  customerType: CustomerType;
  title: string;
  mode: 'mrp_minus_disc' | 'cost_plus_margin' | 'fixed';
  value: number;
  minQty: number;
  description: string;
  agencyId?: string;
  agencyName?: string;
}

export interface ThermalSlipConfig {
  slipTitle: string;                    // e.g. "Purchase Slip", "Tax Invoice", "Cash Memo"
  pharmacyName: string;                 // e.g. "Life Pharmacy"
  taglineOrSubtitle?: string;           // e.g. "Healthcare & Surgical"
  address: string;                      // e.g. "Airport Road Quetta"
  phone: string;                        // e.g. "081-2820000"
  posNumber: string;                    // e.g. "POS-01"
  ntn: string;                          // e.g. "5298899-7"
  strn: string;                         // e.g. "3277876123456"
  drugLicenseNo: string;                // e.g. "BLN-QTA-R/W-2024/9912"
  
  // FBR Digital POS Integration
  enableFbrIntegration: boolean;        // Show FBR digital invoice number & TaxAsaan QR
  fbrPosId: string;                     // e.g. "POS-01"
  fbrServicesFee: number;               // Standard FBR Fee: e.g. 1
  enableFbrQrCode: boolean;             // Toggle FBR verification QR code
  fbrQrPayloadType: 'url' | 'fiscal_string'; // FBR verification URL or raw string
  fbrNoticeText: string;                // "Verify this invoice through FBR TaxAsaan Mobile App or SMS at 9966 and win exciting prizes in draw"
  
  // Table Columns Visibility
  showBatchNo: boolean;                 // Show/hide Batch number
  showExpiryDate: boolean;              // Show/hide Expiry date
  showRackLocation: boolean;            // Show/hide Rack / Shelf location (e.g. Shelf A-1)
  showDiscountCol: boolean;             // Show/hide Discount column
  showSalesTaxCol: boolean;             // Show/hide S.Tax % column
  showGrossTotalRow: boolean;           // Show/hide Gross Total summary line
  showPaidAndChange?: boolean;          // Show/hide Paid Amount & Change Return (Customer cash tendered)

  // Footer & Return Policy Notes
  urduNoteHeading: string;              // e.g. "نوٹ:"
  urduNoteLine1: string;                // e.g. "تبدیلی یا واپسی کے لیے بل اور اصل پیکنگ لازمی ہے۔"
  urduNoteLine2: string;                // e.g. "فریج والی دوائی تبدیل یا واپس نہیں ہوگی۔"
  urduNoteLine3?: string;               // e.g. "کٹے ہوئے پتے یا کھلی شربت واپس نہیں ہوگی۔"
  englishNoteHeading?: string;          // e.g. "Notice / Return Policy:"
  englishNoteLine1?: string;            // e.g. "Sold medicines may be exchanged within 7 days with valid receipt."
  englishNoteLine2?: string;            // e.g. "Refrigerated items and loose medicines are strictly non-returnable."
  englishNote: string;                  // e.g. "Thank you for your visit"
  
  // Software Branding & Footer
  softwareBrandingLine1: string;        // e.g. "Candela Retail Solution by LumenSoft" or "Pharmigo Cloud ERP"
  softwareBrandingLine2: string;        // e.g. "<www.pharmigo.pk>"

  // Slip Width & Styling
  slipWidth: '80mm' | '88mm' | '58mm';
  fontSize: 'small' | 'medium' | 'large';
}

export interface A4MemoConfig {
  memoTitle: string;                    // e.g. "AGENCY CASH MEMO / DELIVERY CHALLAN"
  subTitle?: string;                    // e.g. "Wholesale & Distribution Division"
  showWatermark: boolean;               // Show "PHARMIGO" low-opacity watermark
  watermarkText: string;                // e.g. "PHARMIGO"
  showDrugLicense: boolean;             // Show DL No on header
  drugLicenseNo?: string;               // e.g. "DL-QTA-2024-998"
  showWarrantyAct: boolean;             // Drug Act 1976 Form 2-A box
  warrantyActText: string;              // Warranty statement
  showBankDetails: boolean;             // Bank account info for payments
  bankDetails: {
    bankName: string;
    accountTitle: string;
    accountNo: string;
    iban: string;
  };
  showSignatures: boolean;              // Signature boxes at bottom
  preparedByLabel: string;              // e.g. "Prepared By (Booker)"
  checkedByLabel: string;               // e.g. "Checked By (Pharmacist)"
  receivedByLabel: string;              // e.g. "Customer Signature & Stamp"
  showCustomerBalance: boolean;         // Outstanding khata balance row
  showBatchNo: boolean;                 // Column toggle
  showExpiryDate: boolean;              // Column toggle
  showPackSize: boolean;                // Column toggle
  showTpRate: boolean;                  // Column toggle: TP% / Trade Price
  showMrp: boolean;                     // Column toggle: MRP
  showDiscountCol: boolean;             // Column toggle: Dis%
  showTaxCol: boolean;                  // Column toggle: Tax%
  termsHeading: string;                 // e.g. "Terms & Conditions (شرائط و ضوابط):"
  termsNotes: string[];                 // List of terms
  paperSize: 'a4' | 'a5' | 'letter';    // Paper format
}

export interface PosTableConfig {
  // Retail (or shared default) configurations
  showTpColumn: boolean;               // Show/Hide TP Rate / TP % column in billing cart table
  showDiscountColumn: boolean;         // Show/Hide Discount % column in billing cart table
  showBatchColumn: boolean;            // Show/Hide Batch number column
  showUnitColumn: boolean;             // Show/Hide Unit type (Pack/Strip/Tablet)
  showShelfLocation: boolean;          // Show/Hide Rack/Shelf badge
  showPurchasePriceColumn?: boolean;   // Show/Hide Purchase Price (Cost / خریداری قیمت) with Eye Peek icon in POS
  maxDiscountAllowedPercent: number;   // Maximum discount cap that counter/partner cashiers can enter (e.g. 5% or 10%)
  autoFillPaidAmountRetail: boolean;   // Auto-fill paid amount in retail store mode (defaults to true)

  // Wholesale & Agency Booking Specific
  wholesaleShowTpColumn?: boolean;             // Wholesale TP Rate / TP % column
  wholesaleShowDiscountColumn?: boolean;       // Wholesale Discount % column
  wholesaleShowBatchColumn?: boolean;          // Wholesale Batch column
  wholesaleShowUnitColumn?: boolean;           // Wholesale Unit column
  wholesaleShowShelfLocation?: boolean;        // Wholesale Rack/Shelf badge
  wholesaleShowPurchasePriceColumn?: boolean;  // Wholesale Show Purchase Price (Cost / خریداری قیمت) with Eye Peek icon
  wholesaleMaxDiscountAllowedPercent?: number; // Wholesale Max discount cap
  wholesaleEnableBonusScheme?: boolean;        // Master switch: Enable Free Bonus Scheme (10+1 etc.) in Wholesale / Agency
  wholesaleShowBonusColumn?: boolean;          // Show / Hide Bonus column in cart table
  autoFillPaidAmountWholesale: boolean;        // Auto-fill / refill paid amount in wholesale agency mode
}

export interface VoucherConfig {
  voucherType: 'salary' | 'supplier' | 'expense' | 'general';
  titleEn: string;                     // e.g. "CASH PAYMENT / SALARY VOUCHER"
  titleUr: string;                     // e.g. "تنخواہ و کیش ادائیگی واؤچر"
  organizationName: string;            // e.g. "PHARMIGO PHARMACEUTICALS & HEALTHCARE"
  organizationSubtitle: string;        // e.g. "Authorized Franchise Network • Distribution & Retail"
  address: string;                     // e.g. "Main Jinnah Road, Quetta"
  phone: string;                       // e.g. "+92 300 1234567"
  ntn?: string;                        // e.g. "NTN: 8912301-4"
  paperFormat: 'a4' | 'a5' | '80mm_thermal';
  showUrduDeclaration: boolean;
  urduDeclarationText: string;         // e.g. "مذکورہ بالا رقم میں نے نقد/بینک ٹرانسفر کے ذریعے مکمل وصول پائی اور اب کوئی بقایا نہیں۔"
  preparedByTitle: string;             // e.g. "Prepared By (تیار کنندہ)"
  checkedByTitle: string;              // e.g. "Accountant / Auditor (پڑتال کنندہ)"
  approvedByTitle: string;             // e.g. "Manager / Partner (منظور کنندہ)"
  receivedByTitle: string;             // e.g. "Payee Signature (وصول کنندہ کے دستخط)"
  watermarkText?: string;              // e.g. "PAID / ادا شدہ"
}

export interface StoreSettings {
  agencyId?: string;
  brandName?: string;
  businessName: string;
  businessSubtitle?: string;
  tagline?: string;
  loginHeroImage?: string;
  // Store logo (Settings → Branding). Data URL (downscaled ≤1024px);
  // rides settings persistence + cloud sync. Empty = text branding.
  logoDataUrl?: string;
  logoScale?: number; // 50–200 (%), default 100
  logoPosition?: 'left' | 'center';
  // Slip header (top of POS billing slip — thermal + A4). Owner picks
  // what sits at the top: store logo, brand-name text, both, or a
  // custom header image (separate from the store logo). All fields
  // ride settings persistence + cloud sync like the logo fields.
  slipHeaderMode?: 'logo' | 'brand' | 'logo_name' | 'custom_image';
  slipHeaderImageDataUrl?: string;   // custom slip-header image (downscaled ≤1024px)
  slipHeaderImageScale?: number;     // 50–200 (%), default 100
  slipBrandName?: string;            // brand-name text for the slip top (fallback: businessName)
  slipBrandNameScale?: number;       // 100–300 (%), default 100
  slipBrandNameBold?: boolean;       // default true (extra-bold brand name)
  slipHeaderAlign?: 'left' | 'center'; // default: logoPosition, else center
  // Sidebar background (Settings → Branding). Owner picks what sits
  // behind the glass sidebar: the default Awais mortar/herbs art, a
  // custom uploaded image, the store logo (large, subtle), the brand
  // name as a watermark, or plain glass (no art). Visibility scales
  // the art layer opacity; the dark gradient overlay always stays so
  // nav text remains AA-readable. All fields ride settings
  // persistence + cloud sync + backup like the logo fields.
  sidebarBgMode?: 'default' | 'custom' | 'logo' | 'brand' | 'none';
  sidebarBgImageDataUrl?: string;    // custom sidebar image (downscaled ≤1024px)
  sidebarBgVisibility?: number;      // 0–100 (%), default 100
  brandTheme?: 'emerald' | 'blue' | 'purple' | 'rose' | 'amber' | 'cyan' | 'custom';
  brandCustomColor?: string;
  brandCustomColorEnd?: string;
  brandTextColor?: string;
  businessNameUr: string;
  businessNamePs?: string;
  address: string;
  phone: string;
  whatsapp?: string;
  email: string;
  ntn: string;
  strn: string;
  drugLicenseNo: string;
  act1aTerms: string;
  invoiceOtherTerms: string;
  lowStockAlert: number;
  /** Round 15 (D9): expiry alert window in days (default 90). */
  expiryAlertDays?: number;
  defaultPaymentMode: PaymentMode;
  maxDiscountAllowedPercent?: number;
  currencySymbol: string;
  currencyCode?: string;
  currencyPosition?: 'prefix' | 'suffix';
  currencyDecimalPlaces?: number;
  countryPreset?: string;
  countryPhoneCode?: string;
  taxEnabled?: boolean;
  taxName?: string;
  taxRate?: number;
  taxRegistrationNo?: string;
  dateFormat?: string;
  displayMode?: 'international' | 'bilingual' | 'urdu';
  allowNegativeStock: boolean;
  soundFxEnabled: boolean;
  enableWholesaleKhata?: boolean;
  wholesaleZeroDefaultRule?: boolean;
  printerPaperWidth?: '80mm' | '58mm' | 'a4';
  availableCounters?: string[];
  thermalSlip?: ThermalSlipConfig;
  a4Memo?: A4MemoConfig;
  defaultPrintFormat?: 'thermal' | 'a4';
  posTableConfig?: PosTableConfig;
  customerWhatsappTemplate?: string;
  doctorWhatsappTemplate?: string;
  customerSmsTemplate?: string;
  doctorSmsTemplate?: string;
  voucherConfig?: VoucherConfig;
  enableVipCommission?: boolean;
  defaultDoctorCommissionPercent?: number;
  doctorCommissionWhatsappTemplate?: string;
  enableVipCustomerLoyaltyPoints?: boolean;
  loyaltyPointsRateRs?: number;
  enableVipNearExpiryExchange?: boolean;
  // WhatsApp Cloud API alerts (Settings → WhatsApp & SMS → WhatsApp
  // Alerts card, admin-only). waAccessToken is a Meta system-user
  // token: masked in the UI, keep-on-empty on save, redacted in
  // backup exports, preserved across cloud pulls that lack it.
  waAlertsEnabled?: boolean;
  waPhoneNumberId?: string;
  waAccessToken?: string;
  waTemplateName?: string;
  waTemplateLang?: string; // default 'en_US'
  // Per-event template names (approved-templates pack defaults;
  // blank falls back to waTemplateName).
  waTplMedicineRefill?: string; // default 'medicine_refill'
  waTplOrderReady?: string; // default 'order_ready'
}

/** One WhatsApp Cloud API send attempt (message log row). */
export interface WhatsAppMessageLogEntry {
  id: string;
  at: string; // ISO timestamp
  to: string; // normalized 92XXXXXXXXXX (or raw input when invalid)
  provider: 'whatsapp-cloud';
  template: string | null; // template name, null = free-form text
  kind: 'test' | 'refill' | 'order_ready' | 'manual';
  status: 'sent' | 'failed';
  error: string | null;
  messageId: string | null;
  bodyPreview?: string;
}

export interface NarcoticLog {
  id: string;
  date: string;
  invoiceNo: string;
  prescriptionNo?: string;
  doctorName: string;
  doctorPmdc: string;
  patientName: string;
  patientCnic: string;
  patientPhone: string;
  medicineName: string;
  batchNo: string;
  quantityDispensed: number;
  dispensedBy: string;
  // Advanced controlled-register linkage (Master round). Older logs may
  // not carry these fields; reconciliation treats them as pack quantities.
  productId?: string;
  batchId?: string;
  unitType?: UnitDispenseType;
  packEquivalentQty?: number;
  source?: 'pos' | 'manual' | 'return';
  movementId?: string;
  stockBalanceAfter?: number;
  agencyId?: string;
  agencyName?: string;
  correctedAt?: string;
  correctedBy?: string;
  correctionNote?: string;
}

export type ControlledMovementType =
  | 'opening'
  | 'receipt'
  | 'dispensing'
  | 'customer_return'
  | 'return_quarantine'
  | 'supplier_return'
  | 'damage'
  | 'adjustment';

export interface ControlledMedicineMovement {
  id: string;
  date: string;
  productId: string;
  productName: string;
  batchId: string;
  batchNo: string;
  type: ControlledMovementType;
  /** Signed pack-equivalent quantity change. */
  qtyDelta: number;
  /** Ledger balance for this batch immediately after this movement. */
  balanceAfter: number;
  reference?: string;
  narcoticLogId?: string;
  invoiceNo?: string;
  patientName?: string;
  doctorName?: string;
  recordedBy: string;
  notes?: string;
  agencyId?: string;
  agencyName?: string;
}

export interface PurchaseOrderDraftLine {
  id: string;
  productId: string;
  productName: string;
  salt?: string;
  company?: string;
  packSize?: number;
  orderedQty: number;
  receivedQty: number;
  unitCost: number;
  mrp: number;
  lineTotal: number;
  currentStock: number;
  avgDailySales?: number;
  daysOfCover?: number | null;
  reorderPoint?: number;
  batchIds?: string[];
  notes?: string;
}

export type PurchaseOrderDraftStatus =
  | 'draft'
  | 'approved'
  | 'sent'
  | 'partially_received'
  | 'received'
  | 'cancelled';

export interface PurchaseOrderDraft {
  id: string;
  poNo: string;
  supplierId: string;
  supplierName: string;
  supplierPhone?: string;
  status: PurchaseOrderDraftStatus;
  source: 'reorder' | 'low_stock' | 'manual';
  lines: PurchaseOrderDraftLine[];
  totalQty: number;
  receivedQty: number;
  estimatedTotal: number;
  receivedTotal?: number;
  leadTimeDays: number;
  expectedDate?: string;
  paymentType?: 'credit' | 'cash';
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  approvedAt?: string;
  approvedBy?: string;
  sentAt?: string;
  receivedAt?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  agencyId?: string;
  agencyName?: string;
  statusHistory?: Array<{
    status: PurchaseOrderDraftStatus;
    at: string;
    by: string;
    note?: string;
  }>;
}

export type RefillReminderStatus = 'pending' | 'contacted' | 'snoozed' | 'dismissed' | 'completed';

export interface RefillReminderState {
  id: string;
  customerId: string;
  productId: string;
  status: RefillReminderStatus;
  /** Purchase cycle this state belongs to; a newer purchase resets it. */
  lastPurchaseDate: string;
  lastInvoiceNo?: string;
  snoozeUntil?: string;
  note?: string;
  updatedBy: string;
  updatedAt: string;
  agencyId?: string;
}

export type ProfitShareModel = 'equal' | 'equity_percent' | 'medicine_margin';
export type PartnerRoleType = 'operating_branch' | 'silent_investor' | 'medicine_line_distributor';

export interface AgencyBranch {
  id: string;
  name: string;
  code: string;
  partnerName: string;
  phone: string;
  partnerCnic?: string;
  city: string;                       // e.g. Quetta, Karachi, Lahore, Islamabad
  address: string;
  color: string;
  partnerRoleType: PartnerRoleType;   // Operating branch vs silent investor vs medicine line distributor
  initialInvestment: number;          // Total payment / capital invested by partner in PKR
  profitShareModel: ProfitShareModel; // 'equal' | 'equity_percent' | 'medicine_margin'
  equityPercent?: number;             // Partnership % if equity_percent model
  marginPercent?: number;             // Medicine sales margin % if medicine_margin model
  commissionRate?: number;
  username?: string;                  // Dedicated login username for this partner
  password?: string;                  // LEGACY (pre-Round 12): migrated to passwordHash on read
  passwordHash?: string;              // Round 12: salted login password hash (syncs to cloud)
  mustChangePassword?: boolean;       // Round 7: change at first login
  counters?: string[];                // Counters active at this branch (e.g. ['Counter 1', 'Counter 2'])
  status?: 'active' | 'suspended' | 'pending';
  dateJoined?: string;
  bankName?: string;
  accountTitle?: string;
  accountNo?: string;
  iban?: string;
  notes?: string;
  branchType?: 'retail_pharmacy' | 'wholesale_agency' | 'hybrid';
  defaultWalkinDiscount?: number;
}

export interface AgencyOrderItem {
  productId: string;
  productName: string;
  genericName?: string;
  category?: string;
  packSize: number;
  qty: number;
  unitPrice: number; // Final discounted TP price
  tpPrice?: number;   // Base Trade Price
  tpPercent?: number; // TP % margin off MRP (e.g. 15%)
  mrp?: number;       // Retail MRP
  discountPercent?: number; // Discount % applied on TP
  lineTotal: number;
}

export interface AgencyOrder {
  id: string;
  orderNo: string;
  orderDate: string;
  bookerId: string;
  bookerName: string;
  doctorName?: string;
  doctorClinic?: string;
  customerId?: string;
  pharmacyName: string;
  pharmacyPhone: string;
  pharmacyAddress: string;
  items: AgencyOrderItem[];
  totalAmount: number;
  status: 'pending' | 'approved' | 'dispatched' | 'delivered' | 'cancelled';
  paymentStatus: 'pending' | 'partially_paid' | 'paid';
  amountCollected?: number;    // Cash amount collected by Booker from customer
  dueAmount?: number;          // Remaining balance owed by customer (totalAmount - amountCollected)
  settledWithPartner?: boolean; // Has Partner confirmed receipt of amount collected by Booker?
  settledAmount?: number;       // Cash handed over to Partner into Branch Till
  settledAt?: string;           // Timestamp when Partner verified handover
  settledByPartnerName?: string;
  agencyId?: string;
  agencyName?: string;
  notes?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  cancelledBy?: string;
}

export interface AgencyNotification {
  id: string;
  agencyId: string;
  agencyName?: string;
  title: string;
  message: string;
  type: 'order_booked' | 'cash_deposit' | 'stock_alert' | 'general' | 'counter_bill_generated' | 'stock_indent_placed' | 'stock_dispatched' | 'stock_received';
  orderId?: string;
  orderNo?: string;
  indentId?: string;
  indentNo?: string;
  biltyNo?: string;
  carrierName?: string;
  amount?: number;
  bookerName?: string;
  pharmacyName?: string;
  tokenNo?: string;
  counterName?: string;
  counterNo?: string;
  customerName?: string;
  invoiceId?: string;
  timestamp: string;
  read: boolean;
}

export interface BranchCounter {
  id: string;
  name: string; // e.g. "Counter 1 (Main Cashier)", "Counter 2 (Rx Dispensing)"
  code: string; // e.g. "C-01", "C-02"
  agencyId: string;
  agencyName?: string;
  assignedStaffId?: string;
  assignedStaffName?: string;
  assignedStaffCnic?: string;
  assignedStaffPhoto?: string;
  openingCash: number;
  totalCollected?: number;
  totalSubmitted?: number;
  closingCash?: number;
  status: 'active' | 'closed' | 'break';
  notes?: string;
}

export interface CashSubmission {
  id: string;
  submissionNo: string;
  agencyId: string;
  agencyName?: string;
  counterId: string;
  counterName: string;
  cashierId: string;
  cashierName: string;
  cashierCnic?: string;
  cashierPhoto?: string;
  amount: number;
  receivedBy: string; // Branch Manager / Partner Name
  timestamp: string;
  status: 'verified' | 'pending';
  notes?: string;
}

export interface PartnerDeposit {
  id: string;
  depositNo: string; // e.g. "DEP-260909-01"
  agencyId: string;
  agencyName: string;
  partnerName: string;
  amount: number;
  paymentMethod: 'bank_transfer' | 'cash_deposit' | 'online_portal';
  bankName?: string;
  accountNo?: string;
  transactionRef?: string; // Slip # / Cheque # / Trx ID
  depositDate: string; // ISO string
  submittedAt?: string;
  status: 'received' | 'verified' | 'pending';
  verifiedBy?: string; // e.g. "Super Admin"
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  notes?: string;
}

export interface SalaryPayment {
  id: string;
  voucherNo: string; // e.g. "SAL-2609-001"
  employeeId: string;
  employeeName: string;
  employeeCnic?: string;
  employeeRole: string;
  agencyId: string;
  agencyName?: string;
  month: string; // e.g. "September 2026"
  baseSalary: number;
  commissionAmount?: number;
  bonus?: number;
  deductions?: number;
  netPaid: number;
  paymentMethod: 'cash' | 'bank_transfer';
  paidAt: string;
  paidBy: string; // Partner Name or Admin
  notes?: string;
}

export interface BookerSettlementRecord {
  id: string;
  settlementNo: string; // e.g. "BSET-260914-01"
  agencyId: string;
  agencyName: string;
  bookerId: string;
  bookerName: string;
  amount: number;
  paymentMethod: 'cash' | 'bank_transfer' | 'easypaisa';
  date: string; // ISO string
  receivedByPartnerId?: string;
  receivedByPartnerName: string;
  counterNo?: string;
  transactionRef?: string;
  note?: string;
  status: 'received' | 'verified';
}

export interface BookerFinancialProfile {
  bookerId: string;
  bookerName: string;
  bookerPhone?: string;
  bookerCnic?: string;
  agencyId: string;
  agencyName: string;
  monthlyTarget: number;
  assignedClientsCount: number;
  totalOrdersCount: number;
  totalOrdersValue: number;
  marketOutstandingDue: number; // Uncollected balances at client medical stores
  totalCollectedFromMarket: number; // Total cash collected by booker
  totalSettledWithBranch: number; // Cash handed over to branch partner till
  cashInHandPending: number; // Net cash currently held in booker's hand
  lastSettlementDate?: string;
  cancelledOrdersCount?: number;
  cancelledOrdersValue?: number;
  pendingOrdersCount?: number;
  dispatchedOrdersCount?: number;
  deliveredOrdersCount?: number;
}

export interface StockIndentItem {
  productId: string;
  productName: string;
  salt?: string;
  packSize?: string;
  category?: string;
  requestedQty: number; // packs requested by branch partner
  approvedQty?: number; // packs approved by central warehouse
  dispatchedQty?: number; // packs dispatched by central warehouse
  receivedQty?: number; // packs physically received & verified by partner
  unitTp: number; // Trade Price
  mrp: number; // Retail MRP
  totalAmount: number; // requestedQty * unitTp
  batchId?: string;
  batchNo?: string; // batch assigned upon dispatch
  expiryDate?: string;
  shelfLocation?: string; // branch rack / shelf location
  notes?: string;
}

export interface StockIndentOrder {
  id: string;
  indentNo: string; // e.g. "IND-260914-001"
  agencyId: string;
  agencyName: string;
  agencyCity?: string;
  requestedBy: string;
  requestedDate: string; // ISO string
  urgency: 'normal' | 'urgent' | 'emergency';
  status: 'pending' | 'approved' | 'dispatched' | 'received' | 'rejected';
  items: StockIndentItem[];
  totalItems: number;
  totalPacks: number;
  totalEstimatedAmount: number;
  partnerNotes?: string;

  // Central HQ Dispatch Details
  processedBy?: string;
  processedDate?: string;
  dispatchedDate?: string;
  carrierName?: string; // e.g. "TCS Cargo", "Daewoo Express", "Private Supply Van #3"
  trackingOrBiltyNo?: string; // e.g. "BLT-98124"
  driverName?: string;
  driverPhone?: string;
  vehicleNo?: string;
  dispatchNotes?: string;

  // Branch Inward Verification Details
  receivedDate?: string;
  receivedBy?: string;
  receivingNotes?: string;
}

export interface SupplierDebitNoteItem {
  batchId: string;
  productId: string;
  productName: string;
  batchNo: string;
  expiryDate: string;
  daysRemaining: number;
  returnQty: number;
  tp: number;
  purchaseRate: number;
  lineTotal: number;
  reason: 'near_expiry' | 'expired' | 'damaged' | 'batch_recall';
}

export interface SupplierDebitNote {
  id: string;
  debitNoteNo: string;
  supplierId: string;
  supplierName: string;
  supplierPhone?: string;
  date: string;
  items: SupplierDebitNoteItem[];
  totalQty: number;
  totalClaimAmount: number;
  status: 'draft' | 'dispatched_to_distributor' | 'credit_received' | 'cash_refunded' | 'rejected';
  distributorCreditMemoNo?: string;
  notes?: string;
  createdByName?: string;
  // Advanced expiry-claim workflow (Master round). workflowVersion 2
  // notes reserve stock as drafts and deduct only on dispatch; legacy
  // notes (no version) deducted stock at creation time.
  workflowVersion?: 2;
  stockDeducted?: boolean;
  creditApplied?: boolean;
  cashRefundAmount?: number;
  cashRefundReference?: string;
  dispatchedAt?: string;
  dispatchedBy?: string;
  settledAt?: string;
  settledBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  agencyId?: string;
  agencyName?: string;
  statusHistory?: Array<{
    status: SupplierDebitNote['status'];
    at: string;
    by: string;
    note?: string;
  }>;
}

export interface WantBookItem {
  id: string;
  medicineName: string;
  formulaOrStrength?: string;
  companyOrDistributor?: string;
  customerName?: string;
  customerPhone?: string;
  prescribingDoctor?: string;
  requestedQty: number;
  urgency: 'routine' | 'urgent' | 'life_saving';
  recordedAt: string;
  status: 'pending' | 'ordered' | 'received_in_stock' | 'cancelled';
  orderNotes?: string;
}

export interface ClinicalDrugInteractionRule {
  id: string;
  primaryDrug: string;
  interactingDrug: string;
  severity: 'contraindicated' | 'major' | 'moderate';
  clinicalRiskEn: string;
  clinicalRiskUr: string;
  recommendation: string;
}


