const fs = require('fs');
const path = require('path');

const p = path.resolve(__dirname, '..', 'data', 'pharmigo_database.json');
const db = JSON.parse(fs.readFileSync(p, 'utf-8'));

for (const k of Object.keys(db)) {
  const val = db[k];
  console.log(k + ':', Array.isArray(val) ? `Array(${val.length})` : typeof val);
}
