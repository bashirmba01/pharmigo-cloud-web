const fs = require('fs');
const path = require('path');

const p = path.resolve(__dirname, '..', 'data', 'pharmigo_database.json');
const db = JSON.parse(fs.readFileSync(p, 'utf-8'));

console.log('Sales count:', db.pharmigo_sales ? db.pharmigo_sales.length : 0);
if (db.pharmigo_sales && db.pharmigo_sales.length > 0) {
  console.log('First 3 sales:', db.pharmigo_sales.slice(0, 3).map(s => ({
    id: s.id,
    invoiceNo: s.invoiceNo,
    soldAt: s.soldAt,
    totalAmount: s.totalAmount,
    agencyId: s.agencyId,
    agencyName: s.agencyName
  })));
}
