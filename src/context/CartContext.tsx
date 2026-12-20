import React, { createContext, useContext, useState, useEffect } from 'react';
import { CartItem, Customer, MedicineBatch, Product, UnitDispenseType, HoldCart, WALK_IN_CUSTOMER } from '../types/pharmacy.ts';
import { db } from '../services/db.ts';
import { sound } from '../services/soundService.ts';
import {
  isBatchExpired, pickSellableBatchFEFO, findExpiredCartLines,
  expiredBlockedMessage, type BlockedCartLine
} from '../utils/fefo.ts';
import { roundMoney, clampDiscountPercent } from '../utils/currency.ts';
import { computeSaleTotals, fbrFeeForSettings } from '../utils/saleTotals.ts';

interface CartContextType {
  items: CartItem[];
  customer: Customer;
  setCustomer: (cust: Customer) => void;
  doctorName: string;
  setDoctorName: (doc: string) => void;
  doctorPhone: string;
  setDoctorPhone: (phone: string) => void;
  patientCnic: string;
  setPatientCnic: (cnic: string) => void;
  discountPercent: number;
  setDiscountPercent: (disc: number) => void;
  manualDiscountRs: number;
  setManualDiscountRs: (disc: number) => void;
  privacyMode: boolean;
  togglePrivacyMode: () => void;
  
  // Cart Actions
  billingMode: 'agency' | 'retail';
  setBillingMode: (mode: 'agency' | 'retail') => void;
  addToCart: (product: Product, chosenBatch?: MedicineBatch, unit?: UnitDispenseType, qty?: number) => { success: boolean; error?: string; batchId?: string };
  removeFromCart: (batchId: string) => void;
  updateQuantity: (batchId: string, qty: number) => void;
  updateBonusQuantity: (batchId: string, bonusQty: number) => void;
  updateCartItem: (batchId: string, updates: { quantity?: number; bonusQty?: number; unitPrice?: number; discountPercent?: number; tp?: number; tpPercent?: number }) => void;
  changeUnitType: (batchId: string, unit: UnitDispenseType) => void;
  clearCart: () => void;
  // Round 11 expiry guard surface
  cartError: string | null;
  clearCartError: () => void;
  validateCartExpiry: () => BlockedCartLine[];
  removeExpiredLines: () => void;
  
  // Multi-Basket Hold & Resume
  heldCarts: HoldCart[];
  holdCurrentCart: (note?: string) => void;
  resumeHeldCart: (cartId: string) => void;
  deleteHeldCart: (cartId: string) => void;

  // Calculated totals
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  // Fee/tax-inclusive payable (cart == receipt == recorded sale).
  taxAmount: number;
  fbrFee: number;
  payableTotal: number;
  isNarcoticPresent: boolean;
  totalItemsCount: number;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<CartItem[]>([]);
  const [customers] = useState<Customer[]>(() => db.getCustomers());
  const [customer, setCustomerState] = useState<Customer>(() => {
    const list = db.getCustomers();
    const found = list.find(c => c.id === 'c1');
    return found || WALK_IN_CUSTOMER;
  });

  const [doctorName, setDoctorName] = useState<string>('');
  const [doctorPhone, setDoctorPhone] = useState<string>('');
  const [patientCnic, setPatientCnic] = useState<string>('');
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [billingMode, setBillingModeState] = useState<'agency' | 'retail'>('retail');
  const [manualDiscountRs, setManualDiscountRs] = useState<number>(0);
  const [cartError, setCartError] = useState<string | null>(null);
  const [heldCarts, setHeldCarts] = useState<HoldCart[]>(() => db.getHeldCarts());
  const [privacyMode, setPrivacyMode] = useState<boolean>(() => {
    return localStorage.getItem('pharmigo_privacy_mode') === 'true';
  });

  const togglePrivacyMode = () => {
    setPrivacyMode(prev => {
      const next = !prev;
      localStorage.setItem('pharmigo_privacy_mode', String(next));
      return next;
    });
  };

    // Unit price calculation helper
  const calculateUnitPrice = (productPrice: number, packSize: number, unit: UnitDispenseType): number => {
    if (unit === 'pack') return productPrice;
    if (unit === 'strip') {
      const stripsPerPack = Math.max(1, Math.round(packSize / 10));
      return Math.round((productPrice / stripsPerPack) * 100) / 100;
    }
    // single tablet / unit
    return Math.round((productPrice / Math.max(1, packSize)) * 100) / 100;
  };

  const toPackUnits = (qty: number, unit: UnitDispenseType, packSize: number): number => {
    if (unit === 'strip') return qty / Math.max(1, Math.round((packSize || 10) / 10));
    if (unit === 'tablet') return qty / Math.max(1, packSize || 1);
    return qty;
  };

  const lineKeyOf = (item: CartItem) => item.id || `${item.batchId}|${item.unitType}`;
  const findLineIndex = (list: CartItem[], key: string) => {
    const byId = list.findIndex(i => i.id === key);
    if (byId >= 0) return byId;
    return list.findIndex(i => i.batchId === key);
  };

  const computeLinePricing = (
    product: Product,
    batch: MedicineBatch,
    unit: UnitDispenseType,
    cumulativePacks: number,
    cust: Customer
  ): { unitPrice: number; discPct: number; hasRule: boolean } => {
    const settings = db.getSettings(batch.agencyId);
    const cap = settings.maxDiscountAllowedPercent ?? 5;
    const retailUnitPrice = calculateUnitPrice(batch.salePrice || product.salePrice, product.packSize, unit);
    const wholesaleBasePrice = roundMoney(batch.tp || product.tp || product.salePrice * 0.85);
    const useTpRate = billingMode === 'agency'
      ? settings.posTableConfig?.wholesaleShowTpColumn !== false
      : settings.posTableConfig?.showTpColumn === true;
    let unitPrice = unit === 'pack' && useTpRate ? wholesaleBasePrice : retailUnitPrice;
    let discPct = clampDiscountPercent(cust.customDiscountPercent || 0, cap).percent;
    const custTier = (cust.type || (billingMode === 'agency' ? 'distributor' : 'retail')).toLowerCase();
    const activeAgency = batch.agencyId || settings.agencyId || 'central';
    const matchingRule = db.getPricingRules().find(r => {
      const rType = (r.customerType || '').toLowerCase();
      const branchOk = !r.agencyId || r.agencyId === activeAgency || r.agencyId === 'central';
      const matchesTier = rType === custTier ||
        ((custTier === 'walkin' || custTier === 'retail') && (rType.includes('walk') || rType.includes('retail'))) ||
        ((billingMode === 'agency' || custTier === 'distributor' || custTier === 'wholesaler') && (rType.includes('wholesale') || rType.includes('distributor'))) ||
        (custTier === 'doctor' && rType.includes('doctor')) ||
        ((custTier === 'clinic' || custTier === 'hospital') && (rType.includes('hospital') || rType.includes('clinic')));
      return branchOk && matchesTier && cumulativePacks + 1e-9 >= Math.max(1, r.minQty || 1);
    });
    if (matchingRule) {
      if (matchingRule.mode === 'mrp_minus_disc') {
        const ruleDisc = clampDiscountPercent(matchingRule.value || 0, cap).percent;
        // Better-of: the customer never loses their own discount to a rule,
        // and the rule is judged against MRP, not the already-discounted sale price.
        const mrpUnit = calculateUnitPrice(batch.mrp || product.mrp || product.salePrice, product.packSize, unit);
        const rulePrice = roundMoney(mrpUnit * (1 - ruleDisc / 100));
        const customPrice = roundMoney(retailUnitPrice * (1 - discPct / 100));
        if (rulePrice < customPrice) {
          unitPrice = mrpUnit;
          discPct = ruleDisc;
        }
      } else if (matchingRule.mode === 'cost_plus_margin') {
        const costPack = roundMoney(batch.purchaseRate ?? batch.tp ?? product.tp ?? wholesaleBasePrice);
        const costUnit = calculateUnitPrice(costPack, product.packSize, unit);
        unitPrice = roundMoney(costUnit * (1 + Math.min(100, Math.max(0, matchingRule.value || 0)) / 100));
        discPct = 0;
      } else if (matchingRule.mode === 'fixed' && matchingRule.value > 0) {
        unitPrice = calculateUnitPrice(matchingRule.value, product.packSize, unit);
        discPct = 0;
      }
      return { unitPrice: Math.max(0, roundMoney(unitPrice)), discPct, hasRule: true };
    }
    return { unitPrice: Math.max(0, roundMoney(unitPrice)), discPct, hasRule: false };
  };

  const repriceItemsForCustomer = (cust: Customer, sourceItems: CartItem[]): CartItem[] => {
    const cumulativeByBatch = new Map<string, number>();
    return sourceItems.map(item => {
      const product = db.getProducts().find(pr => pr.id === item.productId);
      const batch = db.getBatchById(item.batchId);
      if (!product || !batch) return item;
      const packs = toPackUnits(item.quantity + (item.bonusQty || 0), item.unitType, item.packSize || product.packSize || 10);
      const cumulative = (cumulativeByBatch.get(item.batchId) || 0) + packs;
      cumulativeByBatch.set(item.batchId, cumulative);
      const priced = computeLinePricing(product, batch, item.unitType, cumulative, cust);
      return {
        ...item,
        unitPrice: priced.unitPrice,
        discountPercent: priced.discPct,
        lineTotal: roundMoney(item.quantity * priced.unitPrice * (1 - priced.discPct / 100)),
      };
    });
  };

  const setCustomer = (cust: Customer) => {
    setCustomerState(cust);
    setItems(prev => repriceItemsForCustomer(cust, prev));
  };

  const addToCart = (
    product: Product,
    chosenBatch?: MedicineBatch,
    unit: UnitDispenseType = 'pack',
    qty: number = 1
  ): { success: boolean; error?: string; batchId?: string } => {
    const settings = db.getSettings();
    if (!Number.isFinite(qty) || qty <= 0) return { success: false, error: 'Quantity must be greater than 0' };
    if (chosenBatch && isBatchExpired(chosenBatch)) {
      sound.playErrorAlert();
      return { success: false, error: expiredBlockedMessage(product.name, chosenBatch.batchNo, chosenBatch.expiryDate) };
    }
    const activeAgency = (settings as any).agencyId || 'central';
    let candidateBatches: MedicineBatch[] = [];
    if (chosenBatch) {
      candidateBatches = [chosenBatch];
    } else {
      candidateBatches = db.getFefoBatchesForProduct(product.id, activeAgency).filter(b => !b.agencyId || b.agencyId === activeAgency || activeAgency === 'central');
      if (candidateBatches.length === 0) {
        const allBatchesForProduct = db.getBatches().filter(b => b.productId === product.id);
        const expiredWithStock = allBatchesForProduct.find(b => b.stockQty > 0 && isBatchExpired(b));
        if (expiredWithStock && !settings.allowNegativeStock) {
          sound.playErrorAlert();
          return { success: false, error: expiredBlockedMessage(product.name, expiredWithStock.batchNo, expiredWithStock.expiryDate) };
        }
        if (!settings.allowNegativeStock) {
          sound.playErrorAlert();
          return { success: false, error: `"${product.name}" Out of Stock (اسٹاک ختم) ہے! برائے مہربانی پہلے پرچیز انوائس یا انوینٹری بیچ شامل کریں۔` };
        }
        const fallback = allBatchesForProduct[0];
        if (!fallback) return { success: false, error: `"${product.name}" ke liye koi batch mojood nahi hai.` };
        candidateBatches = [fallback];
      }
    }
    const inCartByBatch = new Map<string, number>();
    items.forEach(i => inCartByBatch.set(i.batchId, (inCartByBatch.get(i.batchId) || 0) + toPackUnits(i.quantity + (i.bonusQty || 0), i.unitType, i.packSize || product.packSize || 10)));
    let remainingPacks = toPackUnits(qty, unit, product.packSize || 10);
    const allocations: { batch: MedicineBatch; packs: number; qty: number }[] = [];
    for (const batch of candidateBatches) {
      if (remainingPacks <= 1e-9) break;
      if (isBatchExpired(batch)) continue;
      const available = settings.allowNegativeStock ? remainingPacks : Math.max(0, batch.stockQty - (inCartByBatch.get(batch.id) || 0));
      const take = Math.min(remainingPacks, available);
      if (take <= 1e-9) continue;
      const allocQty = unit === 'pack' ? take : unit === 'strip' ? take * Math.max(1, Math.round((product.packSize || 10) / 10)) : take * Math.max(1, product.packSize || 1);
      allocations.push({ batch, packs: take, qty: Math.round(allocQty * 1000) / 1000 });
      remainingPacks -= take;
    }
    if (allocations.length === 0 || (!settings.allowNegativeStock && remainingPacks > 1e-9)) {
      sound.playErrorAlert();
      const first = candidateBatches[0];
      return { success: false, error: `"${product.name}" (Batch ${first?.batchNo || ''}) ka dastiyab stock nakafi hai!` };
    }
    setItems(prev => {
      let next = [...prev];
      for (const alloc of allocations) {
        const batch = alloc.batch;
        const cumulative = (inCartByBatch.get(batch.id) || 0) + alloc.packs;
        const priced = computeLinePricing(product, batch, unit, cumulative, customer);
        const idx = next.findIndex(i => i.batchId === batch.id && i.unitType === unit);
        if (idx >= 0) {
          const newQty = next[idx].quantity + alloc.qty;
          const unitPrice = priced.hasRule ? priced.unitPrice : next[idx].unitPrice;
          const disc = priced.hasRule ? priced.discPct : (next[idx].discountPercent || 0);
          next[idx] = { ...next[idx], quantity: newQty, unitPrice, discountPercent: disc, lineTotal: roundMoney(newQty * unitPrice * (1 - disc / 100)) };
        } else {
          next.push({
            id: 'cart_' + Date.now() + Math.random().toString(36).substring(2, 7),
            productId: product.id,
            batchId: batch.id,
            batchNo: batch.batchNo,
            productName: product.name,
            salt: product.salt,
            packSize: product.packSize,
            unitType: unit,
            quantity: alloc.qty,
            bonusQty: 0,
            unitPrice: priced.unitPrice,
            tp: batch.tp || product.tp || roundMoney(product.salePrice * 0.85),
            tpPercent: product.mrp && product.tp ? Math.round(((product.mrp - product.tp) / product.mrp) * 100 * 10) / 10 : 15,
            purchaseRate: batch.purchaseRate ?? batch.tp ?? product.tp,
            mrp: batch.mrp || product.mrp || product.salePrice,
            discountPercent: priced.discPct,
            lineTotal: roundMoney(alloc.qty * priced.unitPrice * (1 - priced.discPct / 100)),
            isNarcotic: product.isNarcotic,
            category: product.category,
            image: product.image,
            availableStock: batch.stockQty,
            expiryDate: batch.expiryDate,
            rackLocation: product.rackLocation || 'Shelf 1'
          });
        }
      }
      return next;
    });
    sound.playScanBeep();
    return { success: true, batchId: allocations[0].batch.id };
  };

  const removeFromCart = (batchId: string) => {
    setItems(prev => { const idx = findLineIndex(prev, batchId); return idx >= 0 ? prev.filter((_, i) => i !== idx) : prev; });
    sound.playSoftBeep();
  };

  // Round 11: a batch can expire (or its expiry can be corrected) while a
  // line sits in the cart. Any mutation on such a line removes it and
  // surfaces the block instead of letting it ride to checkout.
  const guardLineExpiry = (batchId: string): boolean => {
    const line = items.find(i => i.batchId === batchId);
    if (!line) return true;
    const batch = db.getBatchById(batchId);
    const expired = batch ? isBatchExpired(batch) : false;
    if (expired) {
      setItems(prev => prev.filter(i => i.batchId !== batchId));
      setCartError(expiredBlockedMessage(line.productName, batch!.batchNo, batch!.expiryDate));
      sound.playErrorAlert();
      return false;
    }
    return true;
  };

  const validateCartExpiry = (): BlockedCartLine[] => {
    const batchesById = new Map(db.getBatches().map(b => [b.id, b]));
    return findExpiredCartLines(items, batchesById);
  };

  const removeExpiredLines = () => {
    const blocked = validateCartExpiry();
    if (blocked.length === 0) return;
    const blockedBatchNos = new Set(blocked.map(b => `${b.productName}|${b.batchNo}`));
    setItems(prev => prev.filter(i => !blockedBatchNos.has(`${i.productName}|${i.batchNo}`)));
    setCartError(null);
    sound.playSoftBeep();
  };

  const updateQuantity = (batchId: string, qty: number) => {
    if (qty <= 0) {
      removeFromCart(batchId);
      return;
    }
    if (!guardLineExpiry(batchId)) return;
    const settings = db.getSettings();
    const batch = db.getBatchById(batchId);
    setItems(prev => prev.map((item, itemIdx) => {
      if (itemIdx === findLineIndex(prev, batchId)) {
        const packNeeded = toPackUnits(qty + (item.bonusQty || 0), item.unitType, item.packSize || 10);
        // Clamp to max available stock instead of snapping back to old single digit
        let safeQty = qty;
        if (!settings.allowNegativeStock && batch && packNeeded > batch.stockQty) {
          const factor = item.unitType === 'pack' ? 1 : item.unitType === 'strip' ? Math.max(1, Math.round((item.packSize || 10) / 10)) : Math.max(1, item.packSize || 1);
          const siblingPacks = prev.filter(x => x.batchId === item.batchId && x.id !== item.id).reduce((sum, x) => sum + toPackUnits(x.quantity + (x.bonusQty || 0), x.unitType, x.packSize || 10), 0); safeQty = Math.min(qty, Math.max(0, Math.floor(Math.max(0, batch.stockQty - siblingPacks) * factor) - (item.bonusQty || 0)));
        }
        const product = db.getProducts().find(pr => pr.id === item.productId);
        const cumulative = toPackUnits(safeQty + (item.bonusQty || 0), item.unitType, item.packSize || 10);
        const pricedQty = product && batch ? computeLinePricing(product, batch, item.unitType, cumulative, customer) : null;
        const usePriced = !!pricedQty?.hasRule;
        const disc = usePriced ? pricedQty!.discPct : (item.discountPercent || 0);
        const unitPrice = usePriced ? pricedQty!.unitPrice : item.unitPrice;
        return {
          ...item,
          quantity: safeQty,
          unitPrice,
          discountPercent: disc,
          lineTotal: Math.round(safeQty * unitPrice * (1 - disc / 100) * 100) / 100
        };
      }
      return item;
    }));
  };

  const updateBonusQuantity = (batchId: string, bonusQty: number) => {
    if (!guardLineExpiry(batchId)) return;
    const settings = db.getSettings();
    setItems(prev => prev.map((item, itemIdx) => {
      if (itemIdx === findLineIndex(prev, batchId)) {
        let safeBonus = Math.max(0, bonusQty);
        const batch = db.getBatchById(item.batchId);
        if (!settings.allowNegativeStock && batch) {
          const siblingPacks = prev.filter(x => x.batchId === item.batchId && x.id !== item.id).reduce((sum, x) => sum + toPackUnits(x.quantity + (x.bonusQty || 0), x.unitType, x.packSize || 10), 0);
          const maxBonusPacks = Math.max(0, batch.stockQty - siblingPacks - toPackUnits(item.quantity, item.unitType, item.packSize || 10));
          const factor = item.unitType === 'pack' ? 1 : item.unitType === 'strip' ? Math.max(1, Math.round((item.packSize || 10) / 10)) : Math.max(1, item.packSize || 1);
          safeBonus = Math.min(safeBonus, Math.floor(maxBonusPacks * factor));
        }
        return { ...item, bonusQty: safeBonus };
      }
      return item;
    }));
  };

  const updateCartItem = (
    batchId: string,
    updates: {
      quantity?: number;
      bonusQty?: number;
      unitPrice?: number;
      discountPercent?: number;
      tp?: number;
      tpPercent?: number;
    }
  ) => {
    if (!guardLineExpiry(batchId)) return;
    const settings = db.getSettings();
    setItems(prev => prev.map((item, itemIdx) => {
      if (itemIdx !== findLineIndex(prev, batchId)) return item;
      const batch = db.getBatchById(item.batchId);
      const product = db.getProducts().find(pr => pr.id === item.productId);
      let qty = updates.quantity !== undefined ? Math.max(0, updates.quantity) : item.quantity;
      let bonusQty = updates.bonusQty !== undefined ? Math.max(0, updates.bonusQty) : (item.bonusQty || 0);
      if (!settings.allowNegativeStock && batch) {
        const siblingPacks = prev.filter(x => x.batchId === item.batchId && x.id !== item.id).reduce((sum, x) => sum + toPackUnits(x.quantity + (x.bonusQty || 0), x.unitType, x.packSize || 10), 0);
        const factor = item.unitType === 'pack' ? 1 : item.unitType === 'strip' ? Math.max(1, Math.round((item.packSize || 10) / 10)) : Math.max(1, item.packSize || 1);
        const maxUnits = Math.max(0, Math.floor(Math.max(0, batch.stockQty - siblingPacks) * factor));
        qty = Math.min(qty, maxUnits);
        bonusQty = Math.min(bonusQty, Math.max(0, maxUnits - qty));
      }
      const mrpPack = item.mrp || product?.mrp || item.unitPrice || 1;
      const mrpUnit = calculateUnitPrice(mrpPack, item.packSize || product?.packSize || 10, item.unitType);
      let tpPack = item.tp !== undefined ? item.tp : (batch?.tp ?? product?.tp ?? item.unitPrice);
      let tpPct = item.tpPercent !== undefined ? item.tpPercent : (mrpPack > 0 ? Math.round(((mrpPack - tpPack) / mrpPack) * 100 * 10) / 10 : 15);
      let unitPrice = item.unitPrice;
      if (updates.tpPercent !== undefined) {
        tpPct = Math.min(100, Math.max(0, updates.tpPercent));
        tpPack = roundMoney(mrpPack * (1 - tpPct / 100));
        // TP% edits change cost reference only; the selling unitPrice is
        // preserved unless the cashier explicitly edits unitPrice.
      } else if (updates.tp !== undefined) {
        tpPack = Math.max(0, updates.tp);
        tpPct = mrpPack > 0 ? Math.min(100, Math.max(0, Math.round(((mrpPack - tpPack) / mrpPack) * 100 * 10) / 10)) : 0;
      }
      if (updates.unitPrice !== undefined) {
        unitPrice = Math.max(0, roundMoney(updates.unitPrice));
      }
      if (unitPrice <= 0) unitPrice = item.unitPrice > 0 ? item.unitPrice : mrpUnit;
      const discRaw = updates.discountPercent !== undefined ? updates.discountPercent : (item.discountPercent || 0);
      const disc = clampDiscountPercent(Math.min(100, Math.max(0, discRaw)), settings.maxDiscountAllowedPercent ?? 100).percent;
      return {
        ...item,
        quantity: qty,
        bonusQty,
        unitPrice,
        discountPercent: disc,
        tp: tpPack,
        tpPercent: tpPct,
        lineTotal: roundMoney(qty * unitPrice * (1 - disc / 100))
      };
    }));
  };

  const changeUnitType = (batchId: string, unit: UnitDispenseType) => {
    if (!guardLineExpiry(batchId)) return;
    const settings = db.getSettings();
    setItems(prev => prev.map((item, itemIdx) => {
      if (itemIdx === findLineIndex(prev, batchId)) {
        const product = db.getProducts().find(p => p.id === item.productId);
        const retailPrice = product
          ? calculateUnitPrice(product.salePrice, product.packSize, unit)
          : calculateUnitPrice(item.mrp || item.unitPrice, item.packSize, unit);
        const useTpRate = billingMode === 'agency'
          ? settings.posTableConfig?.wholesaleShowTpColumn !== false
          : settings.posTableConfig?.showTpColumn === true;
        const tpPrice = Math.round((item.tp || product?.tp || Math.round((product?.salePrice || item.mrp || item.unitPrice) * 0.85 * 100) / 100) * 100) / 100;
        const newPrice = (unit === 'pack' && useTpRate) ? tpPrice : retailPrice;
        const disc = item.discountPercent || 0;
        return {
          ...item,
          unitType: unit,
          unitPrice: newPrice,
          quantity: Math.round(toPackUnits(item.quantity, item.unitType, item.packSize || 10) * (unit === 'pack' ? 1 : unit === 'strip' ? Math.max(1, Math.round((item.packSize || 10) / 10)) : Math.max(1, item.packSize || 1)) * 1000) / 1000,
          lineTotal: Math.round((toPackUnits(item.quantity, item.unitType, item.packSize || 10) * (unit === 'pack' ? 1 : unit === 'strip' ? Math.max(1, Math.round((item.packSize || 10) / 10)) : Math.max(1, item.packSize || 1))) * newPrice * (1 - disc / 100) * 100) / 100
        };
      }
      return item;
    }));
  };

  const clearCart = () => {
    setItems([]);
    setCustomer(WALK_IN_CUSTOMER);
    setDoctorName('');
    setDoctorPhone('');
    setPatientCnic('');
    setDiscountPercent(0);
    setManualDiscountRs(0);
  };

  // Hold current cart basket
  const holdCurrentCart = (note?: string) => {
    if (items.length === 0) return;
    const newHeld: HoldCart = {
      id: 'held_' + Date.now(),
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      items: [...items],
      subtotal,
      totalAmount,
      discountPercent,
      manualDiscountRs,
      doctorName,
      doctorPhone,
      patientCnic,
      billingMode,
      heldAt: new Date().toISOString(),
      note: note || `Held by ${customer.name}`
    };
    db.saveHeldCart(newHeld);
    setHeldCarts(db.getHeldCarts());
    clearCart();
    sound.playSoftBeep();
  };

  // Resume held cart
  const resumeHeldCart = (cartId: string) => {
    const held = heldCarts.find(c => c.id === cartId);
    if (!held) return;
    // If active cart has items, hold it first
    if (items.length > 0) {
      holdCurrentCart('Auto-held for resumption');
    }
    // Round 11: batches may have expired while the basket was held —
    // expired lines are dropped with a clear message, never resumed.
    const batchesById = new Map(db.getBatches().map(b => [b.id, b]));
    const blocked = findExpiredCartLines(held.items, batchesById);
    const blockedKeys = new Set(blocked.map(b => `${b.productName}|${b.batchNo}`));
    const validItems = held.items.filter(i => !blockedKeys.has(`${i.productName}|${i.batchNo}`));
    const restoredCustomer = db.getCustomers().find(c => c.id === held.customerId) || WALK_IN_CUSTOMER;
    setCustomerState(restoredCustomer);
    setItems(repriceItemsForCustomer(restoredCustomer, validItems));
    setDiscountPercent(held.discountPercent || 0);
    setManualDiscountRs(held.manualDiscountRs || 0);
    setDoctorName(held.doctorName || '');
    setDoctorPhone(held.doctorPhone || '');
    setPatientCnic(held.patientCnic || '');
    if (held.billingMode) setBillingModeState(held.billingMode);
    db.removeHeldCart(cartId);
    setHeldCarts(db.getHeldCarts());
    if (blocked.length > 0) {
      const names = blocked.map(b => `"${b.productName}" (Batch ${b.batchNo})`).join(', ');
      setCartError(`EXPIRED BLOCKED: held basket se ${blocked.length} expired item(s) hata diye gaye: ${names}. Expired dawa farokht nahi ho sakti.`);
      sound.playErrorAlert();
    } else {
      sound.playSuccessChime();
    }
  };

  const deleteHeldCart = (cartId: string) => {
    db.removeHeldCart(cartId);
    setHeldCarts(db.getHeldCarts());
    sound.playSoftBeep();
  };

  const setBillingMode = (mode: 'agency' | 'retail') => {
    setBillingModeState(mode);
    const settings = db.getSettings();
    const useTpRate = mode === 'agency'
      ? settings.posTableConfig?.wholesaleShowTpColumn !== false
      : settings.posTableConfig?.showTpColumn === true;
    const products = db.getProducts();
    setItems(prev => prev.map(item => {
      if (item.unitType !== 'pack') return item;
      const product = products.find(p => p.id === item.productId);
      const retailPack = Math.round((product?.salePrice || item.mrp || item.unitPrice) * 100) / 100;
      const tpPack = Math.round((item.tp || product?.tp || Math.round(retailPack * 0.85 * 100) / 100) * 100) / 100;
      const nextPrice = useTpRate ? tpPack : retailPack;
      const disc = item.discountPercent || 0;
      return {
        ...item,
        unitPrice: nextPrice,
        lineTotal: Math.round(item.quantity * nextPrice * (1 - disc / 100) * 100) / 100
      };
    }));
  };

  // Totals — Round 15 (D1): every money figure is rounded to 2dp so
  // float tails (e.g. 59.400001525878906) never reach inputs/displays.
  const subtotal = roundMoney(items.reduce((sum, item) => sum + item.lineTotal, 0));
  const grossSubtotal = roundMoney(items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0));
  const lineDiscountAlready = roundMoney(Math.max(0, grossSubtotal - subtotal));
  const capRs = roundMoney((grossSubtotal * (db.getSettings().maxDiscountAllowedPercent ?? 5)) / 100);
  const remainingCap = roundMoney(Math.max(0, capRs - lineDiscountAlready));
  const percentageDiscount = roundMoney((subtotal * clampDiscountPercent(discountPercent, db.getSettings().maxDiscountAllowedPercent ?? 5).percent) / 100);
  const discountAmount = roundMoney(Math.min(subtotal, remainingCap, percentageDiscount + roundMoney(manualDiscountRs)));
  const totalAmount = roundMoney(Math.max(0, subtotal - discountAmount));
  // Receipt/record consistency: the amount the customer pays includes
  // sales tax and the FBR services fee. Derived from the shared
  // totals function so the cart, checkout, receipt and recorded sale
  // can never disagree (live defect: cart 62.70 vs receipt 63.70).
  const cartSettings = db.getSettings();
  const { taxAmount, fbrFee, totalAmount: payableTotal } = computeSaleTotals({
    subtotal,
    discountAmount,
    taxEnabled: cartSettings.taxEnabled,
    taxRate: cartSettings.taxRate,
    fbrFee: items.length > 0 ? fbrFeeForSettings(cartSettings) : 0,
  });
  const isNarcoticPresent = items.some(i => i.isNarcotic);
  const totalItemsCount = items.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <CartContext.Provider value={{
      items,
      customer,
      setCustomer,
      doctorName,
      setDoctorName,
      doctorPhone,
      setDoctorPhone,
      patientCnic,
      setPatientCnic,
      billingMode,
      setBillingMode,
      discountPercent,
      setDiscountPercent,
      manualDiscountRs,
      setManualDiscountRs,
      privacyMode,
      togglePrivacyMode,
      addToCart,
      removeFromCart,
      updateQuantity,
      updateBonusQuantity,
      updateCartItem,
      changeUnitType,
      clearCart,
      cartError,
      clearCartError: () => setCartError(null),
      validateCartExpiry,
      removeExpiredLines,
      heldCarts,
      holdCurrentCart,
      resumeHeldCart,
      deleteHeldCart,
      subtotal,
      discountAmount,
      totalAmount,
      taxAmount,
      fbrFee,
      payableTotal,
      isNarcoticPresent,
      totalItemsCount
    }}>
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used within CartProvider');
  return context;
};
