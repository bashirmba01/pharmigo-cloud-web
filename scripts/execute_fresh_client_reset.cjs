const fs = require('fs');
const path = require('path');

const dbPath = path.resolve(__dirname, '..', 'data', 'pharmigo_database.json');
const backupPath = path.resolve(__dirname, '..', 'data', 'pharmigo_database_pre_reset_backup.json');

if (!fs.existsSync(dbPath)) {
  console.error('Database file does not exist at:', dbPath);
  process.exit(1);
}

const currentData = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));

// 1. Create a safe pre-reset backup
fs.writeFileSync(backupPath, JSON.stringify(currentData, null, 2), 'utf-8');
console.log('Safe pre-reset backup saved to:', backupPath);

// 2. Clear all transactional, movement, and revenue tables
const resetData = { ...currentData };

resetData.pharmigo_sales = [];
resetData.pharmigo_returns = [];
resetData.pharmigo_expenses = [];
resetData.pharmigo_held_carts = [];
resetData.pharmigo_agency_orders = [];
resetData.pharmigo_cash_submissions = [];
resetData.pharmigo_partner_deposits = [];
resetData.pharmigo_salary_payments = [];
resetData.pharmigo_agency_notifications = [];
resetData.pharmigo_booker_settlements = [];
resetData.pharmigo_stock_indents = [];
resetData.pharmigo_narcotics = [];
resetData.pharmigo_attendance = [];
resetData.pharmigo_payroll = [];
resetData.pharmigo_customer_ledger = [];

// 3. Reset demo agencies to single clean Main Branch (HQ)
resetData.pharmigo_agencies = [
  {
    id: 'ag1',
    name: 'Main Branch (HQ)',
    code: 'HQ',
    city: 'Quetta',
    address: 'Main Commercial Market',
    phone: '0300-1234567',
    partnerName: 'Branch Owner',
    partnerRoleType: 'operating_branch',
    partnerCnic: '54400-0000000-1',
    initialInvestment: 0,
    profitShareModel: 'equity_percent',
    equityPercent: 100,
    marginPercent: 0,
    status: 'active',
    createdDate: new Date().toISOString(),
    countersCount: 2,
    username: 'admin',
    password: '123',
    color: 'emerald'
  }
];

// 4. Reset branch counters to default 2 counters for ag1
resetData.pharmigo_branch_counters = [
  { id: 'cnt1', name: 'Counter 1', agencyId: 'ag1', agencyName: 'Main Branch (HQ)', isActive: true, currentCashierName: 'Admin Cashier' },
  { id: 'cnt2', name: 'Counter 2', agencyId: 'ag1', agencyName: 'Main Branch (HQ)', isActive: true }
];

// 5. Reset customers to single clean walk-in customer with 0 due
resetData.pharmigo_customers = [
  {
    id: 'c1',
    name: 'Walk-in Customer (عام گاہک)',
    phone: '0300-0000000',
    address: 'Counter Sale',
    currentDue: 0,
    creditLimit: 0,
    createdDate: new Date().toISOString()
  }
];

// 6. Reset employees to 1 active Admin Manager
resetData.pharmigo_employees = [
  {
    id: 'emp1',
    name: 'Admin Manager',
    role: 'admin',
    phone: '0300-1234567',
    baseSalary: 0,
    commissionPercent: 0,
    monthlySalesTarget: 500000,
    cashHandoverPending: 0,
    cashHandoverSettled: 0,
    hireDate: new Date().toISOString().slice(0, 10),
    username: 'admin',
    password: '123',
    agencyId: 'ag1',
    agencyName: 'Main Branch (HQ)',
    isActive: true
  }
];

// 7. Normalize batches to ag1 (Main Branch HQ) while keeping 100% products intact and zeroing stock
if (Array.isArray(resetData.pharmigo_batches)) {
  resetData.pharmigo_batches = resetData.pharmigo_batches.map(b => ({
    ...b,
    stockQty: 0,
    freeBonusQty: 0,
    agencyId: 'ag1',
    agencyName: 'Main Branch (HQ)'
  }));
}

// 8. Write back clean database
fs.writeFileSync(dbPath, JSON.stringify(resetData, null, 2), 'utf-8');

console.log('--- RESET SUMMARY ---');
console.log('Products Preserved:', resetData.pharmigo_products ? resetData.pharmigo_products.length : 0);
console.log('Batches Preserved:', resetData.pharmigo_batches ? resetData.pharmigo_batches.length : 0);
console.log('Sales Count:', resetData.pharmigo_sales.length);
console.log('Agencies Count:', resetData.pharmigo_agencies.length);
console.log('Customers Count:', resetData.pharmigo_customers.length);
console.log('Database successfully reset for fresh client!');
