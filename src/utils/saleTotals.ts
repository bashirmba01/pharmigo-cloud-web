// Single source of truth for sale money totals.
//
// Live defect (2026-12-20): POS cart showed Net Payable Rs 62.70
// (66 − 3.30 discount) while the recorded sale/receipt was Rs 63.70 —
// the FBR services fee was added only inside db.createSale, after the
// cashier had already collected against the fee-less cart total, and
// the receipt hid the discount. Every surface (cart display, checkout
// validation, token, settlement, sale record, receipt) must derive
// its total from computeSaleTotals so cart == receipt == record:
//
//   total = subtotal − discount + tax + FBR fee
import { roundMoney } from './currency.ts';

export interface SaleTotalsInput {
  subtotal: number;
  discountAmount?: number;
  taxEnabled?: boolean;
  taxRate?: number;
  /** Precomputed tax (settlement/token paths carry a stored tax). */
  taxAmount?: number;
  fbrFee?: number;
}

export interface SaleTotals {
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  fbrFee: number;
  totalAmount: number;
}

/** FBR services fee that applies to a sale under these settings (0 when off). */
export function fbrFeeForSettings(settings: {
  thermalSlip?: { enableFbrIntegration?: boolean; fbrServicesFee?: number } | null;
} | null | undefined): number {
  const cfg = settings?.thermalSlip;
  if (!cfg?.enableFbrIntegration) return 0;
  return roundMoney(Math.max(0, Number(cfg.fbrServicesFee) || 0));
}

export function computeSaleTotals(input: SaleTotalsInput): SaleTotals {
  const subtotal = roundMoney(Math.max(0, input.subtotal || 0));
  const discountAmount = roundMoney(Math.min(subtotal, Math.max(0, input.discountAmount || 0)));
  const taxable = roundMoney(Math.max(0, subtotal - discountAmount));
  const taxAmount = input.taxAmount !== undefined
    ? roundMoney(Math.max(0, input.taxAmount || 0))
    : input.taxEnabled
      ? roundMoney(taxable * Math.min(100, Math.max(0, input.taxRate || 0)) / 100)
      : 0;
  const fbrFee = roundMoney(Math.max(0, input.fbrFee || 0));
  const totalAmount = roundMoney(Math.max(0, taxable + taxAmount + fbrFee));
  return { subtotal, discountAmount, taxAmount, fbrFee, totalAmount };
}

export interface ReceiptTotals {
  /** Gross value of the (net-of-returns) lines before any discount. */
  subtotal: number;
  /** Line discounts + invoice discount, so the lines foot. */
  discountAmount: number;
  taxAmount: number;
  fbrFee: number;
  totalAmount: number;
  /** True when subtotal − discount + tax + fee === totalAmount (±1 paisa). */
  foots: boolean;
}

interface ReceiptInvoiceLike {
  items?: Array<{ quantity?: number; returnedQty?: number; unitPrice?: number; discountPercent?: number }>;
  subtotal?: number;
  discountAmount?: number;
  taxAmount?: number;
  fbrFee?: number;
  totalAmount?: number;
  returnedAmount?: number;
}

/**
 * Totals block for receipts (thermal, A4, on-screen cash memo). Uses
 * stored sale fields; when they do not foot (legacy invoices whose
 * discount was never stored, e.g. printed "Product Disc. Rs 0.00"
 * against a discounted total), the discount is derived from the
 * stored total so the printed lines always agree:
 *   Subtotal − Discount + Tax + FBR fee = Total.
 */
export function receiptTotals(invoice: ReceiptInvoiceLike): ReceiptTotals {
  const items = invoice.items || [];
  const netQty = (it: NonNullable<ReceiptInvoiceLike['items']>[number]) =>
    Math.max(0, (it.quantity || 0) - (it.returnedQty || 0));
  const hasReturns = items.some(it => (it.returnedQty || 0) > 0);

  const grossLines = items.length > 0
    ? roundMoney(items.reduce((sum, it) => sum + netQty(it) * (it.unitPrice || 0), 0))
    : roundMoney(invoice.subtotal || 0);
  const lineDiscount = roundMoney(items.reduce(
    (sum, it) => sum + (it.discountPercent ? netQty(it) * (it.unitPrice || 0) * it.discountPercent / 100 : 0), 0));
  const taxAmount = roundMoney(Math.max(0, invoice.taxAmount || 0));
  const fbrFee = roundMoney(Math.max(0, invoice.fbrFee || 0));
  const totalAmount = roundMoney(Math.max(0, invoice.totalAmount || 0));

  let discountAmount = roundMoney(lineDiscount + Math.max(0, invoice.discountAmount || 0));
  const footsWith = (disc: number) =>
    Math.abs(roundMoney(grossLines - disc + taxAmount + fbrFee) - totalAmount) <= 0.01;

  if (!footsWith(discountAmount) && !hasReturns) {
    // Derive the discount the stored total implies (covers legacy
    // invoices recorded before discountAmount was persisted).
    const derived = roundMoney(grossLines + taxAmount + fbrFee - totalAmount);
    if (derived >= 0 && footsWith(derived)) discountAmount = derived;
  }

  return {
    subtotal: grossLines,
    discountAmount,
    taxAmount,
    fbrFee,
    totalAmount,
    foots: footsWith(discountAmount),
  };
}
