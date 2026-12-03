/**
 * High-Performance CSV/TSV Parser & Generator for Pharmigo Enterprise ERP
 * Fully compliant with RFC-4180, supporting quote escaping, UTF-8 Urdu/English,
 * delimiter auto-detection, and fuzzy column matching for Pakistani pharmacy data.
 */

import { Product, MedicineBatch } from '../types/pharmacy.ts';

export interface ParsedCsvResult {
  headers: string[];
  rawRows: string[][];
  rows: Record<string, string>[];
}

export interface ColumnMappingField {
  key: string;
  label: string;
  urduLabel: string;
  required?: boolean;
  aliases: string[];
}

export const MAPPABLE_FIELDS: ColumnMappingField[] = [
  { 
    key: 'name', 
    label: 'Medicine / Product Name', 
    urduLabel: 'دوا کا نام', 
    required: true, 
    aliases: ['name', 'productname', 'medicinename', 'product', 'item', 'itemname', 'description', 'medicine', 'title', 'brandname'] 
  },
  { 
    key: 'salt', 
    label: 'Salt / Generic Formula', 
    urduLabel: 'فارمولا / سالٹ', 
    aliases: ['salt', 'generic', 'formula', 'genericname', 'activeingredient', 'composition', 'molecule'] 
  },
  { 
    key: 'company', 
    label: 'Manufacturer / Company', 
    urduLabel: 'کمپنی / مینوفیکچرر', 
    aliases: ['company', 'manufacturer', 'mfg', 'brand', 'vendor', 'pharma', 'firm', 'supplier'] 
  },
  { 
    key: 'category', 
    label: 'Dosage Category', 
    urduLabel: 'کیٹیگری', 
    aliases: ['category', 'dosageform', 'form', 'type', 'group', 'itemgroup', 'classification'] 
  },
  { 
    key: 'packSize', 
    label: 'Pack Size (Pcs per pack)', 
    urduLabel: 'پیک سائز', 
    aliases: ['packsize', 'pack', 'packing', 'qtyperpack', 'units', 'pieces'] 
  },
  { 
    key: 'packSizeUnit', 
    label: 'Unit Type (Tablets/Syrup)', 
    urduLabel: 'یونٹ', 
    aliases: ['packsizeunit', 'unit', 'unittype', 'uom', 'dosageunit'] 
  },
  { 
    key: 'tp', 
    label: 'Trade Price (Cost TP)', 
    urduLabel: 'قیمت خرید (TP)', 
    aliases: ['tp', 'tradeprice', 'traderate', 'trade', 'cost', 'costprice', 'purchaseprice', 'purchaserate', 'buyprice', 'rate'] 
  },
  { 
    key: 'mrp', 
    label: 'Retail Price (MRP)', 
    urduLabel: 'قیمت فروخت (MRP)', 
    aliases: ['mrp', 'retailprice', 'saleprice', 'retail', 'maxretailprice', 'salerate', 'price'] 
  },
  { 
    key: 'sku', 
    label: 'Barcode / SKU', 
    urduLabel: 'بارکوڈ / SKU', 
    aliases: ['sku', 'barcode', 'code', 'itemcode', 'upc', 'ean', 'productcode'] 
  },
  { 
    key: 'rackLocation', 
    label: 'Shelf / Rack Location', 
    urduLabel: 'ریک / شیلف منزل', 
    aliases: ['racklocation', 'rack', 'shelf', 'location', 'storage', 'cabinet', 'bin'] 
  },
  { 
    key: 'minStockAlert', 
    label: 'Minimum Stock Alert', 
    urduLabel: 'کم از کم اسٹاک الرٹ', 
    aliases: ['minstockalert', 'minstock', 'reorderlevel', 'alertqty', 'minimumstock', 'min'] 
  },
  { 
    key: 'isNarcotic', 
    label: 'Narcotic / Schedule Drug', 
    urduLabel: 'نشہ آور / کنٹرولڈ دوا', 
    aliases: ['isnarcotic', 'narcotic', 'controlled', 'scheduleg', 'schedule', 'sedative'] 
  },
  // Optional Opening Stock Fields
  { 
    key: 'initialStock', 
    label: 'Opening Stock (Packs)', 
    urduLabel: 'موجودہ اسٹاک', 
    aliases: ['initialstock', 'openingstock', 'stock', 'stockqty', 'currentstock', 'qty', 'quantity', 'balance'] 
  },
  { 
    key: 'batchNo', 
    label: 'Opening Batch Number', 
    urduLabel: 'اوپننگ بیچ نمبر', 
    aliases: ['batchno', 'batch', 'lot', 'lotno', 'batchnumber'] 
  },
  { 
    key: 'expiryDate', 
    label: 'Opening Expiry Date', 
    urduLabel: 'ایکسپائری تاریخ', 
    aliases: ['expirydate', 'expiry', 'expdate', 'exp', 'expiration', 'validupto'] 
  }
];

/**
 * Robust CSV/TSV Parser handling quotes, delimiters, newlines inside quotes, and UTF-8
 */
export function parseCsv(text: string): ParsedCsvResult {
  const cleanText = text.replace(/^\uFEFF/, '').trim();
  if (!cleanText) {
    return { headers: [], rawRows: [], rows: [] };
  }

  // Detect delimiter: check first line for comma vs tab vs semicolon
  const firstLine = cleanText.split(/\r?\n/)[0] || '';
  const commaCount = (firstLine.match(/,/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;

  let delimiter = ',';
  if (tabCount > commaCount && tabCount > semiCount) delimiter = '\t';
  else if (semiCount > commaCount && semiCount > tabCount) delimiter = ';';

  // Parse fields char-by-char to support quotes and embedded newlines
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const char = cleanText[i];
    const nextChar = cleanText[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentField += '"';
        i++; // skip escaped quote
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if ((char === '\r' || char === '\n') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') i++;
      currentRow.push(currentField.trim());
      if (currentRow.some(cell => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += char;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some(cell => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  if (rows.length === 0) {
    return { headers: [], rawRows: [], rows: [] };
  }

  const headers = rows[0].map(h => h.trim());
  const dataRows = rows.slice(1);

  const mappedRows = dataRows.map(row => {
    const obj: Record<string, string> = {};
    headers.forEach((header, index) => {
      obj[header] = row[index] !== undefined ? row[index].trim() : '';
    });
    return obj;
  });

  return {
    headers,
    rawRows: dataRows,
    rows: mappedRows
  };
}

/**
 * Intelligent fuzzy matcher to map arbitrary CSV headers to standard Product fields
 */
export function autoDetectMappings(headers: string[]): Record<string, string> {
  const mapping: Record<string, string> = {}; // { systemFieldKey: csvHeaderName }
  const usedHeaders = new Set<string>();

  MAPPABLE_FIELDS.forEach(field => {
    // 1. Check exact match
    const exactMatch = headers.find(h => !usedHeaders.has(h) && h.toLowerCase() === field.key.toLowerCase());
    if (exactMatch) {
      mapping[field.key] = exactMatch;
      usedHeaders.add(exactMatch);
      return;
    }

    // 2. Check aliases
    const aliasMatch = headers.find(h => {
      if (usedHeaders.has(h)) return false;
      const normalized = h.toLowerCase().replace(/[^a-z0-9]/g, '');
      return field.aliases.some(alias => normalized === alias.replace(/[^a-z0-9]/g, ''));
    });

    if (aliasMatch) {
      mapping[field.key] = aliasMatch;
      usedHeaders.add(aliasMatch);
      return;
    }

    // 3. Partial substring match
    const partialMatch = headers.find(h => {
      if (usedHeaders.has(h)) return false;
      const normalized = h.toLowerCase().replace(/[^a-z0-9]/g, '');
      return field.aliases.some(alias => normalized.includes(alias) || alias.includes(normalized));
    });

    if (partialMatch) {
      mapping[field.key] = partialMatch;
      usedHeaders.add(partialMatch);
    }
  });

  return mapping;
}

/**
 * Generate a downloadable, pre-populated Sample CSV for pharmacy staff
 */
export function generateSampleCsv(): string {
  const headers = [
    'Medicine Name',
    'Salt Formula',
    'Category',
    'Company',
    'Pack Size',
    'Unit',
    'Trade Price (TP)',
    'Retail Price (MRP)',
    'Barcode SKU',
    'Shelf Rack',
    'Min Stock Alert',
    'Narcotic',
    'Opening Stock Qty',
    'Batch Number',
    'Expiry Date'
  ];

  const sampleRows = [
    [
      'Panadol 500mg Tablets',
      'Paracetamol 500mg',
      'Tablets',
      'GlaxoSmithKline (GSK)',
      '100',
      'Tablets',
      '467.50',
      '550.00',
      '8964000123456',
      'Rack A-1',
      '20',
      'No',
      '50',
      'BTH-PAN2026',
      '2028-12-31'
    ],
    [
      'Augmentin 625mg Tablets',
      'Co-Amoxiclav (Amoxicillin + Clavulanic Acid)',
      'Tablets',
      'GlaxoSmithKline (GSK)',
      '14',
      'Tablets',
      '357.00',
      '420.00',
      '8964000789012',
      'Rack A-2',
      '15',
      'No',
      '40',
      'BTH-AUG2026',
      '2028-10-15'
    ],
    [
      'Hydryllin Syrup 120ml',
      'Aminophylline + Diphenhydramine',
      'Syrups',
      'The Searle Company',
      '1',
      'Bottles',
      '140.25',
      '165.00',
      '8964000345678',
      'Rack S-1',
      '10',
      'No',
      '30',
      'BTH-HYD2026',
      '2027-05-15'
    ],
    [
      'Risek 20mg Capsules',
      'Omeprazole 20mg',
      'Capsules',
      'Getz Pharma',
      '14',
      'Capsules',
      '323.00',
      '380.00',
      '8964000901234',
      'Rack C-3',
      '12',
      'No',
      '45',
      'BTH-RSK2026',
      '2028-02-15'
    ],
    [
      'CaC-1000 Plus (Orange)',
      'Calcium + Vitamin C + D3 + B6',
      'Tablets',
      'GSK Consumer Healthcare',
      '10',
      'Tablets',
      '289.00',
      '340.00',
      '8964000567890',
      'Rack V-2',
      '10',
      'No',
      '60',
      'BTH-CAC2026',
      '2027-04-30'
    ],
    [
      'Lexotanil 3mg Tablets',
      'Bromazepam 3mg',
      'Tablets',
      'Roche Pharma',
      '30',
      'Tablets',
      '391.00',
      '460.00',
      '8964000654321',
      'Locker N-1',
      '5',
      'Yes',
      '12',
      'BTH-LEX2026',
      '2027-06-30'
    ]
  ];

  const escapeCell = (c: string) => {
    if (c.includes(',') || c.includes('"') || c.includes('\n')) {
      return `"${c.replace(/"/g, '""')}"`;
    }
    return c;
  };

  const csvContent = [
    headers.map(escapeCell).join(','),
    ...sampleRows.map(row => row.map(escapeCell).join(','))
  ].join('\r\n');

  return '\uFEFF' + csvContent;
}

/**
 * Export all current products with inventory stock into Excel-ready UTF-8 CSV
 */
export function exportProductsToCsv(products: Product[], batches: MedicineBatch[] = []): string {
  const headers = [
    'Item ID',
    'Medicine Name',
    'Salt / Generic Formula',
    'Category',
    'Company / Manufacturer',
    'Pack Size',
    'Pack Unit',
    'Trade Price (TP)',
    'Retail Price (MRP)',
    'Barcode SKU',
    'Shelf Rack',
    'Total Stock (Packs)',
    'Active Batches Count',
    'Narcotic Drug',
    'Min Stock Alert'
  ];

  const escapeCell = (c: any) => {
    const str = String(c === undefined || c === null ? '' : c);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = products.map(prod => {
    const prodBatches = batches.filter(b => b.productId === prod.id);
    const totalStock = prodBatches.reduce((acc, b) => acc + (b.stockQty || 0), 0);

    return [
      prod.id,
      prod.name,
      prod.salt || '',
      prod.category || 'Tablets',
      prod.company || 'General Pharma',
      prod.packSize || 20,
      prod.packSizeUnit || 'Tablets',
      prod.tp || 0,
      prod.mrp || 0,
      prod.sku || '',
      prod.rackLocation || '',
      totalStock,
      prodBatches.length,
      prod.isNarcotic ? 'Yes' : 'No',
      prod.minStockAlert || 10
    ].map(escapeCell).join(',');
  });

  return '\uFEFF' + [headers.map(escapeCell).join(','), ...rows].join('\r\n');
}

/**
 * Trigger immediate browser download of a CSV file
 */
export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
