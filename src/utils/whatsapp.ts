import { SaleInvoice, StoreSettings, Customer, AgencyOrder } from '../types/pharmacy.ts';
import { formatMoney } from './money.ts';

export const formatCleanPhone = (phone?: string, defaultCountryCode: string = '92'): string => {
  if (!phone) return '';
  const cleanCode = defaultCountryCode.replace(/[^0-9]/g, '') || '92';
  const trimmed = phone.trim();
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return '';

  if (trimmed.startsWith('+')) {
    return digits;
  }
  if (digits.startsWith('00')) {
    return digits.substring(2);
  }
  if (digits.startsWith('0')) {
    return cleanCode + digits.substring(1);
  }
  if (digits.length <= 10 && !digits.startsWith(cleanCode)) {
    return cleanCode + digits;
  }
  return digits;
};

export const renderTemplate = (
  template: string,
  variables: Record<string, string>
): string => {
  let result = template;
  for (const [key, value] of Object.entries(variables)) {
    const cleanVal = key === 'doctorName'
      ? (value ?? '').replace(/^Dr\.?\s+/i, '').trim()
      : (value ?? '');
    result = result.replace(new RegExp(`\\{${key}\\}`, 'g'), cleanVal);
  }
  return result;
};

export const DEFAULT_CUSTOMER_WA = `🏥 *{pharmacyName}*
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
_Wishing you quick recovery & good health!_`;

export const DEFAULT_DOCTOR_WA = `🏥 *{pharmacyName}*
Respected *Dr. {doctorName}*,

Patient: *{customerName}*
Invoice #: *{invoiceNo}* ({date})
Branch: *{branchName}*

The prescribed medicines have been successfully dispensed to your patient:
{itemsList}

Total Bill: Rs. {netTotal}
Thank you for your trusted patient referral!`;

export const DEFAULT_CUSTOMER_SMS = `Thank you for choosing {pharmacyName}! Inv #{invoiceNo}, Date: {date}, Total: Rs. {netTotal}, Paid: Rs. {paidAmount}. Get well soon! Contact: {phone}`;

export const DEFAULT_DOCTOR_SMS = `Dr. {doctorName}, prescription for patient {customerName} dispensed at {pharmacyName}. Inv #{invoiceNo}, Total: Rs. {netTotal}. Helpdesk: {phone}`;

export const getInvoiceTemplateVariables = (
  invoice: SaleInvoice,
  settings: StoreSettings
): Record<string, string> => {
  const itemsList = invoice.items
    .map(
      (item, idx) =>
        `${idx + 1}. *${item.productName}* [${item.batchNo}] x${item.quantity} ${item.unitType || ''} = ${formatMoney(item.lineTotal, settings.currencySymbol)}`
    )
    .join('\n');

  const computedDue = invoice.balanceDue !== undefined && invoice.balanceDue !== null
    ? Math.max(0, invoice.balanceDue)
    : Math.max(0, Math.round(((invoice.totalAmount || 0) - Math.max(0, (invoice.paidAmount || 0) - (invoice.changeAmount || 0))) * 100) / 100);
  const balanceSec = computedDue > 0 ? `⚠️ *Remaining Balance Due:* ${formatMoney(computedDue, settings)}` : '';

  return {
    pharmacyName: settings.businessName,
    address: settings.address,
    phone: settings.phone,
    customerName: invoice.customerName,
    doctorName: invoice.doctorName || 'Consultant Doctor',
    invoiceNo: invoice.invoiceNo,
    date: new Date(invoice.soldAt).toLocaleString(),
    branchName: invoice.agencyName || settings.businessName,
    itemsList,
    netTotal: formatMoney(invoice.totalAmount, ''),
    paidAmount: formatMoney(invoice.paidAmount, ''),
    balanceDue: formatMoney(computedDue, ''),
    balanceSection: balanceSec,
    drugLicense: settings.drugLicenseNo || '',
    paymentMode: (invoice.paymentMode || 'cash').toUpperCase()
  };
};

export const generateInvoiceMessageText = (
  invoice: SaleInvoice,
  settings: StoreSettings,
  recipientType: 'customer' | 'doctor' = 'customer',
  channel: 'whatsapp' | 'sms' = 'whatsapp'
): string => {
  const variables = getInvoiceTemplateVariables(invoice, settings);

  let template = '';
  if (channel === 'whatsapp') {
    if (recipientType === 'doctor') {
      template = settings.doctorWhatsappTemplate || DEFAULT_DOCTOR_WA;
    } else {
      template = settings.customerWhatsappTemplate || DEFAULT_CUSTOMER_WA;
    }
  } else {
    if (recipientType === 'doctor') {
      template = settings.doctorSmsTemplate || DEFAULT_DOCTOR_SMS;
    } else {
      template = settings.customerSmsTemplate || DEFAULT_CUSTOMER_SMS;
    }
  }

  return renderTemplate(template, variables);
};

export const buildInvoiceWhatsAppUrl = (
  invoice: SaleInvoice,
  settings: StoreSettings,
  recipientType: 'customer' | 'doctor' = 'customer',
  targetPhone?: string
): string => {
  const rawPhone =
    targetPhone !== undefined
      ? targetPhone
      : recipientType === 'doctor'
      ? invoice.doctorPhone
      : invoice.customerPhone;

  const cleanPhone = formatCleanPhone(rawPhone, settings.countryPhoneCode);
  const text = generateInvoiceMessageText(invoice, settings, recipientType, 'whatsapp');
  const encoded = encodeURIComponent(text);

  return cleanPhone.length >= 10
    ? `https://wa.me/${cleanPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
};

export const buildInvoiceSmsUrl = (
  invoice: SaleInvoice,
  settings: StoreSettings,
  recipientType: 'customer' | 'doctor' = 'customer',
  targetPhone?: string
): string => {
  const rawPhone =
    targetPhone !== undefined
      ? targetPhone
      : recipientType === 'doctor'
      ? invoice.doctorPhone
      : invoice.customerPhone;

  const cleanPhone = formatCleanPhone(rawPhone, settings.countryPhoneCode);
  const text = generateInvoiceMessageText(invoice, settings, recipientType, 'sms');
  const encoded = encodeURIComponent(text);

  return cleanPhone.length >= 10
    ? `sms:${cleanPhone}?body=${encoded}`
    : `sms:?body=${encoded}`;
};

export const buildDueReminderWhatsAppUrl = (customer: Customer, settings: StoreSettings): string => {
  const cleanPhone = formatCleanPhone(customer.phone, settings.countryPhoneCode);

  const text =
`🏥 *${settings.businessName.toUpperCase()}*
Main Branch: ${settings.phone}
━━━━━━━━━━━━━━━━━━━━
*KHATA BALANCE REMINDER / ادھار یاد دہانی*
محترم / Respected *${customer.name}*,

Aapki pharmacy khata statement ke mutabiq aapke zimma baqaya raqam:
*Outstanding Due: ${formatMoney(customer.currentDue, settings.currencySymbol)}*

Baraye meharbani apni sahulat ke mutabiq baqaya raqam counter par jama karwayein ya online transfer farmayein.
Shukriya!`;

  const encoded = encodeURIComponent(text);
  return cleanPhone.length >= 10
    ? `https://wa.me/${cleanPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
};

export const formatAgencyOrderSlipWhatsAppText = (order: AgencyOrder, settings: StoreSettings, branchPhone?: string): string => {
  const itemsText = order.items
    .map((it, idx) => {
      const tp = it.tpPercent !== undefined ? `${it.tpPercent}%` : '15%';
      const disc = it.discountPercent !== undefined ? `${it.discountPercent}%` : '10%';
      return `${idx + 1}. *${it.productName}* (${it.packSize || 10}s)\n   Qty: *${it.qty} packs* | MRP: ${formatMoney(it.mrp || it.unitPrice, settings)} | TP%: *${tp}* | Disc%: *${disc}* | Net: ${formatMoney(it.unitPrice, settings)} = *${formatMoney(it.lineTotal, settings)}*`;
    })
    .join('\n\n');

  const totalPacks = order.items.reduce((s, i) => s + i.qty, 0);

  return `📦 *PHARMIGO WHOLESALE DISTRIBUTION ORDER SLIP*
━━━━━━━━━━━━━━━━━━━━━━━━
🏢 *Distribution Branch:* ${order.agencyName}
📄 *Order / Challan #:* #${order.orderNo}
📅 *Booking Date:* ${new Date(order.orderDate).toLocaleDateString('en-GB')}
🏪 *Medical Store:* ${order.pharmacyName}
📍 *Delivery Route:* ${order.pharmacyAddress || 'Store Route'}
📞 *Phone:* ${order.pharmacyPhone || '-'}
👤 *Order Booker:* ${order.bookerName}
${order.doctorName ? `👨‍⚕️ *Consultant Doctor:* ${order.doctorName}\n` : ''}━━━━━━━━━━━━━━━━━━━━━━━━
💊 *BOOKED MEDICINES (${order.items.length} Items / ${totalPacks} Packs):*
${itemsText}
━━━━━━━━━━━━━━━━━━━━━━━━
💰 *NET PAYABLE TOTAL: ${formatMoney(order.totalAmount, settings)}*
📌 *Status:* ${order.status.toUpperCase()}
${order.notes ? `📝 *Delivery Instructions:* ${order.notes}\n` : ''}${branchPhone ? `📞 *Branch Helpline:* ${branchPhone}\n` : ''}━━━━━━━━━━━━━━━━━━━━━━━━
_Pharmigo Cloud ERP - Wholesale Order Slip_`;
};

export const buildAgencyOrderWhatsAppUrl = (
  order: AgencyOrder,
  settings: StoreSettings,
  targetPhone?: string,
  branchPhone?: string
): string => {
  const text = formatAgencyOrderSlipWhatsAppText(order, settings, branchPhone);
  const cleanPhone = formatCleanPhone(targetPhone || order.pharmacyPhone, settings.countryPhoneCode);
  const encoded = encodeURIComponent(text);
  return cleanPhone.length >= 10
    ? `https://wa.me/${cleanPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
};


