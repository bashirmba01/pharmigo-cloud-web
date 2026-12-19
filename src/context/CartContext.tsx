import React, { createContext, useContext, useState, useEffect } from 'react';
import { CartItem, Customer, MedicineBatch, Product, UnitDispenseType, HoldCart, WALK_IN_CUSTOMER } from '../types/pharmacy.ts';
import { db } from '../services/db.ts';
import { sound } from '../services/soundService.ts';
import {
  isBatchExpired, pickSellableBatchFEFO, findExpiredCartLines,
  expiredBlockedMessage, type BlockedCartLine
} from '../utils/fefo.ts';
import { roundMoney } from '../utils/currency.ts';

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
  isNarcoticPresent: boolean;
  totalItemsCount: number;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<CartItem[]>([]);
  const [customers] = useState<Customer[]>(() => db.getCustomers());
  const [customer, setCustomer] = useState<Customer>(() => {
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

  const addToCart = (
    product: Product,
    chosenBatch?: MedicineBatch,
    unit: UnitDispenseType = 'pack',
    qty: number = 1
  ): { success: boolean; error?: string; batchId?: string } => {
    const settings = db.getSettings();
    let batch = chosenBatch;
    // Round 11 HARD BLOCK at add time: an explicitly chosen expired batch
    // (batch picker, batch-number scan) is rejected outright — no silent
    // swap, so the cashier sees exactly which batch is blocked.
    if (batch && isBatchExpired(batch)) {
      sound.playErrorAlert();
      return { success: false, error: expiredBlockedMessage(product.name, batch.batchNo, batch.expiryDate) };
    }
    if (!batch) {
      // FEFO over sellable batches only (expired batches never selected)
      const sellable = pickSellableBatchFEFO(db.getFefoBatchesForProduct(product.id));
      if (sellable) {
        batch = sellable;
      } else {
        const allBatchesForProduct = db.getBatches().filter(b => b.productId === product.id);
        const expiredWithStock = allBatchesForProduct.find(b => b.stockQty > 0 && isBatchExpired(b));
        if (expiredWithStock && !settings.allowNegativeStock) {
          sound.playErrorAlert();
          return { success: false, error: expiredBlockedMessage(product.name, expiredWithStock.batchNo, expiredWithStock.expiryDate) };
        }
        if (settings.allowNegativeStock) {
          // Negative stock is explicitly enabled in settings
          batch = allBatchesForProduct[0] || {
            id: `b_zero_${product.id}_${Date.now()}`,
            productId: product.id,
            productName: product.name,
            batchNo: 'DEF-01',
            mfgDate: new Date().toISOString().split('T')[0],
            expiryDate: new Date(Date.now() + 730 * 24 * 3600 * 1000).toISOString().split('T')[0],
            tp: product.tp || Math.round(product.salePrice * 0.85 * 100) / 100,
            mrp: product.mrp || product.salePrice,
            salePrice: product.salePrice,
            stockQty: 0,
            freeBonusQty: 0,
            supplierId: 's1',
            supplierName: 'Primary Pharma Distributor'
          };
        } else {
          // Out of stock
          sound.playErrorAlert();
          return { 
            success: false, 
            error: `"${product.name}" Out of Stock (اسٹاک ختم) ہے! برائے مہربانی پہلے پرچیز انوائس یا انوینٹری بیچ شامل کریں۔` 
          };
        }
      }
    }

    // Final assertion (defense in depth): whatever path produced the
    // batch, an expired or expiry-unverifiable batch never enters the cart.
    if (isBatchExpired(batch)) {
      sound.playErrorAlert();
      return { success: false, error: expiredBlockedMessage(product.name, batch.batchNo, batch.expiryDate) };
    }

    // Check stock limit (accounting for pack vs strip/tablet equivalents across batch rows in cart)
    const inCartPacksForBatch = items
      .filter(i => i.batchId === batch!.id)
      .reduce((sum, i) => sum + toPackUnits(i.quantity + (i.bonusQty || 0), i.unitType, i.packSize || product.packSize || 10), 0);
    const incomingPacks = toPackUnits(qty, unit, product.packSize || 10);
    if (!settings.allowNegativeStock && (batch.stockQty <= 0 || inCartPacksForBatch + incomingPacks > batch.stockQty + 0.0001)) {
      sound.playErrorAlert();
      return { success: false, error: `"${product.name}" (Batch ${batch.batchNo}) کا دستیاب اسٹاک صرف ${batch.stockQty} پیکس ہے!` };
    }

    const retailUnitPrice = Math.round(calculateUnitPrice(product.salePrice, product.packSize, unit) * 100) / 100;
    const wholesaleBasePrice = Math.round((batch?.tp || product.tp || Math.round(product.salePrice * 0.85 * 100) / 100) * 100) / 100;
    const useTpRate = billingMode === 'agency'
      ? settings.posTableConfig?.wholesaleShowTpColumn !== false
      : settings.posTableConfig?.showTpColumn === true;
    const isWholesaleTpDefault = unit === 'pack' && useTpRate;
    let initialUnitPrice = isWholesaleTpDefault ? wholesaleBasePrice : retailUnitPrice;
    let initialDiscPct = customer.customDiscountPercent || 0;

    // Apply Pricing Rules Matrix (matching customer.type & minimum pack quantity — TOP 10 #7)
    const pricingRules = db.getPricingRules();
    const custTier = (customer.type || (billingMode === 'agency' ? 'distributor' : 'retail')).toLowerCase();
    const matchingRule = pricingRules.find(r => {
      const rType = (r.customerType || '').toLowerCase();
      const matchesTier =
        rType === custTier ||
        ((custTier === 'walkin' || custTier === 'retail') && (rType.includes('walk') || rType.includes('retail'))) ||
        ((billingMode === 'agency' || custTier === 'distributor' || custTier === 'wholesaler') && (rType.includes('wholesale') || rType.includes('distributor'))) ||
        (custTier === 'doctor' && rType.includes('doctor')) ||
        (custTier === 'clinic' && (rType.includes('hospital') || rType.includes('clinic')));
      return matchesTier && qty >= (r.minQty || 1);
    });
    if (matchingRule) {
      if (matchingRule.mode === 'mrp_minus_disc' && initialDiscPct === 0 && matchingRule.value > 0) {
        initialDiscPct = matchingRule.value;
      } else if (matchingRule.mode === 'cost_plus_margin' && matchingRule.value >= 0) {
        const baseTP = unit === 'pack' ? wholesaleBasePrice : calculateUnitPrice(wholesaleBasePrice, product.packSize, unit);
        initialUnitPrice = Math.round(baseTP * (1 + matchingRule.value / 100) * 100) / 100;
      } else if (matchingRule.mode === 'fixed' && matchingRule.value > 0) {
        initialUnitPrice = unit === 'pack' ? matchingRule.value : calculateUnitPrice(matchingRule.value, product.packSize, unit);
      }
    }

    setItems(prev => {
      const idx = prev.findIndex(i => i.batchId === batch!.id && i.unitType === unit);
      if (idx >= 0) {
        const updated = [...prev];
        const newQty = updated[idx].quantity + qty;
        const disc = updated[idx].discountPercent || 0;
        updated[idx] = {
          ...updated[idx],
          quantity: newQty,
          lineTotal: Math.round(newQty * updated[idx].unitPrice * (1 - disc / 100) * 100) / 100
        };
        return updated;
      } else {
        const newItem: CartItem = {
          id: 'cart_' + Date.now() + Math.random().toString(36).substring(2, 5),
          productId: product.id,
          batchId: batch!.id,
          batchNo: batch!.batchNo,
          productName: product.name,
          salt: product.salt,
          packSize: product.packSize,
          unitType: unit,
          quantity: qty,
          bonusQty: 0,
          unitPrice: initialUnitPrice,
          tp: (batch && batch.tp) ? batch.tp : wholesaleBasePrice,
          tpPercent: product.mrp && product.tp ? Math.round(((product.mrp - product.tp) / product.mrp) * 100 * 10) / 10 : 15,
          purchaseRate: (batch && (batch.purchaseRate !== undefined ? batch.purchaseRate : batch.tp)) ? (batch.purchaseRate !== undefined ? batch.purchaseRate : batch.tp) : wholesaleBasePrice,
          mrp: product.mrp || product.salePrice,
          discountPercent: initialDiscPct,
          lineTotal: Math.round(qty * initialUnitPrice * (1 - initialDiscPct / 100) * 100) / 100,
          isNarcotic: product.isNarcotic,
          category: product.category,
          image: product.image,
          availableStock: batch!.stockQty,
          expiryDate: batch!.expiryDate,
          rackLocation: product.rackLocation || 'Shelf 1'
        };
        return [...prev, newItem];
      }
    });

    sound.playScanBeep();
    return { success: true, batchId: batch!.id };
  };

  const removeFromCart = (batchId: string) => {
    setItems(prev => prev.filter(i => i.batchId !== batchId));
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
    setItems(prev => prev.map(item => {
      if (item.batchId === batchId) {
        const packNeeded = toPackUnits(qty + (item.bonusQty || 0), item.unitType, item.packSize || 10);
        // Clamp to max available stock instead of snapping back to old single digit
        let safeQty = qty;
        if (!settings.allowNegativeStock && batch && packNeeded > batch.stockQty) {
          const factor = item.unitType === 'pack' ? 1 : (item.packSize || 10);
          safeQty = Math.max(1, Math.floor(batch.stockQty * factor) - (item.bonusQty || 0));
        }
        const disc = item.discountPercent || 0;
        return {
          ...item,
          quantity: safeQty,
          lineTotal: Math.round(safeQty * item.unitPrice * (1 - disc / 100) * 100) / 100
        };
      }
      return item;
    }));
  };

  const updateBonusQuantity = (batchId: string, bonusQty: number) => {
    if (!guardLineExpiry(batchId)) return;
    setItems(prev => prev.map(item => {
      if (item.batchId === batchId) {
        return {
          ...item,
          bonusQty: Math.max(0, bonusQty)
        };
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
    setItems(prev => prev.map(item => {
      if (item.batchId === batchId) {
        const qty = updates.quantity !== undefined ? updates.quantity : item.quantity;
        const bonusQty = updates.bonusQty !== undefined ? Math.max(0, updates.bonusQty) : (item.bonusQty || 0);
        const mrp = item.mrp || item.unitPrice || 1;
        
        let tpVal = item.tp !== undefined ? item.tp : item.unitPrice;
        let tpPct = item.tpPercent !== undefined ? item.tpPercent : (mrp > 0 ? Math.round(((mrp - tpVal) / mrp) * 100 * 10) / 10 : 15);

        if (updates.tpPercent !== undefined) {
          tpPct = updates.tpPercent;
          tpVal = Math.round(mrp * (1 - tpPct / 100) * 100) / 100;
        } else if (updates.tp !== undefined) {
          tpVal = updates.tp;
          tpPct = mrp > 0 ? Math.round(((mrp - tpVal) / mrp) * 100 * 10) / 10 : 15;
        } else if (updates.unitPrice !== undefined) {
          tpVal = updates.unitPrice;
          tpPct = mrp > 0 ? Math.round(((mrp - tpVal) / mrp) * 100 * 10) / 10 : 15;
        }

        const disc = updates.discountPercent !== undefined ? updates.discountPercent : (item.discountPercent || 0);
        const discountedUnitPrice = tpVal * (1 - disc / 100);
        const lineTotal = Math.round(qty * discountedUnitPrice * 100) / 100;

        return {
          ...item,
          quantity: qty,
          bonusQty,
          unitPrice: tpVal,
          discountPercent: disc,
          tp: tpVal,
          tpPercent: tpPct,
          lineTotal
        };
      }
      return item;
    }));
  };

  const changeUnitType = (batchId: string, unit: UnitDispenseType) => {
    if (!guardLineExpiry(batchId)) return;
    const settings = db.getSettings();
    setItems(prev => prev.map(item => {
      if (item.batchId === batchId) {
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
          lineTotal: Math.round(item.quantity * newPrice * (1 - disc / 100) * 100) / 100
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
      customerName: customer.name,
      customerPhone: customer.phone,
      items: [...items],
      subtotal,
      totalAmount,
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
    setItems(validItems);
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
  const percentageDiscount = roundMoney((subtotal * discountPercent) / 100);
  const discountAmount = roundMoney(Math.min(subtotal, percentageDiscount + roundMoney(manualDiscountRs)));
  const totalAmount = roundMoney(Math.max(0, subtotal - discountAmount));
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
